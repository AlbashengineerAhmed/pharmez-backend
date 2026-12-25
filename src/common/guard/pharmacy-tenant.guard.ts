import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { IAuthenticatedUser, RoleSlug } from '../types';

@Injectable()
export class PharmacyTenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user as IAuthenticatedUser | undefined;
    if (!user) {
      throw new ForbiddenException('Authenticated user required');
    }

    if (
      user.role === RoleSlug.SUPER_ADMIN ||
      user.role === RoleSlug.ADMIN
    ) {
      return true;
    }

    if (!user.pharmacyId) {
      throw new ForbiddenException(
        'User is not assigned to an active pharmacy tenant',
      );
    }

    const requestedPharmacyId =
      request.params?.pharmacyId ||
      request.body?.pharmacyId ||
      request.query?.pharmacyId;

    if (
      requestedPharmacyId &&
      String(requestedPharmacyId) !== String(user.pharmacyId)
    ) {
      throw new ForbiddenException(
        'Tenant isolation violation: access restricted to your assigned pharmacy',
      );
    }

    request.tenantPharmacyId = user.pharmacyId;
    return true;
  }
}
