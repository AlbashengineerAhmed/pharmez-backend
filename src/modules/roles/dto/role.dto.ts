import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsArray,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'Compliance Auditor' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'compliance_auditor' })
  @IsString()
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  privilegeIds?: string[];
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {}

export class AssignRolePrivilegesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsMongoId({ each: true })
  privilegeIds: string[];
}
