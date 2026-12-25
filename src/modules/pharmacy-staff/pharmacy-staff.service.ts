import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PharmacyStaffRepositoryService } from '../../DB/repository/PharmacyStaff.repository.service';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { RoleRepositoryService } from '../../DB/repository/Role.repository.service';
import {
  PharmacyStaffRole,
  PharmacyStaffStatus,
} from '../../DB/model/PharmacyStaff.model';
import { HashSecurity } from '../../common/security/hash.security';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  InvitePharmacyStaffDto,
  UpdatePharmacyStaffDto,
} from './dto/pharmacy-staff.dto';

@Injectable()
export class PharmacyStaffService {
  constructor(
    private readonly staffRepo: PharmacyStaffRepositoryService,
    private readonly userRepo: UserRepositoryService,
    private readonly roleRepo: RoleRepositoryService,
    private readonly hashSecurity: HashSecurity,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async listForPharmacy(actor: IAuthenticatedUser, pharmacyId: string) {
    this.assertTenantAccess(actor, pharmacyId);
    return this.staffRepo.find({
      filter: {
        pharmacyId: new Types.ObjectId(pharmacyId),
        isDeleted: { $ne: true },
      },
      populate: { path: 'userId', select: 'name email phone role status' },
      sort: { createdAt: -1 },
    });
  }

  async inviteOrAssign(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    dto: InvitePharmacyStaffDto,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    const email = dto.email.trim().toLowerCase();

    const targetRoleSlug =
      dto.staffRole === PharmacyStaffRole.PHARMACIST
        ? RoleSlug.PHARMACIST
        : RoleSlug.PHARMACIST;
    const roleDoc = await this.roleRepo.findOne({
      filter: { slug: targetRoleSlug, isDeleted: { $ne: true } },
    });

    let user = await this.userRepo.findOne({
      filter: { email, isDeleted: { $ne: true } },
    });

    if (!user) {
      const tempPasswordHash = await this.hashSecurity.hashPassword(
        this.hashSecurity.generateId(),
      );
      user = await this.userRepo.create({
        name: dto.name?.trim() || email.split('@')[0],
        email,
        phone: dto.phone?.trim(),
        passwordHash: tempPasswordHash,
        role: targetRoleSlug,
        roleId: roleDoc?._id,
        pharmacyId: new Types.ObjectId(pharmacyId),
        status: AccountStatus.ACTIVE,
      });
    } else {
      if (
        user.pharmacyId &&
        user.pharmacyId.toString() !== pharmacyId
      ) {
        throw new ConflictException(
          'User is already assigned to a different pharmacy tenant',
        );
      }
      await this.userRepo.updateOne({
        filter: { _id: user._id },
        update: {
          role: targetRoleSlug,
          ...(roleDoc ? { roleId: roleDoc._id } : {}),
          pharmacyId: new Types.ObjectId(pharmacyId),
        },
      });
    }

    const existingStaff = await this.staffRepo.findOne({
      filter: {
        pharmacyId: new Types.ObjectId(pharmacyId),
        userId: user._id,
        isDeleted: { $ne: true },
      },
    });
    if (existingStaff) {
      throw new ConflictException('Staff member is already assigned to this pharmacy');
    }

    const staff = await this.staffRepo.create({
      pharmacyId: new Types.ObjectId(pharmacyId),
      userId: user._id,
      staffRole: dto.staffRole,
      permissions:
        dto.permissions ?? ['inventory:write', 'orders:manage', 'prescriptions:review'],
      status: PharmacyStaffStatus.ACTIVE,
      invitedBy: new Types.ObjectId(actor._id),
    });

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId,
      action: 'PHARMACY_STAFF_ASSIGNED',
      resource: 'pharmacyStaff',
      resourceId: staff._id.toString(),
    });

    return this.staffRepo.findOne({
      filter: { _id: staff._id },
      populate: { path: 'userId', select: 'name email phone role status' },
    });
  }

  async updateStaff(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    staffId: string,
    dto: UpdatePharmacyStaffDto,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    const updated = await this.staffRepo.findOneAndUpdate({
      filter: {
        _id: new Types.ObjectId(staffId),
        pharmacyId: new Types.ObjectId(pharmacyId),
        isDeleted: { $ne: true },
      },
      update: {
        ...(dto.permissions !== undefined ? { permissions: dto.permissions } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });
    if (!updated) throw new NotFoundException('Staff record not found');
    return updated;
  }

  async removeStaff(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    staffId: string,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    const record = await this.staffRepo.findOne({
      filter: {
        _id: new Types.ObjectId(staffId),
        pharmacyId: new Types.ObjectId(pharmacyId),
        isDeleted: { $ne: true },
      },
    });
    if (!record) throw new NotFoundException('Staff record not found');
    if (record.staffRole === PharmacyStaffRole.OWNER) {
      throw new BadRequestException('Cannot remove the primary pharmacy owner');
    }

    await this.staffRepo.updateOne({
      filter: { _id: record._id },
      update: { isDeleted: true, status: PharmacyStaffStatus.SUSPENDED },
    });
    return { removed: true, id: staffId };
  }

  private assertTenantAccess(actor: IAuthenticatedUser, pharmacyId: string) {
    if (actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN) {
      return;
    }
    if (!actor.pharmacyId || actor.pharmacyId !== pharmacyId) {
      throw new ForbiddenException(
        'Tenant isolation violation: cannot manage another pharmacy staff',
      );
    }
  }
}
