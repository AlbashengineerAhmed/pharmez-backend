import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { OtpCode, OtpCodeDocument } from '../model/OtpCode.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class OtpCodeRepositoryService extends DataBaseRepository<OtpCodeDocument> {
  constructor(@InjectModel(OtpCode.name) model: Model<OtpCodeDocument>) {
    super(model);
  }
}
