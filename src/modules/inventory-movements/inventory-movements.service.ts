import { ForbiddenException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { InventoryMovementRepositoryService } from '../../DB/repository/InventoryMovement.repository.service';
import { InventoryMovementType } from '../../DB/model/InventoryMovement.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';

@Injectable()
export class InventoryMovementsService {
  constructor(
    private readonly movementRepo: InventoryMovementRepositoryService,
  ) {}

  async list(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    query: PaginationQueryDto & {
      medicineId?: string;
      type?: InventoryMovementType;
    },
  ) {
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      actor.pharmacyId !== pharmacyId
    ) {
      throw new ForbiddenException(
        'Tenant isolation violation: cannot inspect another pharmacy movements',
      );
    }

    const filter: Record<string, unknown> = {
      pharmacyId: new Types.ObjectId(pharmacyId),
    };
    if (query.medicineId && Types.ObjectId.isValid(query.medicineId)) {
      filter.medicineId = new Types.ObjectId(query.medicineId);
    }
    if (query.type) {
      filter.type = query.type;
    }

    return this.movementRepo.paginate({
      filter,
      populate: [
        { path: 'medicineId', select: 'name nameAr slug' },
        { path: 'performedBy', select: 'name email role' },
      ],
      page: query.page,
      limit: query.limit,
      sort: { createdAt: -1 },
    });
  }
}
