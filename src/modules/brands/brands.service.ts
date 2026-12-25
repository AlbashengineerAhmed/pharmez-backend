import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import slugify from 'slugify';
import { BrandRepositoryService } from '../../DB/repository/Brand.repository.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CreateBrandDto, UpdateBrandDto } from './dto/brand.dto';

@Injectable()
export class BrandsService {
  constructor(private readonly brandRepo: BrandRepositoryService) {}

  async create(dto: CreateBrandDto) {
    const slug = slugify(dto.name, { lower: true, strict: true });
    const existing = await this.brandRepo.findOne({
      filter: { slug, isDeleted: { $ne: true } },
    });
    if (existing) {
      throw new ConflictException(`Brand '${slug}' already exists`);
    }
    return this.brandRepo.create({
      name: dto.name.trim(),
      nameAr: dto.nameAr?.trim() ?? '',
      slug,
      logoUrl: dto.logoUrl,
      country: dto.country,
      isActive: true,
    });
  }

  async list(query: PaginationQueryDto) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { nameAr: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.brandRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit ?? 50,
      sort: { name: 1 },
    });
  }

  async update(id: string, dto: UpdateBrandDto) {
    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.nameAr !== undefined) update.nameAr = dto.nameAr.trim();
    if (dto.logoUrl !== undefined) update.logoUrl = dto.logoUrl;
    if (dto.country !== undefined) update.country = dto.country;
    if (dto.isActive !== undefined) update.isActive = dto.isActive;

    const updated = await this.brandRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update,
    });
    if (!updated) throw new NotFoundException('Brand not found');
    return updated;
  }

  async remove(id: string) {
    const updated = await this.brandRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update: { isDeleted: true, isActive: false, deletedAt: new Date() },
    });
    if (!updated) throw new NotFoundException('Brand not found');
    return { deleted: true, id };
  }
}
