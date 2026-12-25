import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { RoleRepositoryService } from '../../DB/repository/Role.repository.service';
import { PrivilegeRepositoryService } from '../../DB/repository/Privilege.repository.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  AssignRolePrivilegesDto,
  CreateRoleDto,
  UpdateRoleDto,
} from './dto/role.dto';

@Injectable()
export class RolesService {
  constructor(
    private readonly roleRepo: RoleRepositoryService,
    private readonly privilegeRepo: PrivilegeRepositoryService,
  ) {}

  async create(dto: CreateRoleDto) {
    const slug = dto.slug.trim().toLowerCase();
    const exists = await this.roleRepo.findOne({
      filter: { slug, isDeleted: { $ne: true } },
    });
    if (exists) {
      throw new ConflictException(`Role '${slug}' already exists`);
    }

    const privObjectIds = await this.validatePrivilegeIds(dto.privilegeIds ?? []);
    return this.roleRepo.create({
      name: dto.name.trim(),
      slug,
      description: dto.description ?? '',
      privilegeIds: privObjectIds,
      isSystem: false,
    });
  }

  async list(query: PaginationQueryDto) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { slug: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.roleRepo.paginate({
      filter,
      populate: { path: 'privilegeIds', select: 'key name module' },
      page: query.page,
      limit: query.limit ?? 30,
      sort: { createdAt: -1 },
    });
  }

  async findById(id: string) {
    const role = await this.roleRepo.findById({
      id,
      populate: { path: 'privilegeIds', select: 'key name module' },
    });
    if (!role || role.isDeleted) {
      throw new NotFoundException('Role not found');
    }
    return role;
  }

  async update(id: string, dto: UpdateRoleDto) {
    const existing = await this.findById(id);
    if (existing.isSystem && dto.slug && dto.slug !== existing.slug) {
      throw new BadRequestException('Cannot rename system role slug');
    }
    const update: Record<string, unknown> = {};
    if (dto.name) update.name = dto.name.trim();
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.privilegeIds) {
      update.privilegeIds = await this.validatePrivilegeIds(dto.privilegeIds);
    }

    return this.roleRepo.findOneAndUpdate({
      filter: { _id: id },
      update,
    });
  }

  async assignPrivileges(id: string, dto: AssignRolePrivilegesDto) {
    await this.findById(id);
    const privilegeIds = await this.validatePrivilegeIds(dto.privilegeIds);
    return this.roleRepo.findOneAndUpdate({
      filter: { _id: id },
      update: { privilegeIds },
    });
  }

  async remove(id: string) {
    const existing = await this.findById(id);
    if (existing.isSystem) {
      throw new BadRequestException('System roles cannot be deleted');
    }
    await this.roleRepo.updateOne({
      filter: { _id: id },
      update: { isDeleted: true, deletedAt: new Date() },
    });
    return { deleted: true, id };
  }

  private async validatePrivilegeIds(ids: string[]): Promise<Types.ObjectId[]> {
    if (!ids.length) return [];
    const objIds = ids.map((id) => new Types.ObjectId(id));
    const found = await this.privilegeRepo.find({
      filter: { _id: { $in: objIds }, isDeleted: { $ne: true } },
    });
    if (found.length !== new Set(ids).size) {
      throw new BadRequestException('One or more privilege IDs are invalid');
    }
    return found.map((p) => p._id);
  }
}
