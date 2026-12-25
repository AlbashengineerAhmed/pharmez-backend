import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuditLog, AuditLogDocument } from '../model/AuditLog.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class AuditLogRepositoryService extends DataBaseRepository<AuditLogDocument> {
  constructor(@InjectModel(AuditLog.name) model: Model<AuditLogDocument>) {
    super(model);
  }
}
