import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AdjustStockDto,
  UpdateInventoryDto,
  UpsertInventoryItemDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory')
@Controller('pharmacies/:pharmacyId/inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'List pharmacy-specific medicine inventory' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.inventoryService.listPharmacyInventory(actor, pharmacyId, query);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'List low-stock inventory items' })
  @Get('low-stock')
  lowStock(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
  ) {
    return this.inventoryService.listLowStock(actor, pharmacyId);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'List inventory items with batches expiring soon' })
  @Get('expiring')
  expiring(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Query('days') days?: number,
  ) {
    return this.inventoryService.listExpiringSoon(
      actor,
      pharmacyId,
      days ? Number(days) : 60,
    );
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Onboard a catalog medicine into pharmacy inventory' })
  @Post()
  addMedicine(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Body() dto: UpsertInventoryItemDto,
  ) {
    return this.inventoryService.addMedicineToInventory(actor, pharmacyId, dto);
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Update selling price, threshold, or availability' })
  @Patch(':inventoryId')
  update(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Param('inventoryId') inventoryId: string,
    @Body() dto: UpdateInventoryDto,
  ) {
    return this.inventoryService.updateInventoryItem(
      actor,
      pharmacyId,
      inventoryId,
      dto,
    );
  }

  @Auth({
    roles: [RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN],
    tenantScoped: true,
  })
  @ApiOperation({ summary: 'Atomically increase or decrease stock and record movement' })
  @Post(':inventoryId/adjust')
  adjust(
    @User() actor: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
    @Param('inventoryId') inventoryId: string,
    @Body() dto: AdjustStockDto,
  ) {
    return this.inventoryService.adjustStock(
      actor,
      pharmacyId,
      inventoryId,
      dto,
    );
  }
}
