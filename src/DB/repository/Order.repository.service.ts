import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Order, OrderDocument } from '../model/Order.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class OrderRepositoryService extends DataBaseRepository<OrderDocument> {
  constructor(@InjectModel(Order.name) model: Model<OrderDocument>) {
    super(model);
  }
}
