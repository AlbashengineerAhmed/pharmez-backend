import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ReviewModerationStatus } from '../../DB/model/Review.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CreateReviewDto,
  ModerateReviewDto,
  ReplyReviewDto,
} from './dto/review.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @ApiOperation({ summary: 'List approved reviews (filterable by pharmacy or medicine)' })
  @Get()
  list(
    @Query()
    query: PaginationQueryDto & {
      pharmacyId?: string;
      medicineId?: string;
      moderationStatus?: ReviewModerationStatus;
    },
  ) {
    return this.reviewsService.list(query);
  }

  @Auth()
  @ApiOperation({ summary: 'Create verified customer review on a delivered order' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateReviewDto) {
    return this.reviewsService.create(actor, dto);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Pharmacy reply to a customer review' })
  @Patch(':id/reply')
  reply(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReplyReviewDto,
  ) {
    return this.reviewsService.reply(actor, id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin moderation of review visibility' })
  @Patch(':id/moderate')
  moderate(@Param('id') id: string, @Body() dto: ModerateReviewDto) {
    return this.reviewsService.moderate(id, dto);
  }
}
