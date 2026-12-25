import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, IsString } from 'class-validator';
import { PrescriptionStatus } from '../../../DB/model/Prescription.model';

export class CreatePrescriptionDto {
  @ApiProperty()
  @IsMongoId()
  pharmacyId: string;

  @ApiPropertyOptional({ description: 'Optional private file key if already uploaded via /uploads/private' })
  @IsOptional()
  @IsString()
  fileKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  patientNotes?: string;
}

export class ReviewPrescriptionDto {
  @ApiProperty({
    enum: [
      PrescriptionStatus.UNDER_REVIEW,
      PrescriptionStatus.APPROVED,
      PrescriptionStatus.REJECTED,
    ],
  })
  @IsEnum([
    PrescriptionStatus.UNDER_REVIEW,
    PrescriptionStatus.APPROVED,
    PrescriptionStatus.REJECTED,
  ])
  status:
    | PrescriptionStatus.UNDER_REVIEW
    | PrescriptionStatus.APPROVED
    | PrescriptionStatus.REJECTED;

  @ApiPropertyOptional({ example: 'Dosage verified by pharmacist' })
  @IsOptional()
  @IsString()
  reviewNotes?: string;
}
