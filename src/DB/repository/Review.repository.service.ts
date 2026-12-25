import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Review, ReviewDocument } from '../model/Review.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class ReviewRepositoryService extends DataBaseRepository<ReviewDocument> {
  constructor(@InjectModel(Review.name) model: Model<ReviewDocument>) {
    super(model);
  }
}
