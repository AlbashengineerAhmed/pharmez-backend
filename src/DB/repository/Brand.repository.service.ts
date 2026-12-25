import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Brand, BrandDocument } from '../model/Brand.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class BrandRepositoryService extends DataBaseRepository<BrandDocument> {
  constructor(@InjectModel(Brand.name) model: Model<BrandDocument>) {
    super(model);
  }
}
