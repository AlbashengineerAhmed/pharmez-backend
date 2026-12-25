import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { ReviewRepositoryService } from '../../DB/repository/Review.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { ReviewModerationStatus } from '../../DB/model/Review.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CreateReviewDto,
  ModerateReviewDto,
  ReplyReviewDto,
} from './dto/review.dto';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly reviewRepo: ReviewRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
  ) {}

  async create(actor: IAuthenticatedUser, dto: CreateReviewDto) {
    let order = dto.orderId
      ? await this.orderRepo.findById({ id: dto.orderId })
      : null;

    if (!order) {
      const orderFilter: Record<string, unknown> = {
        customerId: new Types.ObjectId(actor._id),
        status: OrderStatus.DELIVERED,
        isDeleted: { $ne: true },
      };
      if (dto.pharmacyId && Types.ObjectId.isValid(dto.pharmacyId)) {
        orderFilter.pharmacyId = new Types.ObjectId(dto.pharmacyId);
      }
      if (dto.medicineId && Types.ObjectId.isValid(dto.medicineId)) {
        orderFilter['items.medicineId'] = new Types.ObjectId(dto.medicineId);
      }
      const candidates = await this.orderRepo.find({
        filter: orderFilter,
        sort: { createdAt: -1 },
        limit: 10,
      });
      for (const cand of candidates) {
        const alreadyReviewed = await this.reviewRepo.findOne({
          filter: { orderId: cand._id },
        });
        if (!alreadyReviewed) {
          order = cand;
          break;
        }
      }
      if (!order) {
        throw new BadRequestException(
          'A delivered, unreviewed order is required to submit a verified review',
        );
      }
    }

    if (order.isDeleted) {
      throw new NotFoundException('Order not found');
    }
    if (order.customerId.toString() !== actor._id) {
      throw new ForbiddenException('You can only review your own completed orders');
    }
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException(
        'Reviews are allowed only after order delivery completion',
      );
    }

    const duplicate = await this.reviewRepo.findOne({
      filter: { orderId: order._id },
    });
    if (duplicate) {
      throw new ConflictException('This order has already been reviewed');
    }

    const review = await this.reviewRepo.create({
      customerId: order.customerId,
      orderId: order._id,
      pharmacyId: order.pharmacyId,
      medicineId: dto.medicineId ? new Types.ObjectId(dto.medicineId) : undefined,
      rating: dto.rating,
      comment: dto.comment?.trim() ?? '',
      moderationStatus: ReviewModerationStatus.APPROVED,
    });

    await this.recalculatePharmacyRating(order.pharmacyId);
    return review;
  }

  async list(
    query: PaginationQueryDto & {
      pharmacyId?: string;
      medicineId?: string;
      moderationStatus?: ReviewModerationStatus;
    },
  ) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.pharmacyId && Types.ObjectId.isValid(query.pharmacyId)) {
      filter.pharmacyId = new Types.ObjectId(query.pharmacyId);
    }
    if (query.medicineId && Types.ObjectId.isValid(query.medicineId)) {
      filter.medicineId = new Types.ObjectId(query.medicineId);
    }
    if (query.moderationStatus) {
      filter.moderationStatus = query.moderationStatus;
    } else {
      filter.moderationStatus = ReviewModerationStatus.APPROVED;
    }

    return this.reviewRepo.paginate({
      filter,
      populate: [
        { path: 'customerId', select: 'name' },
        { path: 'pharmacyId', select: 'name nameAr slug' },
        { path: 'medicineId', select: 'name nameAr slug' },
      ],
      page: query.page,
      limit: query.limit,
    });
  }

  async reply(
    actor: IAuthenticatedUser,
    reviewId: string,
    dto: ReplyReviewDto,
  ) {
    const review = await this.reviewRepo.findById({ id: reviewId });
    if (!review || review.isDeleted) throw new NotFoundException('Review not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    if (!isAdmin && review.pharmacyId.toString() !== actor.pharmacyId) {
      throw new ForbiddenException(
        'Cannot reply to reviews for another pharmacy',
      );
    }

    return this.reviewRepo.findOneAndUpdate({
      filter: { _id: review._id },
      update: {
        pharmacyReply: dto.reply.trim(),
        repliedBy: new Types.ObjectId(actor._id),
        repliedAt: new Date(),
      },
    });
  }

  async moderate(reviewId: string, dto: ModerateReviewDto) {
    const updated = await this.reviewRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(reviewId), isDeleted: { $ne: true } },
      update: { moderationStatus: dto.moderationStatus },
    });
    if (!updated) throw new NotFoundException('Review not found');
    await this.recalculatePharmacyRating(updated.pharmacyId);
    return updated;
  }

  private async recalculatePharmacyRating(pharmacyId: Types.ObjectId) {
    const approved = await this.reviewRepo.find({
      filter: {
        pharmacyId,
        moderationStatus: ReviewModerationStatus.APPROVED,
        isDeleted: { $ne: true },
      },
    });
    const reviewsCount = approved.length;
    const avg =
      reviewsCount === 0
        ? 0
        : Number(
            (
              approved.reduce((acc, r) => acc + r.rating, 0) / reviewsCount
            ).toFixed(2),
          );
    await this.pharmacyRepo.updateOne({
      filter: { _id: pharmacyId },
      update: { rating: avg, reviewsCount },
    });
  }
}
