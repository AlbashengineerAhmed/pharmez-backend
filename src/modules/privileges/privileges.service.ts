import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrivilegeRepositoryService } from '../../DB/repository/Privilege.repository.service';
import { CreatePrivilegeDto, UpdatePrivilegeDto } from './dto/privilege.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

@Injectable()
export class PrivilegesService {
  constructor(private readonly privilegeRepo: PrivilegeRepositoryService) {}

  async create(dto: CreatePrivilegeDto) {
    const key = dto.key.trim().toLowerCase();
    const exists = await this.privilegeRepo.findOne({
      filter: { key, isDeleted: { $ne: true } },
    });
    if (exists) {
      throw new ConflictException(`Privilege '${key}' already exists`);
    }
    return this.privilegeRepo.create({
      key,
      name: dto.name.trim(),
      module: dto.module.trim().toLowerCase(),
      description: dto.description ?? '',
    });
  }

  async list(query: PaginationQueryDto & { module?: string }) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.module) filter.module = query.module.toLowerCase();
    if (query.search) {
      filter.$or = [
        { key: { $regex: query.search, $options: 'i' } },
        { name: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.privilegeRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit ?? 50,
      sort: { module: 1, key: 1 },
    });
  }

  async update(id: string, dto: UpdatePrivilegeDto) {
    const updated = await this.privilegeRepo.findOneAndUpdate({
      filter: { _id: id, isDeleted: { $ne: true } },
      update: {
        ...(dto.key ? { key: dto.key.trim().toLowerCase() } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.module ? { module: dto.module.trim().toLowerCase() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
      },
    });
    if (!updated) throw new NotFoundException('Privilege not found');
    return updated;
  }

  async remove(id: string) {
    const updated = await this.privilegeRepo.findOneAndUpdate({
      filter: { _id: id, isDeleted: { $ne: true } },
      update: { isDeleted: true, deletedAt: new Date() },
    });
    if (!updated) throw new NotFoundException('Privilege not found');
    return { deleted: true, id };
  }
}
