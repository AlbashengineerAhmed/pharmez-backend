import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  PharmacyStaffRole,
  PharmacyStaffStatus,
} from '../../../DB/model/PharmacyStaff.model';

export class InvitePharmacyStaffDto {
  @ApiProperty({ example: 'pharmacist@pharmez.eg' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ example: 'Dr. Omar Sherif' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: '+201001112233' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ enum: [PharmacyStaffRole.PHARMACIST, PharmacyStaffRole.ASSISTANT] })
  @IsEnum([PharmacyStaffRole.PHARMACIST, PharmacyStaffRole.ASSISTANT])
  staffRole: PharmacyStaffRole;

  @ApiPropertyOptional({ type: [String], example: ['inventory:write', 'prescriptions:review', 'orders:manage'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}

export class UpdatePharmacyStaffDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @ApiPropertyOptional({ enum: PharmacyStaffStatus })
  @IsOptional()
  @IsEnum(PharmacyStaffStatus)
  status?: PharmacyStaffStatus;
}
