import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  DeliveryAgent,
  DeliveryAgentDocument,
} from '../model/DeliveryAgent.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class DeliveryAgentRepositoryService extends DataBaseRepository<DeliveryAgentDocument> {
  constructor(
    @InjectModel(DeliveryAgent.name) model: Model<DeliveryAgentDocument>,
  ) {
    super(model);
  }
}
