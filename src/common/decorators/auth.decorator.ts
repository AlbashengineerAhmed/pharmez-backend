import { applyDecorators, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AuthGuard } from '../guard/auth.guard';
import { RoleGuard } from '../guard/role.guard';
import { PermissionGuard } from '../guard/permission.guard';
import { PharmacyTenantGuard } from '../guard/pharmacy-tenant.guard';
import { Roles } from './roles.decorator';
import { Permissions } from './permissions.decorator';
import { RoleSlug } from '../types';

export interface AuthOptions {
  roles?: RoleSlug[];
  permissions?: string[];
  tenantScoped?: boolean;
}

export function Auth(rolesOrOptions: RoleSlug[] | AuthOptions = []) {
  const options: AuthOptions = Array.isArray(rolesOrOptions)
    ? { roles: rolesOrOptions }
    : rolesOrOptions;

  const guards: Parameters<typeof UseGuards> = [
    AuthGuard,
    RoleGuard,
    PermissionGuard,
  ];
  if (options.tenantScoped) {
    guards.push(PharmacyTenantGuard);
  }

  const decorators = [
    ApiBearerAuth(),
    ApiCookieAuth('access_token'),
    Roles(...(options.roles ?? [])),
    Permissions(...(options.permissions ?? [])),
    UseGuards(...guards),
  ];

  return applyDecorators(...decorators);
}
