import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MedicalTest, MedicalTestDocument } from '../model/MedicalTest.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class MedicalTestRepositoryService extends DataBaseRepository<MedicalTestDocument> {
  constructor(
    @InjectModel(MedicalTest.name) model: Model<MedicalTestDocument>,
  ) {
    super(model);
  }
}
