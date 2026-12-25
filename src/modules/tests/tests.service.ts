import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import slugify from 'slugify';
import { MedicalTestRepositoryService } from '../../DB/repository/MedicalTest.repository.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  CreateMedicalTestDto,
  UpdateMedicalTestDto,
} from './dto/medical-test.dto';

@Injectable()
export class TestsService {
  constructor(private readonly testRepo: MedicalTestRepositoryService) {}

  async list(query: PaginationQueryDto & { category?: string }) {
    const filter: Record<string, unknown> = {
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (query.category) filter.category = query.category;
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { nameAr: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.testRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit,
    });
  }

  async create(dto: CreateMedicalTestDto) {
    const slug = `${slugify(dto.name, { lower: true, strict: true })}-${Date.now().toString().slice(-4)}`;
    return this.testRepo.create({
      name: dto.name.trim(),
      nameAr: dto.nameAr?.trim() ?? '',
      slug,
      category: dto.category.trim(),
      sampleType: dto.sampleType.trim(),
      preparationNotes: dto.preparationNotes ?? '',
      price: dto.price,
      turnaroundHours: dto.turnaroundHours ?? 24,
      pharmacyId: dto.pharmacyId ? new Types.ObjectId(dto.pharmacyId) : undefined,
      isActive: true,
    });
  }

  async update(id: string, dto: UpdateMedicalTestDto) {
    const updated = await this.testRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr } : {}),
        ...(dto.category ? { category: dto.category } : {}),
        ...(dto.sampleType ? { sampleType: dto.sampleType } : {}),
        ...(dto.preparationNotes !== undefined
          ? { preparationNotes: dto.preparationNotes }
          : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.turnaroundHours !== undefined
          ? { turnaroundHours: dto.turnaroundHours }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    if (!updated) throw new NotFoundException('Medical test not found');
    return updated;
  }

  async remove(id: string) {
    const updated = await this.testRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update: { isDeleted: true, isActive: false },
    });
    if (!updated) throw new NotFoundException('Medical test not found');
    return { deleted: true, id };
  }
}
