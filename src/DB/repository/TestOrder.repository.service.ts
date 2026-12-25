import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TestOrder, TestOrderDocument } from '../model/TestOrder.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class TestOrderRepositoryService extends DataBaseRepository<TestOrderDocument> {
  constructor(@InjectModel(TestOrder.name) model: Model<TestOrderDocument>) {
    super(model);
  }
}
