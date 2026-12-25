import { Module } from '@nestjs/common';
import { OrderStatusHistoryModule } from '../order-status-history/order-status-history.module';
import { DeliveryController } from './delivery.controller';
import { DeliveryService } from './delivery.service';

@Module({
  imports: [OrderStatusHistoryModule],
  controllers: [DeliveryController],
  providers: [DeliveryService],
  exports: [DeliveryService],
})
export class DeliveryModule {}
