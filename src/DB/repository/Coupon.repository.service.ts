import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Coupon, CouponDocument } from '../model/Coupon.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class CouponRepositoryService extends DataBaseRepository<CouponDocument> {
  constructor(@InjectModel(Coupon.name) model: Model<CouponDocument>) {
    super(model);
  }
}
