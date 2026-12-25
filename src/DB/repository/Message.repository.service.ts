import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Message, MessageDocument } from '../model/Message.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class MessageRepositoryService extends DataBaseRepository<MessageDocument> {
  constructor(@InjectModel(Message.name) model: Model<MessageDocument>) {
    super(model);
  }
}
