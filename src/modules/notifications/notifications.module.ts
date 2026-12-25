import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { NotificationOutboxWorker } from './notification-outbox.worker';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsGateway, NotificationOutboxWorker],
  exports: [NotificationsService, NotificationsGateway],
})
export class NotificationsModule { }
