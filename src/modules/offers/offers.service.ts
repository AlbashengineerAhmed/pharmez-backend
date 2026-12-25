import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { OfferRepositoryService } from '../../DB/repository/Offer.repository.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { CreateOfferDto, UpdateOfferDto } from './dto/offer.dto';

@Injectable()
export class OffersService {
  constructor(private readonly offerRepo: OfferRepositoryService) {}

  async listPublic(
    query: PaginationQueryDto & { pharmacyId?: string; includeInactive?: boolean },
  ) {
    const now = new Date();
    const filter: Record<string, unknown> = {
      isDeleted: { $ne: true },
    };
    const includeInactive = String(query.includeInactive) === 'true';
    if (!includeInactive) {
      filter.isActive = true;
      filter.startsAt = { $lte: now };
      filter.expiresAt = { $gte: now };
    }
    if (query.pharmacyId && Types.ObjectId.isValid(query.pharmacyId)) {
      filter.pharmacyId = new Types.ObjectId(query.pharmacyId);
    }
    return this.offerRepo.paginate({
      filter,
      populate: { path: 'pharmacyId', select: 'name nameAr slug' },
      page: query.page,
      limit: query.limit,
    });
  }

  async create(actor: IAuthenticatedUser, dto: CreateOfferDto) {
    let targetPharmacyId: Types.ObjectId | null = null;
    if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      if (!actor.pharmacyId) {
        throw new ForbiddenException('Missing pharmacy tenant');
      }
      targetPharmacyId = new Types.ObjectId(actor.pharmacyId);
    } else if (dto.pharmacyId) {
      targetPharmacyId = new Types.ObjectId(dto.pharmacyId);
    }

    return this.offerRepo.create({
      title: dto.title.trim(),
      titleAr: dto.titleAr?.trim() ?? '',
      description: dto.description ?? '',
      pharmacyId: targetPharmacyId,
      medicineIds: (dto.medicineIds ?? []).map((id) => new Types.ObjectId(id)),
      discountPercentage: dto.discountPercentage,
      bannerImageUrl: dto.bannerImageUrl,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : new Date(),
      expiresAt: new Date(dto.expiresAt),
      isActive: true,
    });
  }

  async toggle(actor: IAuthenticatedUser, id: string) {
    const existing = await this.offerRepo.findById({ id });
    if (!existing || existing.isDeleted) {
      throw new NotFoundException('Offer not found');
    }
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      existing.pharmacyId?.toString() !== actor.pharmacyId
    ) {
      throw new ForbiddenException('Cannot modify another pharmacy offer');
    }
    return this.offerRepo.findOneAndUpdate({
      filter: { _id: existing._id },
      update: { isActive: !existing.isActive },
    });
  }

  async update(actor: IAuthenticatedUser, id: string, dto: UpdateOfferDto) {
    const existing = await this.offerRepo.findById({ id });
    if (!existing || existing.isDeleted) {
      throw new NotFoundException('Offer not found');
    }

    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      existing.pharmacyId?.toString() !== actor.pharmacyId
    ) {
      throw new ForbiddenException('Cannot modify another pharmacy offer');
    }

    const update: Record<string, unknown> = {};
    if (dto.title !== undefined) update.title = dto.title.trim();
    if (dto.titleAr !== undefined) update.titleAr = dto.titleAr.trim();
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.discountPercentage !== undefined) {
      update.discountPercentage = dto.discountPercentage;
    }
    if (dto.startsAt) update.startsAt = new Date(dto.startsAt);
    if (dto.expiresAt) update.expiresAt = new Date(dto.expiresAt);
    if (dto.isActive !== undefined) update.isActive = dto.isActive;

    return this.offerRepo.findOneAndUpdate({ filter: { _id: existing._id }, update });
  }

  async remove(actor: IAuthenticatedUser, id: string) {
    const existing = await this.offerRepo.findById({ id });
    if (!existing || existing.isDeleted) {
      throw new NotFoundException('Offer not found');
    }
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      existing.pharmacyId?.toString() !== actor.pharmacyId
    ) {
      throw new ForbiddenException('Cannot delete another pharmacy offer');
    }

    await this.offerRepo.updateOne({
      filter: { _id: existing._id },
      update: { isDeleted: true, isActive: false },
    });
    return { deleted: true, id };
  }
}
