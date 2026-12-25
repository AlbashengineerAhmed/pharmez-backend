import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { DeliveryTask, DeliveryTaskDocument } from '../model/DeliveryTask.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class DeliveryTaskRepositoryService extends DataBaseRepository<DeliveryTaskDocument> {
  constructor(
    @InjectModel(DeliveryTask.name) model: Model<DeliveryTaskDocument>,
  ) {
    super(model);
  }
}
