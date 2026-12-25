import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { RefreshToken, RefreshTokenDocument } from '../model/RefreshToken.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class RefreshTokenRepositoryService extends DataBaseRepository<RefreshTokenDocument> {
  constructor(
    @InjectModel(RefreshToken.name) model: Model<RefreshTokenDocument>,
  ) {
    super(model);
  }

  async revokeFamily(familyId: string, session?: ClientSession): Promise<void> {
    await this.model.updateMany(
      { familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
      session ? { session } : undefined,
    );
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.model.updateMany(
      { userId: new Types.ObjectId(userId), revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    );
  }
}
