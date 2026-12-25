import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Category, CategoryDocument } from '../model/Category.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class CategoryRepositoryService extends DataBaseRepository<CategoryDocument> {
  constructor(@InjectModel(Category.name) model: Model<CategoryDocument>) {
    super(model);
  }
}
