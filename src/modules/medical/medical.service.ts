import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ChronicDiseaseRepositoryService } from '../../DB/repository/ChronicDisease.repository.service';
import { IAuthenticatedUser } from '../../common/types';
import { CreateChronicDiseaseDto } from './dto/medical.dto';

@Injectable()
export class MedicalService {
  constructor(
    private readonly chronicRepo: ChronicDiseaseRepositoryService,
  ) {}

  async createRecord(
    actor: IAuthenticatedUser,
    dto: CreateChronicDiseaseDto,
  ) {
    return this.chronicRepo.create({
      customerId: new Types.ObjectId(actor._id),
      conditionName: dto.conditionName.trim(),
      diagnosedYear: dto.diagnosedYear,
      allergies: dto.allergies ?? [],
      notes: dto.notes ?? '',
      consentGiven: dto.consentGiven ?? true,
    });
  }

  async listMyRecords(actor: IAuthenticatedUser) {
    return this.chronicRepo.find({
      filter: {
        customerId: new Types.ObjectId(actor._id),
        isDeleted: { $ne: true },
      },
      sort: { createdAt: -1 },
    });
  }

  async deleteMyRecord(actor: IAuthenticatedUser, id: string) {
    const rec = await this.chronicRepo.findById({ id });
    if (!rec || rec.isDeleted) throw new NotFoundException('Record not found');
    if (rec.customerId.toString() !== actor._id) {
      throw new ForbiddenException('Access denied to patient medical record');
    }
    await this.chronicRepo.updateOne({
      filter: { _id: rec._id },
      update: { isDeleted: true },
    });
    return { deleted: true, id };
  }
}
