import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { PharmacyRequestStatus } from '../../../DB/model/PharmacyRequest.model';

export class CreatePharmacyRequestDto {
  @ApiProperty({ example: 'Zamalek Wellness Pharmacy' })
  @IsString()
  @IsNotEmpty()
  pharmacyName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pharmacyNameAr?: string;

  @ApiProperty({ example: 'EG-MOH-99210' })
  @IsString()
  @IsNotEmpty()
  licenseNumber: string;

  @ApiProperty({ example: 'private/licenses/12345.pdf' })
  @IsString()
  @IsNotEmpty()
  licenseDocumentKey: string;

  @ApiProperty({ example: '+20227351100' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({ example: '12 26th of July Corridor, Zamalek' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ example: 'Zamalek' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty({ example: 'Cairo' })
  @IsString()
  @IsNotEmpty()
  governorate: string;

  @ApiPropertyOptional({ default: 31.2197 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ default: 30.0609 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;
}

export class ReviewPharmacyRequestDto {
  @ApiProperty({
    enum: [PharmacyRequestStatus.APPROVED, PharmacyRequestStatus.REJECTED],
  })
  @IsEnum([PharmacyRequestStatus.APPROVED, PharmacyRequestStatus.REJECTED])
  decision: PharmacyRequestStatus.APPROVED | PharmacyRequestStatus.REJECTED;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewNotes?: string;
}
