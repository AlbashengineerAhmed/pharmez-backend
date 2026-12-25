import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Offer, OfferDocument } from '../model/Offer.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class OfferRepositoryService extends DataBaseRepository<OfferDocument> {
  constructor(@InjectModel(Offer.name) model: Model<OfferDocument>) {
    super(model);
  }
}
