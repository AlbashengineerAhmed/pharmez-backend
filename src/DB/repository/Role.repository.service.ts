import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Role, RoleDocument } from '../model/Role.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class RoleRepositoryService extends DataBaseRepository<RoleDocument> {
  constructor(@InjectModel(Role.name) model: Model<RoleDocument>) {
    super(model);
  }
}
