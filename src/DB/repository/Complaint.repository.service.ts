import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Complaint, ComplaintDocument } from '../model/Complaint.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class ComplaintRepositoryService extends DataBaseRepository<ComplaintDocument> {
  constructor(@InjectModel(Complaint.name) model: Model<ComplaintDocument>) {
    super(model);
  }
}
