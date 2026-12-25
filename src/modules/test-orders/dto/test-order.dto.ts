import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { TestOrderStatus } from '../../../DB/model/TestOrder.model';

export class CreateTestOrderDto {
  @ApiProperty()
  @IsMongoId()
  pharmacyId: string;

  @ApiProperty()
  @IsMongoId()
  testId: string;

  @ApiProperty()
  @IsDateString()
  scheduledDate: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  homeVisitAddress: string;
}

export class UpdateTestOrderStatusDto {
  @ApiProperty({ enum: TestOrderStatus })
  @IsEnum(TestOrderStatus)
  status: TestOrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resultSummary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resultFileKey?: string;
}
