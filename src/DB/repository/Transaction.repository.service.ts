import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Transaction, TransactionDocument } from '../model/Transaction.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class TransactionRepositoryService extends DataBaseRepository<TransactionDocument> {
  constructor(
    @InjectModel(Transaction.name) model: Model<TransactionDocument>,
  ) {
    super(model);
  }
}
