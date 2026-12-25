import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateMedicalTestDto {
  @ApiProperty({ example: 'Vitamin D (25-OH) Panel' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nameAr?: string;

  @ApiProperty({ example: 'Vitamins' })
  @IsString()
  @IsNotEmpty()
  category: string;

  @ApiProperty({ example: 'Venous Blood' })
  @IsString()
  @IsNotEmpty()
  sampleType: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preparationNotes?: string;

  @ApiProperty({ example: 450 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price: number;

  @ApiPropertyOptional({ default: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  turnaroundHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  pharmacyId?: string;
}

export class UpdateMedicalTestDto extends PartialType(CreateMedicalTestDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
