import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  PharmacyStaff,
  PharmacyStaffDocument,
} from '../model/PharmacyStaff.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class PharmacyStaffRepositoryService extends DataBaseRepository<PharmacyStaffDocument> {
  constructor(
    @InjectModel(PharmacyStaff.name) model: Model<PharmacyStaffDocument>,
  ) {
    super(model);
  }
}
