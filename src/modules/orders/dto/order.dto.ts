import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { OrderPaymentMethod, OrderStatus } from '../../../DB/model/Order.model';

export class CheckoutAddressDto {
  @ApiProperty({ example: 'Home' })
  @IsString()
  @IsNotEmpty()
  label: string;

  @ApiProperty({ example: 'Cairo' })
  @IsString()
  @IsNotEmpty()
  governorate: string;

  @ApiProperty({ example: 'Maadi' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty({ example: 'Road 9' })
  @IsString()
  @IsNotEmpty()
  street: string;

  @ApiProperty({ example: '24B' })
  @IsString()
  @IsNotEmpty()
  building: string;

  @ApiProperty({ example: '+201002458891' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateOrderDto {
  @ApiPropertyOptional({ description: 'Saved address ObjectId' })
  @IsOptional()
  @IsMongoId()
  addressId?: string;

  @ApiPropertyOptional({ type: CheckoutAddressDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckoutAddressDto)
  deliveryAddress?: CheckoutAddressDto;

  @ApiProperty({
    enum: OrderPaymentMethod,
    default: OrderPaymentMethod.CASH_ON_DELIVERY,
  })
  @IsEnum(OrderPaymentMethod)
  paymentMethod: OrderPaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  prescriptionId?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional({ example: 'Ordered by mistake' })
  @IsOptional()
  @IsString()
  reason?: string;
}
