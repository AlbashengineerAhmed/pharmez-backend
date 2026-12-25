import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Medicine, MedicineDocument } from '../model/Medicine.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class MedicineRepositoryService extends DataBaseRepository<MedicineDocument> {
  constructor(@InjectModel(Medicine.name) model: Model<MedicineDocument>) {
    super(model);
  }
}
