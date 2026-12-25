import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Pharmacy, PharmacyDocument } from '../model/Pharmacy.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class PharmacyRepositoryService extends DataBaseRepository<PharmacyDocument> {
  constructor(@InjectModel(Pharmacy.name) model: Model<PharmacyDocument>) {
    super(model);
  }

  async findNearby(params: {
    longitude: number;
    latitude: number;
    maxDistanceMeters: number;
    limit?: number;
  }): Promise<PharmacyDocument[]> {
    return this.model
      .find({
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
        location: {
          $nearSphere: {
            $geometry: {
              type: 'Point',
              coordinates: [params.longitude, params.latitude],
            },
            $maxDistance: params.maxDistanceMeters,
          },
        },
      })
      .limit(params.limit ?? 20)
      .exec();
  }
}
