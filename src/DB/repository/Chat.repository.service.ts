import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Chat, ChatDocument } from '../model/Chat.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class ChatRepositoryService extends DataBaseRepository<ChatDocument> {
  constructor(@InjectModel(Chat.name) model: Model<ChatDocument>) {
    super(model);
  }
}
