import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { JobLock, JobLockDocument } from '../model/JobLock.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class JobLockRepositoryService extends DataBaseRepository<JobLockDocument> {
  constructor(@InjectModel(JobLock.name) model: Model<JobLockDocument>) {
    super(model);
  }
}
