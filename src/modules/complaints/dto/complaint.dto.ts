import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import {
  ComplaintSeverity,
  ComplaintStatus,
} from '../../../DB/model/Complaint.model';

export class CreateComplaintDto {
  @ApiProperty()
  @IsMongoId()
  pharmacyId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  orderId?: string;

  @ApiProperty({ example: 'Missing item from sealed parcel' })
  @IsString()
  @IsNotEmpty()
  subject: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({ enum: ComplaintSeverity, default: ComplaintSeverity.MEDIUM })
  @IsOptional()
  @IsEnum(ComplaintSeverity)
  severity?: ComplaintSeverity;
}

export class AssignComplaintDto {
  @ApiProperty()
  @IsMongoId()
  assignedTo: string;
}

export class UpdateComplaintStatusDto {
  @ApiProperty({ enum: ComplaintStatus })
  @IsEnum(ComplaintStatus)
  status: ComplaintStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resolutionNote?: string;
}
