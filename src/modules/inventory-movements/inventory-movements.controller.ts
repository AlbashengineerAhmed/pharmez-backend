import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { InventoryMovementType } from '../../DB/model/InventoryMovement.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { InventoryMovementsService } from './inventory-movements.service';

@ApiTags('Inventory Movements')
@Controller('pharmacies/:pharmacyId/inventory/movements')
export class InventoryMovementsController {
  constructor(private readonly movementsService: InventoryMovementsService) {}

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'List immutable stock movement history for pharmacy' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Query()
    query: PaginationQueryDto & {
      medicineId?: string;
      type?: InventoryMovementType;
    },
  ) {
    return this.movementsService.list(actor, pharmacyId, query);
  }
}
