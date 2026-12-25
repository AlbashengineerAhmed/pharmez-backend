import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import slugify from 'slugify';
import { CategoryRepositoryService } from '../../DB/repository/Category.repository.service';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categoryRepo: CategoryRepositoryService,
    private readonly medicineRepo: MedicineRepositoryService,
  ) { }

  async create(dto: CreateCategoryDto) {
    if (dto.parentId) {
      const parent = await this.categoryRepo.findOne({
        filter: { _id: new Types.ObjectId(dto.parentId), isDeleted: { $ne: true } },
      });
      if (!parent) throw new NotFoundException('Parent category not found');
    }

    const baseSlug = slugify(dto.name, { lower: true, strict: true });
    const existing = await this.categoryRepo.findOne({
      filter: { slug: baseSlug, isDeleted: { $ne: true } },
    });
    if (existing) {
      throw new ConflictException(`Category slug '${baseSlug}' already exists`);
    }

    return this.categoryRepo.create({
      name: dto.name.trim(),
      nameAr: dto.nameAr?.trim() ?? '',
      slug: baseSlug,
      description: dto.description ?? '',
      descriptionAr: dto.descriptionAr ?? '',
      imageUrl: dto.imageUrl,
      parentId: dto.parentId ? new Types.ObjectId(dto.parentId) : null,
      isActive: true,
    });
  }

  async list(query: PaginationQueryDto & { parentId?: string }) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.parentId === 'root') {
      filter.parentId = null;
    } else if (query.parentId && Types.ObjectId.isValid(query.parentId)) {
      filter.parentId = new Types.ObjectId(query.parentId);
    }
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { nameAr: { $regex: query.search, $options: 'i' } },
      ];
    }

    const result = await this.categoryRepo.paginate({
      filter,
      populate: { path: 'parentId', select: 'name nameAr slug' },
      page: query.page,
      limit: query.limit ?? 50,
      sort: { name: 1 },
    });

    const meds = await this.medicineRepo.find({
      filter: { isActive: true, isDeleted: { $ne: true } },
      select: 'categoryId',
    });
    const countByCat = new Map<string, number>();
    for (const m of meds) {
      const key = m.categoryId?.toString();
      if (key) countByCat.set(key, (countByCat.get(key) ?? 0) + 1);
    }

    const items = result.items.map((cat) => {
      const plain = cat.toObject() as unknown as Record<string, unknown>;
      return {
        ...plain,
        medicinesCount: countByCat.get(cat._id.toString()) ?? 0,
      };
    });

    return { items, meta: result.meta };
  }

  async findBySlugOrId(slugOrId: string) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (Types.ObjectId.isValid(slugOrId)) {
      filter._id = new Types.ObjectId(slugOrId);
    } else {
      filter.slug = slugOrId.toLowerCase();
    }
    const category = await this.categoryRepo.findOne({ filter });
    if (!category) throw new NotFoundException('Category not found');
    const subcategories = await this.categoryRepo.find({
      filter: { parentId: category._id, isDeleted: { $ne: true } },
    });
    const plain = category.toObject() as unknown as Record<string, unknown>;
    return { ...plain, subcategories };
  }

  async update(id: string, dto: UpdateCategoryDto) {
    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.nameAr !== undefined) update.nameAr = dto.nameAr.trim();
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.descriptionAr !== undefined) update.descriptionAr = dto.descriptionAr;
    if (dto.imageUrl !== undefined) update.imageUrl = dto.imageUrl;
    if (dto.isActive !== undefined) update.isActive = dto.isActive;
    if (dto.parentId !== undefined) {
      update.parentId = dto.parentId ? new Types.ObjectId(dto.parentId) : null;
    }

    const updated = await this.categoryRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update,
    });
    if (!updated) throw new NotFoundException('Category not found');
    return updated;
  }

  async remove(id: string) {
    const updated = await this.categoryRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update: { isDeleted: true, isActive: false, deletedAt: new Date() },
    });
    if (!updated) throw new NotFoundException('Category not found');
    return { deleted: true, id };
  }
}
