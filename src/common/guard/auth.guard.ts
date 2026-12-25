import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { TokenService } from '../service/token.service';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers?.authorization;
    const cookieToken: string | undefined = request.cookies?.access_token;

    let token: string | undefined;
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (cookieToken) {
      token = cookieToken;
    }

    if (!token) {
      throw new UnauthorizedException('Authentication token is missing');
    }

    const decoded = this.tokenService.verifyAccessToken(token);
    if (!Types.ObjectId.isValid(decoded.sub)) {
      throw new UnauthorizedException('Invalid token subject');
    }

    const usersCol = this.connection.collection('users');
    const user = await usersCol.findOne(
      { _id: new Types.ObjectId(decoded.sub), isDeleted: { $ne: true } },
      { projection: { passwordHash: 0 } },
    );

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.blocked || user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException('Account is suspended or inactive');
    }

    // Authoritative server-side RBAC lookup — never trust client claims
    const permissionSet = new Set<string>();
    const userRole = user.role as RoleSlug;
    if (userRole === RoleSlug.SUPER_ADMIN) {
      permissionSet.add('*');
    } else if (user.roleId) {
      const roleDoc = await this.connection
        .collection('roles')
        .findOne({ _id: user.roleId, isDeleted: { $ne: true } });
      if (roleDoc?.privilegeIds?.length) {
        const privs = await this.connection
          .collection('privileges')
          .find({ _id: { $in: roleDoc.privilegeIds }, isDeleted: { $ne: true } })
          .toArray();
        for (const p of privs) {
          if (typeof p.key === 'string') {
            permissionSet.add(p.key);
          }
        }
      }
    }

    let pharmacyId: string | undefined = user.pharmacyId
      ? user.pharmacyId.toString()
      : undefined;

    if (
      userRole === RoleSlug.PHARMACY_OWNER ||
      userRole === RoleSlug.PHARMACIST
    ) {
      const staffQuery: Record<string, unknown> = {
        userId: user._id,
        status: 'active',
        isDeleted: { $ne: true },
      };
      if (pharmacyId) {
        staffQuery.pharmacyId = new Types.ObjectId(pharmacyId);
      }
      const staffDoc = await this.connection
        .collection('pharmacyStaff')
        .findOne(staffQuery);
      if (staffDoc) {
        pharmacyId = staffDoc.pharmacyId?.toString() ?? pharmacyId;
        if (Array.isArray(staffDoc.permissions)) {
          for (const perm of staffDoc.permissions) {
            permissionSet.add(String(perm));
          }
        }
      }
    }

    const authUser: IAuthenticatedUser = {
      _id: user._id.toString(),
      email: String(user.email),
      name: String(user.name),
      phone: user.phone ? String(user.phone) : undefined,
      avatarUrl: user.avatarUrl ? String(user.avatarUrl) : undefined,
      role: userRole,
      roleId: user.roleId ? user.roleId.toString() : undefined,
      pharmacyId,
      permissions: Array.from(permissionSet),
      status: user.status as AccountStatus,
    };

    request.user = authUser;
    return true;
  }
}
