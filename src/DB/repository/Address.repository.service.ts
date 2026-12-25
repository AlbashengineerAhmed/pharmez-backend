import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Address, AddressDocument } from '../model/Address.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class AddressRepositoryService extends DataBaseRepository<AddressDocument> {
  constructor(@InjectModel(Address.name) model: Model<AddressDocument>) {
    super(model);
  }
}
