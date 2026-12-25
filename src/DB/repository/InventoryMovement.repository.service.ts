import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  InventoryMovement,
  InventoryMovementDocument,
} from '../model/InventoryMovement.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class InventoryMovementRepositoryService extends DataBaseRepository<InventoryMovementDocument> {
  constructor(
    @InjectModel(InventoryMovement.name)
    model: Model<InventoryMovementDocument>,
  ) {
    super(model);
  }
}
