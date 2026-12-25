import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Notification, NotificationDocument } from '../model/Notification.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class NotificationRepositoryService extends DataBaseRepository<NotificationDocument> {
  constructor(
    @InjectModel(Notification.name) model: Model<NotificationDocument>,
  ) {
    super(model);
  }
}
