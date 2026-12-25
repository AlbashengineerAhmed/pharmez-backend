import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AdminPharmacyStatusDto,
  ListPharmaciesQueryDto,
  NearbyPharmaciesQueryDto,
  UpdatePharmacyProfileDto,
} from './dto/pharmacy.dto';

@Injectable()
export class PharmaciesService {
  constructor(
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async listPublic(query: ListPharmaciesQueryDto) {
    const filter: Record<string, unknown> = {
      isApproved: true,
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (query.governorate) {
      filter.governorate = { $regex: query.governorate, $options: 'i' };
    }
    if (query.city) {
      filter.city = { $regex: query.city, $options: 'i' };
    }
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { nameAr: { $regex: query.search, $options: 'i' } },
        { city: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.pharmacyRepo.paginate({
      filter,
      select: '-licenseDocumentKey',
      page: query.page,
      limit: query.limit,
      sort: { rating: -1, createdAt: -1 },
    });
  }

  async findNearby(query: NearbyPharmaciesQueryDto) {
    return this.pharmacyRepo.findNearby({
      longitude: query.lng,
      latitude: query.lat,
      maxDistanceMeters: (query.radiusKm ?? 10) * 1000,
      limit: query.limit ?? 20,
    });
  }

  async findPublicBySlugOrId(slugOrId: string) {
    const filter: Record<string, unknown> = {
      isApproved: true,
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (Types.ObjectId.isValid(slugOrId)) {
      filter._id = new Types.ObjectId(slugOrId);
    } else {
      filter.slug = slugOrId.toLowerCase();
    }

    const pharmacy = await this.pharmacyRepo.findOne({
      filter,
      select: '-licenseDocumentKey',
    });
    if (!pharmacy) {
      throw new NotFoundException('Active pharmacy not found');
    }
    return pharmacy;
  }

  async getMyPharmacy(actor: IAuthenticatedUser) {
    if (!actor.pharmacyId) {
      throw new ForbiddenException('No pharmacy tenant assigned to user');
    }
    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: new Types.ObjectId(actor.pharmacyId),
        isDeleted: { $ne: true },
      },
    });
    if (!pharmacy) throw new NotFoundException('Pharmacy not found');
    return pharmacy;
  }

  async updatePharmacyProfile(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    dto: UpdatePharmacyProfileDto,
  ) {
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      actor.pharmacyId !== pharmacyId
    ) {
      throw new ForbiddenException(
        'Cannot update another pharmacy tenant profile',
      );
    }

    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.nameAr !== undefined) update.nameAr = dto.nameAr.trim();
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.descriptionAr !== undefined) update.descriptionAr = dto.descriptionAr;
    if (dto.logoUrl !== undefined) update.logoUrl = dto.logoUrl;
    if (dto.phone !== undefined) update.phone = dto.phone;
    if (dto.address !== undefined) update.address = dto.address;
    if (dto.city !== undefined) update.city = dto.city;
    if (dto.governorate !== undefined) update.governorate = dto.governorate;
    if (dto.isOpen !== undefined) update.isOpen = dto.isOpen;
    if (dto.codEnabled !== undefined) update.codEnabled = dto.codEnabled;
    if (dto.deliveryFee !== undefined) update.deliveryFee = dto.deliveryFee;
    if (dto.deliveryTimeMinutes !== undefined) {
      update.deliveryTimeMinutes = dto.deliveryTimeMinutes;
    }
    if (dto.workingHours !== undefined) {
      update.workingHours = dto.workingHours.map((w) => ({
        day: w.day,
        openTime: w.openTime,
        closeTime: w.closeTime,
        isClosed: w.isClosed ?? false,
      }));
    }

    const updated = await this.pharmacyRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(pharmacyId), isDeleted: { $ne: true } },
      update,
    });
    if (!updated) throw new NotFoundException('Pharmacy not found');

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId,
      action: 'PHARMACY_PROFILE_UPDATED',
      resource: 'pharmacies',
      resourceId: pharmacyId,
    });

    return updated;
  }

  async adminListAll(query: ListPharmaciesQueryDto) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { licenseNumber: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.pharmacyRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit,
    });
  }

  async adminUpdateStatus(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    dto: AdminPharmacyStatusDto,
  ) {
    const updated = await this.pharmacyRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(pharmacyId), isDeleted: { $ne: true } },
      update: {
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.isApproved !== undefined ? { isApproved: dto.isApproved } : {}),
      },
    });
    if (!updated) throw new NotFoundException('Pharmacy not found');

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId,
      action: 'PHARMACY_STATUS_UPDATED',
      resource: 'pharmacies',
      resourceId: pharmacyId,
      metadata: dto as unknown as Record<string, unknown>,
    });

    return updated;
  }
}
