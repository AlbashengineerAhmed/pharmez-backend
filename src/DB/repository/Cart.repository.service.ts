import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Cart, CartDocument } from '../model/Cart.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class CartRepositoryService extends DataBaseRepository<CartDocument> {
  constructor(@InjectModel(Cart.name) model: Model<CartDocument>) {
    super(model);
  }
}
