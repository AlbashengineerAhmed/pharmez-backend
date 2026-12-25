import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { DosageForm } from '../../../DB/model/Medicine.model';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreateMedicineDto {
  @ApiProperty({ example: 'Panadol Extra 500mg' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: 'بانادول إكسترا 500 مجم' })
  @IsOptional()
  @IsString()
  nameAr?: string;

  @ApiProperty({ example: 'Paracetamol + Caffeine' })
  @IsString()
  @IsNotEmpty()
  genericName: string;

  @ApiProperty({ type: [String], example: ['Paracetamol 500mg', 'Caffeine 65mg'] })
  @IsArray()
  @IsString({ each: true })
  activeIngredients: string[];

  @ApiProperty()
  @IsMongoId()
  categoryId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  subcategoryId?: string;

  @ApiProperty()
  @IsMongoId()
  brandId: string;

  @ApiProperty({ enum: DosageForm })
  @IsEnum(DosageForm)
  dosageForm: DosageForm;

  @ApiPropertyOptional({ example: '500mg / 65mg' })
  @IsOptional()
  @IsString()
  strength?: string;

  @ApiProperty({ example: '24 Film-Coated Tablets' })
  @IsString()
  @IsNotEmpty()
  packSize: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresPrescription?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  galleryUrls?: string[];

  @ApiProperty({ example: 95 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  basePrice: number;
}

export class UpdateMedicineDto extends PartialType(CreateMedicineDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListMedicinesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subcategoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandId?: string;

  @ApiPropertyOptional({ enum: ['rx', 'otc', 'all'] })
  @IsOptional()
  @IsString()
  rxOnly?: 'rx' | 'otc' | 'all';

  @ApiPropertyOptional({ enum: DosageForm })
  @IsOptional()
  @IsEnum(DosageForm)
  dosageForm?: DosageForm;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categorySlug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pharmacyId?: string;

  @ApiPropertyOptional({ enum: ['featured', 'price_asc', 'price_desc', 'rating'] })
  @IsOptional()
  @IsString()
  sort?: 'featured' | 'price_asc' | 'price_desc' | 'rating';
}
