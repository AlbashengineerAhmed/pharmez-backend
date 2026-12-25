import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Payment, PaymentDocument } from '../model/Payment.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class PaymentRepositoryService extends DataBaseRepository<PaymentDocument> {
  constructor(@InjectModel(Payment.name) model: Model<PaymentDocument>) {
    super(model);
  }
}
