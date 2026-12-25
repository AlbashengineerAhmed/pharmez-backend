import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class AddCartItemDto {
  @ApiProperty()
  @IsMongoId()
  pharmacyId: string;

  @ApiProperty()
  @IsMongoId()
  medicineId: string;

  @ApiProperty({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({
    description: 'Set true to clear items from another pharmacy and replace cart',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  replacePharmacy?: boolean;
}

export class UpdateCartItemDto {
  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;
}

export class ApplyCartCouponDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;
}
