import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ReviewModerationStatus } from '../../../DB/model/Review.model';

export class CreateReviewDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  orderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  pharmacyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  medicineId?: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  comment?: string;
}

export class ReplyReviewDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reply: string;
}

export class ModerateReviewDto {
  @ApiProperty({ enum: ReviewModerationStatus })
  @IsEnum(ReviewModerationStatus)
  moderationStatus: ReviewModerationStatus;
}
