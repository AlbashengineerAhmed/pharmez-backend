import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Prescription, PrescriptionDocument } from '../model/Prescription.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class PrescriptionRepositoryService extends DataBaseRepository<PrescriptionDocument> {
  constructor(
    @InjectModel(Prescription.name) model: Model<PrescriptionDocument>,
  ) {
    super(model);
  }
}
