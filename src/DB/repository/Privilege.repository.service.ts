import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Privilege, PrivilegeDocument } from '../model/Privilege.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class PrivilegeRepositoryService extends DataBaseRepository<PrivilegeDocument> {
  constructor(@InjectModel(Privilege.name) model: Model<PrivilegeDocument>) {
    super(model);
  }
}
