import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrderStatusHistoryModule } from '../order-status-history/order-status-history.module';
import { JobsService } from './jobs.service';

@Module({
  imports: [InventoryModule, OrderStatusHistoryModule, NotificationsModule],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule { }
