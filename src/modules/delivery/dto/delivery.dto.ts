import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class RegisterDeliveryAgentDto {
  @ApiProperty()
  @IsMongoId()
  userId: string;

  @ApiPropertyOptional({ default: 'motorcycle' })
  @IsOptional()
  @IsString()
  vehicleType?: string;

  @ApiPropertyOptional({ example: 'CAI-8421' })
  @IsOptional()
  @IsString()
  licensePlate?: string;
}

export class AssignDeliveryTaskDto {
  @ApiProperty()
  @IsMongoId()
  orderId: string;

  @ApiProperty({ description: 'User ObjectId of delivery_agent' })
  @IsMongoId()
  deliveryAgentId: string;
}

export class UpdateDeliveryAvailabilityDto {
  @ApiProperty()
  @IsBoolean()
  isAvailable: boolean;
}

export class CompleteDeliveryDto {
  @ApiPropertyOptional({ example: 'Handed sealed parcel directly to recipient' })
  @IsOptional()
  @IsString()
  proofNotes?: string;
}

export class FailDeliveryDto {
  @ApiProperty({ example: 'Customer unavailable at dropoff pin after 3 call attempts' })
  @IsString()
  @IsNotEmpty()
  reason: string;
}
