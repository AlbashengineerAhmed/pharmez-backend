import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ChronicDisease,
  ChronicDiseaseDocument,
} from '../model/ChronicDisease.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class ChronicDiseaseRepositoryService extends DataBaseRepository<ChronicDiseaseDocument> {
  constructor(
    @InjectModel(ChronicDisease.name) model: Model<ChronicDiseaseDocument>,
  ) {
    super(model);
  }
}
