import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { NotificationType } from '../../../DB/model/Notification.model';
import { RoleSlug } from '../../../common/types';

export class BroadcastNotificationDto {
  @ApiProperty({ example: 'Ramadan Care Campaign Live' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  titleAr?: string;

  @ApiProperty({ example: 'Use code CARE10 at participating pharmacies.' })
  @IsString()
  @IsNotEmpty()
  body: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bodyAr?: string;

  @ApiPropertyOptional({ enum: RoleSlug })
  @IsOptional()
  @IsEnum(RoleSlug)
  targetRole?: RoleSlug;

  @ApiPropertyOptional({ enum: NotificationType, default: NotificationType.SYSTEM })
  @IsOptional()
  @IsEnum(NotificationType)
  type?: NotificationType;
}
