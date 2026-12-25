import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession, Types } from 'mongoose';
import { CouponRepositoryService } from '../../DB/repository/Coupon.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { CouponDiscountType } from '../../DB/model/Coupon.model';
import { OrderStatus } from '../../DB/model/Order.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CreateCouponDto, UpdateCouponDto } from './dto/coupon.dto';

@Injectable()
export class CouponsService {
  constructor(
    private readonly couponRepo: CouponRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
  ) { }

  async create(dto: CreateCouponDto) {
    const code = dto.code.trim().toUpperCase();
    const exists = await this.couponRepo.findOne({
      filter: { code, isDeleted: { $ne: true } },
    });
    if (exists) throw new ConflictException(`Coupon '${code}' already exists`);

    if (
      dto.discountType === CouponDiscountType.PERCENTAGE &&
      dto.discountValue > 100
    ) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }

    return this.couponRepo.create({
      code,
      description: dto.description?.trim() ?? '',
      descriptionAr: dto.descriptionAr?.trim() ?? '',
      discountType: dto.discountType,
      discountValue: dto.discountValue,
      maxDiscountAmount: dto.maxDiscountAmount,
      minOrderAmount: dto.minOrderAmount ?? 0,
      usageLimit: dto.usageLimit ?? 1000,
      perCustomerLimit: dto.perCustomerLimit ?? 1,
      pharmacyId: dto.pharmacyId ? new Types.ObjectId(dto.pharmacyId) : null,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : new Date(),
      expiresAt: new Date(dto.expiresAt),
      isActive: true,
    });
  }

  async list(query: PaginationQueryDto & { activeOnly?: boolean }) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.activeOnly) filter.isActive = true;
    if (query.search) filter.code = { $regex: query.search, $options: 'i' };
    return this.couponRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit,
    });
  }

  async update(id: string, dto: UpdateCouponDto) {
    const update: Record<string, unknown> = {};
    if (dto.code) update.code = dto.code.trim().toUpperCase();
    if (dto.discountType !== undefined) update.discountType = dto.discountType;
    if (dto.discountValue !== undefined) update.discountValue = dto.discountValue;
    if (dto.maxDiscountAmount !== undefined) {
      update.maxDiscountAmount = dto.maxDiscountAmount;
    }
    if (dto.minOrderAmount !== undefined) {
      update.minOrderAmount = dto.minOrderAmount;
    }
    if (dto.usageLimit !== undefined) update.usageLimit = dto.usageLimit;
    if (dto.perCustomerLimit !== undefined) {
      update.perCustomerLimit = dto.perCustomerLimit;
    }
    if (dto.startsAt) update.startsAt = new Date(dto.startsAt);
    if (dto.expiresAt) update.expiresAt = new Date(dto.expiresAt);
    if (dto.isActive !== undefined) update.isActive = dto.isActive;

    const updated = await this.couponRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update,
    });
    if (!updated) throw new NotFoundException('Coupon not found');
    return updated;
  }

  async toggle(id: string) {
    const coupon = await this.couponRepo.findById({ id });
    if (!coupon || coupon.isDeleted) {
      throw new NotFoundException('Coupon not found');
    }
    return this.couponRepo.findOneAndUpdate({
      filter: { _id: coupon._id },
      update: { isActive: !coupon.isActive },
    });
  }

  async validateAndComputeDiscount(params: {
    code: string;
    customerId: string;
    orderSubtotal: number;
    pharmacyId?: string;
  }) {
    const code = params.code.trim().toUpperCase();
    const coupon = await this.couponRepo.findOne({
      filter: { code, isDeleted: { $ne: true } },
    });

    if (!coupon || !coupon.isActive) {
      throw new BadRequestException('Coupon code is invalid or inactive');
    }

    const now = new Date();
    if (now < coupon.startsAt || now > coupon.expiresAt) {
      throw new BadRequestException('Coupon code is outside valid date window');
    }

    if (
      coupon.pharmacyId &&
      params.pharmacyId &&
      coupon.pharmacyId.toString() !== params.pharmacyId
    ) {
      throw new BadRequestException(
        'This coupon applies only to a different pharmacy',
      );
    }

    if (coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException('Coupon total redemption limit reached');
    }

    if (params.orderSubtotal < coupon.minOrderAmount) {
      throw new BadRequestException(
        `Minimum order subtotal of ${coupon.minOrderAmount} required for this coupon`,
      );
    }

    const customerUsageCount = await this.orderRepo.countDocuments({
      customerId: new Types.ObjectId(params.customerId),
      couponId: coupon._id,
      status: { $nin: [OrderStatus.CANCELLED, OrderStatus.REJECTED] },
    });

    if (customerUsageCount >= coupon.perCustomerLimit) {
      throw new BadRequestException(
        'You have already reached the redemption limit for this coupon',
      );
    }

    let discountAmount = 0;
    if (coupon.discountType === CouponDiscountType.PERCENTAGE) {
      discountAmount = (params.orderSubtotal * coupon.discountValue) / 100;
      if (
        coupon.maxDiscountAmount !== undefined &&
        coupon.maxDiscountAmount > 0
      ) {
        discountAmount = Math.min(discountAmount, coupon.maxDiscountAmount);
      }
    } else {
      discountAmount = coupon.discountValue;
    }

    discountAmount = Number(
      Math.min(params.orderSubtotal, Math.max(0, discountAmount)).toFixed(2),
    );

    return {
      coupon,
      discountAmount,
    };
  }

  async recordRedemption(couponId: Types.ObjectId, session?: ClientSession) {
    const updated = await this.couponRepo.findOneAndUpdate({
      filter: {
        _id: couponId,
        isActive: true,
        $expr: { $lt: ['$usedCount', '$usageLimit'] },
      },
      update: { $inc: { usedCount: 1 } },
      session,
    });
    if (!updated) {
      throw new ConflictException('Coupon usage limit exceeded concurrently');
    }
    return updated;
  }
}
