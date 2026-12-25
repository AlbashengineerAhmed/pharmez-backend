import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Setting, SettingDocument } from '../model/Setting.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class SettingRepositoryService extends DataBaseRepository<SettingDocument> {
  constructor(@InjectModel(Setting.name) model: Model<SettingDocument>) {
    super(model);
  }
}
