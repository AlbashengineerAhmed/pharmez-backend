import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { AddressRepositoryService } from '../../DB/repository/Address.repository.service';
import { RoleRepositoryService } from '../../DB/repository/Role.repository.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../../common/types';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  AdminAssignUserRoleDto,
  AdminUpdateUserStatusDto,
  CreateAddressDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from './dto/user.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly userRepo: UserRepositoryService,
    private readonly addressRepo: AddressRepositoryService,
    private readonly roleRepo: RoleRepositoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getMyProfile(userId: string) {
    const user = await this.userRepo.findOne({
      filter: { _id: new Types.ObjectId(userId), isDeleted: { $ne: true } },
      select: '-passwordHash',
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateMyProfile(userId: string, dto: UpdateProfileDto) {
    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.phone !== undefined) update.phone = dto.phone.trim();
    if (dto.avatarUrl !== undefined) update.avatarUrl = dto.avatarUrl.trim();

    const updated = await this.userRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(userId), isDeleted: { $ne: true } },
      update,
    });
    if (!updated) throw new NotFoundException('User not found');
    return updated;
  }

  async listAddresses(userId: string) {
    return this.addressRepo.find({
      filter: { userId: new Types.ObjectId(userId), isDeleted: { $ne: true } },
      sort: { isDefault: -1, createdAt: -1 },
    });
  }

  async createAddress(userId: string, dto: CreateAddressDto) {
    const uid = new Types.ObjectId(userId);
    const existingCount = await this.addressRepo.countDocuments({
      userId: uid,
      isDeleted: { $ne: true },
    });
    const shouldBeDefault = dto.isDefault ?? existingCount === 0;

    if (shouldBeDefault) {
      await this.addressRepo.updateOne({
        filter: { userId: uid, isDefault: true },
        update: { isDefault: false },
      });
    }

    return this.addressRepo.create({
      userId: uid,
      label: dto.label.trim(),
      governorate: dto.governorate.trim(),
      city: dto.city.trim(),
      street: dto.street.trim(),
      building: dto.building.trim(),
      floor: dto.floor,
      apartment: dto.apartment,
      phone: dto.phone.trim(),
      notes: dto.notes,
      location: {
        type: 'Point',
        coordinates: [dto.longitude ?? 31.258, dto.latitude ?? 29.96],
      },
      isDefault: shouldBeDefault,
    });
  }

  async updateAddress(
    userId: string,
    addressId: string,
    dto: UpdateAddressDto,
  ) {
    const uid = new Types.ObjectId(userId);
    if (dto.isDefault) {
      await this.addressRepo.updateOne({
        filter: { userId: uid, isDefault: true },
        update: { isDefault: false },
      });
    }
    const update: Record<string, unknown> = {};
    if (dto.label !== undefined) update.label = dto.label.trim();
    if (dto.governorate !== undefined) update.governorate = dto.governorate.trim();
    if (dto.city !== undefined) update.city = dto.city.trim();
    if (dto.street !== undefined) update.street = dto.street.trim();
    if (dto.building !== undefined) update.building = dto.building.trim();
    if (dto.phone !== undefined) update.phone = dto.phone.trim();
    if (dto.notes !== undefined) update.notes = dto.notes;
    if (dto.isDefault !== undefined) update.isDefault = dto.isDefault;

    const updated = await this.addressRepo.findOneAndUpdate({
      filter: {
        _id: new Types.ObjectId(addressId),
        userId: uid,
        isDeleted: { $ne: true },
      },
      update,
    });
    if (!updated) throw new NotFoundException('Address not found');
    return updated;
  }

  async setDefaultAddress(userId: string, addressId: string) {
    const uid = new Types.ObjectId(userId);
    const addr = await this.addressRepo.findOne({
      filter: {
        _id: new Types.ObjectId(addressId),
        userId: uid,
        isDeleted: { $ne: true },
      },
    });
    if (!addr) throw new NotFoundException('Address not found');

    await this.addressRepo.updateOne({
      filter: { userId: uid, isDefault: true },
      update: { isDefault: false },
    });
    return this.addressRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(addressId), userId: uid },
      update: { isDefault: true },
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    const deleted = await this.addressRepo.findOneAndUpdate({
      filter: {
        _id: new Types.ObjectId(addressId),
        userId: new Types.ObjectId(userId),
        isDeleted: { $ne: true },
      },
      update: { isDeleted: true, isDefault: false },
    });
    if (!deleted) throw new NotFoundException('Address not found');
    return { deleted: true, id: addressId };
  }

  async getFavorites(userId: string) {
    const user = await this.userRepo.findOne({
      filter: { _id: new Types.ObjectId(userId) },
      select: 'favoriteMedicineIds favoritePharmacyIds',
    });
    if (!user) throw new NotFoundException('User not found');
    return {
      medicineIds: user.favoriteMedicineIds ?? [],
      pharmacyIds: user.favoritePharmacyIds ?? [],
    };
  }

  async toggleFavoriteMedicine(userId: string, medicineId: string) {
    if (!Types.ObjectId.isValid(medicineId)) {
      throw new BadRequestException('Invalid medicine ID');
    }
    const user = await this.getMyProfile(userId);
    const exists = user.favoriteMedicineIds.some(
      (id) => id.toString() === medicineId,
    );
    const updated = await this.userRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(userId) },
      update: exists
        ? { $pull: { favoriteMedicineIds: new Types.ObjectId(medicineId) } }
        : { $addToSet: { favoriteMedicineIds: new Types.ObjectId(medicineId) } },
    });
    return {
      medicineIds: updated?.favoriteMedicineIds ?? [],
      pharmacyIds: updated?.favoritePharmacyIds ?? [],
    };
  }

  async toggleFavoritePharmacy(userId: string, pharmacyId: string) {
    if (!Types.ObjectId.isValid(pharmacyId)) {
      throw new BadRequestException('Invalid pharmacy ID');
    }
    const user = await this.getMyProfile(userId);
    const exists = user.favoritePharmacyIds.some(
      (id) => id.toString() === pharmacyId,
    );
    const updated = await this.userRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(userId) },
      update: exists
        ? { $pull: { favoritePharmacyIds: new Types.ObjectId(pharmacyId) } }
        : { $addToSet: { favoritePharmacyIds: new Types.ObjectId(pharmacyId) } },
    });
    return {
      medicineIds: updated?.favoriteMedicineIds ?? [],
      pharmacyIds: updated?.favoritePharmacyIds ?? [],
    };
  }

  async adminListUsers(
    query: PaginationQueryDto & { role?: RoleSlug; status?: AccountStatus },
  ) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { email: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.userRepo.paginate({
      filter,
      select: '-passwordHash',
      page: query.page,
      limit: query.limit,
    });
  }

  async adminGetUser(id: string) {
    const user = await this.userRepo.findOne({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      select: '-passwordHash',
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async adminUpdateStatus(
    actor: IAuthenticatedUser,
    targetUserId: string,
    dto: AdminUpdateUserStatusDto,
  ) {
    if (actor._id === targetUserId && dto.status !== AccountStatus.ACTIVE) {
      throw new BadRequestException('Cannot suspend your own administrator account');
    }
    const updated = await this.userRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(targetUserId), isDeleted: { $ne: true } },
      update: {
        status: dto.status,
        ...(dto.blocked !== undefined ? { blocked: dto.blocked } : {}),
      },
    });
    if (!updated) throw new NotFoundException('User not found');

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      action: 'USER_STATUS_UPDATED',
      resource: 'users',
      resourceId: targetUserId,
      metadata: { status: dto.status, blocked: dto.blocked },
    });
    return updated;
  }

  async adminAssignRole(
    actor: IAuthenticatedUser,
    targetUserId: string,
    dto: AdminAssignUserRoleDto,
  ) {
    if (
      dto.role === RoleSlug.SUPER_ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'Only a super_admin can assign the super_admin role',
      );
    }

    const roleDoc = await this.roleRepo.findOne({
      filter: { slug: dto.role, isDeleted: { $ne: true } },
    });

    const updated = await this.userRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(targetUserId), isDeleted: { $ne: true } },
      update: {
        role: dto.role,
        ...(roleDoc ? { roleId: roleDoc._id } : {}),
        ...(dto.pharmacyId && Types.ObjectId.isValid(dto.pharmacyId)
          ? { pharmacyId: new Types.ObjectId(dto.pharmacyId) }
          : {}),
      },
    });
    if (!updated) throw new NotFoundException('User not found');

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      action: 'USER_ROLE_ASSIGNED',
      resource: 'users',
      resourceId: targetUserId,
      metadata: { role: dto.role, pharmacyId: dto.pharmacyId },
    });
    return updated;
  }

  async adminSoftDelete(actor: IAuthenticatedUser, targetUserId: string) {
    if (actor._id === targetUserId) {
      throw new BadRequestException('Cannot delete your own account');
    }
    const updated = await this.userRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(targetUserId), isDeleted: { $ne: true } },
      update: {
        isDeleted: true,
        deletedAt: new Date(),
        status: AccountStatus.SUSPENDED,
      },
    });
    if (!updated) throw new NotFoundException('User not found');

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      action: 'USER_DELETED',
      resource: 'users',
      resourceId: targetUserId,
    });
    return { deleted: true, id: targetUserId };
  }
}
