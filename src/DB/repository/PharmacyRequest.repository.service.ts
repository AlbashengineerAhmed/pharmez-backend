import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  PharmacyRequest,
  PharmacyRequestDocument,
} from '../model/PharmacyRequest.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class PharmacyRequestRepositoryService extends DataBaseRepository<PharmacyRequestDocument> {
  constructor(
    @InjectModel(PharmacyRequest.name) model: Model<PharmacyRequestDocument>,
  ) {
    super(model);
  }
}
