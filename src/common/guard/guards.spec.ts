import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleGuard } from './role.guard';
import { PermissionGuard } from './permission.guard';
import { PharmacyTenantGuard } from './pharmacy-tenant.guard';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../types';

function mockHttpContext(
  user?: Partial<IAuthenticatedUser>,
  params: Record<string, string> = {},
  body: Record<string, unknown> = {},
  query: Record<string, string> = {},
): ExecutionContext {
  const req = { user, params, body, query };
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('RBAC & Pharmacy Tenant Isolation Guards', () => {
  it('RoleGuard allows permitted role and rejects unauthorized role', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue([RoleSlug.PHARMACIST, RoleSlug.PHARMACY_OWNER]),
    } as unknown as Reflector;
    const guard = new RoleGuard(reflector);

    expect(
      guard.canActivate(
        mockHttpContext({
          _id: 'u1',
          role: RoleSlug.PHARMACIST,
          status: AccountStatus.ACTIVE,
          permissions: [],
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        mockHttpContext({
          _id: 'u2',
          role: RoleSlug.CUSTOMER,
          status: AccountStatus.ACTIVE,
          permissions: [],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('PermissionGuard enforces @Permissions metadata and allows wildcard', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue(['inventory:write', 'prescriptions:review']),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);

    expect(
      guard.canActivate(
        mockHttpContext({
          permissions: ['inventory:write', 'prescriptions:review'],
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(mockHttpContext({ permissions: ['*'] })),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        mockHttpContext({ permissions: ['inventory:write'] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('PharmacyTenantGuard isolates pharmacy employees from cross-tenant params', () => {
    const guard = new PharmacyTenantGuard();

    expect(
      guard.canActivate(
        mockHttpContext(
          { role: RoleSlug.PHARMACIST, pharmacyId: 'ph-1' },
          { pharmacyId: 'ph-1' },
        ),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        mockHttpContext(
          { role: RoleSlug.PHARMACIST, pharmacyId: 'ph-1' },
          { pharmacyId: 'ph-2' },
        ),
      ),
    ).toThrow(ForbiddenException);

    // Platform Admin can access any pharmacy tenant
    expect(
      guard.canActivate(
        mockHttpContext(
          { role: RoleSlug.ADMIN },
          { pharmacyId: 'ph-2' },
        ),
      ),
    ).toBe(true);
  });
});
