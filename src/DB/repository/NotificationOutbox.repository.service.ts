import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  NotificationOutbox,
  NotificationOutboxDocument,
} from '../model/NotificationOutbox.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class NotificationOutboxRepositoryService extends DataBaseRepository<NotificationOutboxDocument> {
  constructor(
    @InjectModel(NotificationOutbox.name)
    model: Model<NotificationOutboxDocument>,
  ) {
    super(model);
  }
}
