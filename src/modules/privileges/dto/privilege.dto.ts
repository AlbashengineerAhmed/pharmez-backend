import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreatePrivilegeDto {
  @ApiProperty({ example: 'pharmacies:approve' })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ example: 'Approve Pharmacies' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'pharmacies' })
  @IsString()
  @IsNotEmpty()
  module: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdatePrivilegeDto extends PartialType(CreatePrivilegeDto) {}
