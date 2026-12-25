import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PharmacyRequestsController } from './pharmacy-requests.controller';
import { PharmacyRequestsService } from './pharmacy-requests.service';

@Module({
  imports: [NotificationsModule],
  controllers: [PharmacyRequestsController],
  providers: [PharmacyRequestsService],
  exports: [PharmacyRequestsService],
})
export class PharmacyRequestsModule {}
