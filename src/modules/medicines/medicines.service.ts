import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import slugify from 'slugify';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { CategoryRepositoryService } from '../../DB/repository/Category.repository.service';
import { BrandRepositoryService } from '../../DB/repository/Brand.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import {
  CreateMedicineDto,
  ListMedicinesQueryDto,
  UpdateMedicineDto,
} from './dto/medicine.dto';

@Injectable()
export class MedicinesService {
  constructor(
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly categoryRepo: CategoryRepositoryService,
    private readonly brandRepo: BrandRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
  ) { }

  async create(dto: CreateMedicineDto) {
    const [category, brand] = await Promise.all([
      this.categoryRepo.findOne({
        filter: { _id: new Types.ObjectId(dto.categoryId), isDeleted: { $ne: true } },
      }),
      this.brandRepo.findOne({
        filter: { _id: new Types.ObjectId(dto.brandId), isDeleted: { $ne: true } },
      }),
    ]);

    if (!category) throw new BadRequestException('Invalid categoryId');
    if (!brand) throw new BadRequestException('Invalid brandId');

    if (dto.subcategoryId) {
      const sub = await this.categoryRepo.findOne({
        filter: { _id: new Types.ObjectId(dto.subcategoryId), isDeleted: { $ne: true } },
      });
      if (!sub) throw new BadRequestException('Invalid subcategoryId');
    }

    const baseSlug = slugify(dto.name, { lower: true, strict: true });
    const dup = await this.medicineRepo.findOne({
      filter: { slug: baseSlug, isDeleted: { $ne: true } },
    });
    const slug = dup ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    return this.medicineRepo.create({
      name: dto.name.trim(),
      nameAr: dto.nameAr?.trim() ?? '',
      slug,
      genericName: dto.genericName.trim(),
      activeIngredients: dto.activeIngredients.map((i) => i.trim()),
      categoryId: new Types.ObjectId(dto.categoryId),
      subcategoryId: dto.subcategoryId
        ? new Types.ObjectId(dto.subcategoryId)
        : undefined,
      brandId: new Types.ObjectId(dto.brandId),
      dosageForm: dto.dosageForm,
      strength: dto.strength?.trim() ?? '',
      packSize: dto.packSize.trim(),
      description: dto.description ?? '',
      descriptionAr: dto.descriptionAr ?? '',
      requiresPrescription: Boolean(dto.requiresPrescription),
      imageUrl: dto.imageUrl,
      galleryUrls: dto.galleryUrls ?? [],
      basePrice: dto.basePrice,
      isActive: true,
    });
  }

  async list(query: ListMedicinesQueryDto) {
    const filter: Record<string, unknown> = {
      isActive: true,
      isDeleted: { $ne: true },
    };

    if (query.categoryId && Types.ObjectId.isValid(query.categoryId)) {
      filter.categoryId = new Types.ObjectId(query.categoryId);
    } else if (query.categorySlug && query.categorySlug !== 'all') {
      const cat = await this.categoryRepo.findOne({
        filter: { slug: query.categorySlug.toLowerCase(), isDeleted: { $ne: true } },
      });
      if (cat) {
        filter.categoryId = cat._id;
      } else {
        return {
          items: [],
          meta: {
            total: 0,
            page: query.page ?? 1,
            limit: query.limit ?? 12,
            totalPages: 1,
          },
        };
      }
    }

    if (query.subcategoryId && Types.ObjectId.isValid(query.subcategoryId)) {
      filter.subcategoryId = new Types.ObjectId(query.subcategoryId);
    }
    if (query.brandId && query.brandId !== 'all' && Types.ObjectId.isValid(query.brandId)) {
      filter.brandId = new Types.ObjectId(query.brandId);
    }
    if (query.pharmacyId && Types.ObjectId.isValid(query.pharmacyId)) {
      const stocked = await this.inventoryRepo.find({
        filter: {
          pharmacyId: new Types.ObjectId(query.pharmacyId),
          isAvailable: true,
          quantity: { $gt: 0 },
        },
        select: 'medicineId',
      });
      const medIds = stocked.map((s) => s.medicineId);
      filter._id = { $in: medIds };
    }
    if (query.rxOnly === 'rx') filter.requiresPrescription = true;
    if (query.rxOnly === 'otc') filter.requiresPrescription = false;
    if (query.dosageForm) filter.dosageForm = query.dosageForm;

    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { nameAr: { $regex: query.search, $options: 'i' } },
        { genericName: { $regex: query.search, $options: 'i' } },
        { activeIngredients: { $regex: query.search, $options: 'i' } },
      ];
    }

    let sortObj: Record<string, 1 | -1> = { createdAt: -1 };
    if (query.sort === 'price_asc') sortObj = { basePrice: 1 };
    else if (query.sort === 'price_desc') sortObj = { basePrice: -1 };
    else if (query.sort === 'rating') sortObj = { rating: -1, createdAt: -1 };
    else if (query.sortBy) {
      sortObj = { [query.sortBy]: query.sortOrder === 'asc' ? 1 : -1 };
    }

    const result = await this.medicineRepo.paginate({
      filter,
      populate: [
        { path: 'categoryId', select: 'name nameAr slug' },
        { path: 'brandId', select: 'name nameAr slug' },
      ],
      page: query.page,
      limit: query.limit ?? 50,
      sort: sortObj,
    });

    if (result.items.length === 0) {
      return result;
    }

    const medicineIds = result.items.map((m) => m._id);
    const inventoryEntries = await this.inventoryRepo.find({
      filter: {
        medicineId: { $in: medicineIds },
        isAvailable: true,
        quantity: { $gt: 0 },
      },
      populate: {
        path: 'pharmacyId',
        select:
          'name nameAr slug city governorate deliveryFee deliveryTimeMinutes rating isOpen isApproved isActive',
        match: { isApproved: true, isActive: true, isDeleted: { $ne: true } },
      },
    });

    const offersByMedId = new Map<string, Record<string, unknown>[]>();
    for (const inv of inventoryEntries) {
      if (!inv.pharmacyId) continue;
      const key = inv.medicineId.toString();
      const arr = offersByMedId.get(key) ?? [];
      arr.push({
        inventoryId: inv._id,
        pharmacy: inv.pharmacyId,
        sellingPrice: inv.sellingPrice,
        originalPrice: inv.originalPrice,
        availableQuantity: Math.max(0, inv.quantity - inv.reservedQuantity),
      });
      offersByMedId.set(key, arr);
    }

    const items = result.items.map((med) => {
      const plain = med.toObject() as unknown as Record<string, unknown>;
      return {
        ...plain,
        pharmacyOffers: offersByMedId.get(med._id.toString()) ?? [],
      };
    });

    return { items, meta: result.meta };
  }

  async findDetails(slugOrId: string) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (Types.ObjectId.isValid(slugOrId)) {
      filter._id = new Types.ObjectId(slugOrId);
    } else {
      filter.slug = slugOrId.toLowerCase();
    }

    const medicine = await this.medicineRepo.findOne({
      filter,
      populate: [
        { path: 'categoryId', select: 'name nameAr slug' },
        { path: 'subcategoryId', select: 'name nameAr slug' },
        { path: 'brandId', select: 'name nameAr slug' },
      ],
    });

    if (!medicine) throw new NotFoundException('Medicine not found');

    const inventoryEntries = await this.inventoryRepo.find({
      filter: {
        medicineId: medicine._id,
        isAvailable: true,
        quantity: { $gt: 0 },
      },
      populate: {
        path: 'pharmacyId',
        select:
          'name nameAr slug city governorate deliveryFee deliveryTimeMinutes rating isOpen isApproved isActive',
        match: { isApproved: true, isActive: true, isDeleted: { $ne: true } },
      },
    });

    const pharmacyOffers = inventoryEntries
      .filter((inv) => Boolean(inv.pharmacyId))
      .map((inv) => ({
        inventoryId: inv._id,
        pharmacy: inv.pharmacyId,
        sellingPrice: inv.sellingPrice,
        originalPrice: inv.originalPrice,
        availableQuantity: Math.max(0, inv.quantity - inv.reservedQuantity),
      }));

    const plain = medicine.toObject() as unknown as Record<string, unknown>;
    return {
      ...plain,
      pharmacyOffers,
    };
  }

  async update(id: string, dto: UpdateMedicineDto) {
    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.nameAr !== undefined) update.nameAr = dto.nameAr.trim();
    if (dto.genericName !== undefined) update.genericName = dto.genericName.trim();
    if (dto.activeIngredients !== undefined) {
      update.activeIngredients = dto.activeIngredients.map((i) => i.trim());
    }
    if (dto.categoryId !== undefined) {
      update.categoryId = new Types.ObjectId(dto.categoryId);
    }
    if (dto.subcategoryId !== undefined) {
      update.subcategoryId = new Types.ObjectId(dto.subcategoryId);
    }
    if (dto.brandId !== undefined) {
      update.brandId = new Types.ObjectId(dto.brandId);
    }
    if (dto.dosageForm !== undefined) update.dosageForm = dto.dosageForm;
    if (dto.strength !== undefined) update.strength = dto.strength;
    if (dto.packSize !== undefined) update.packSize = dto.packSize;
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.descriptionAr !== undefined) update.descriptionAr = dto.descriptionAr;
    if (dto.requiresPrescription !== undefined) {
      update.requiresPrescription = dto.requiresPrescription;
    }
    if (dto.imageUrl !== undefined) update.imageUrl = dto.imageUrl;
    if (dto.galleryUrls !== undefined) update.galleryUrls = dto.galleryUrls;
    if (dto.basePrice !== undefined) update.basePrice = dto.basePrice;
    if (dto.isActive !== undefined) update.isActive = dto.isActive;

    const updated = await this.medicineRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update,
    });
    if (!updated) throw new NotFoundException('Medicine not found');
    return updated;
  }

  async softDelete(id: string) {
    const updated = await this.medicineRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id), isDeleted: { $ne: true } },
      update: { isDeleted: true, isActive: false, deletedAt: new Date() },
    });
    if (!updated) throw new NotFoundException('Medicine not found');
    return { deleted: true, id };
  }
}
