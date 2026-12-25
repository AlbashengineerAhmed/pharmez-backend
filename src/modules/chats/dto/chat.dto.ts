import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsMongoId, IsOptional, IsString } from 'class-validator';

export class CreateChatDto {
  @ApiProperty()
  @IsMongoId()
  pharmacyId: string;
}

export class FlagChatDto {
  @ApiProperty({ default: true })
  @IsBoolean()
  isFlagged: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}
