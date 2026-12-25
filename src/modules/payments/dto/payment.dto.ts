import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class StartPaymentCheckoutDto {
  @ApiProperty()
  @IsMongoId()
  orderId: string;

  @ApiProperty({ example: 'idem_order_123456' })
  @IsString()
  @IsNotEmpty()
  idempotencyKey: string;
}

export class RefundPaymentDto {
  @ApiPropertyOptional({ example: 'Order cancelled prior to dispatch' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount?: number;
}
