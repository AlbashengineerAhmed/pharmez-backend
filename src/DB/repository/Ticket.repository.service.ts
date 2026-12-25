import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Ticket, TicketDocument } from '../model/Ticket.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class TicketRepositoryService extends DataBaseRepository<TicketDocument> {
  constructor(@InjectModel(Ticket.name) model: Model<TicketDocument>) {
    super(model);
  }
}
