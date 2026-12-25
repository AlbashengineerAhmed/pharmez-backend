import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  OrderStatusHistory,
  OrderStatusHistoryDocument,
} from '../model/OrderStatusHistory.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class OrderStatusHistoryRepositoryService extends DataBaseRepository<OrderStatusHistoryDocument> {
  constructor(
    @InjectModel(OrderStatusHistory.name)
    model: Model<OrderStatusHistoryDocument>,
  ) {
    super(model);
  }
}
