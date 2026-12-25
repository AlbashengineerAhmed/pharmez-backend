import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession, Types } from 'mongoose';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { InventoryMovementRepositoryService } from '../../DB/repository/InventoryMovement.repository.service';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { InventoryMovementType } from '../../DB/model/InventoryMovement.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AdjustStockDto,
  UpdateInventoryDto,
  UpsertInventoryItemDto,
} from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly movementRepo: InventoryMovementRepositoryService,
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
  ) {}

  async addMedicineToInventory(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    dto: UpsertInventoryItemDto,
  ) {
    this.assertTenantAccess(actor, pharmacyId);

    const [pharmacy, medicine] = await Promise.all([
      this.pharmacyRepo.findOne({
        filter: { _id: new Types.ObjectId(pharmacyId), isDeleted: { $ne: true } },
      }),
      this.medicineRepo.findOne({
        filter: { _id: new Types.ObjectId(dto.medicineId), isDeleted: { $ne: true } },
      }),
    ]);

    if (!pharmacy) throw new NotFoundException('Pharmacy not found');
    if (!medicine) throw new NotFoundException('Medicine not found');

    const existing = await this.inventoryRepo.findOne({
      filter: {
        pharmacyId: new Types.ObjectId(pharmacyId),
        medicineId: new Types.ObjectId(dto.medicineId),
      },
    });
    if (existing) {
      throw new ConflictException(
        'Medicine is already in this pharmacy inventory; use stock adjustment or price update.',
      );
    }

    const expiryDate = dto.expiryDate ? new Date(dto.expiryDate) : undefined;
    const batches =
      dto.batchNumber && expiryDate && dto.quantity > 0
        ? [
            {
              batchNumber: dto.batchNumber.trim(),
              quantity: dto.quantity,
              expiryDate,
              receivedAt: new Date(),
            },
          ]
        : [];

    const created = await this.inventoryRepo.create({
      pharmacyId: new Types.ObjectId(pharmacyId),
      medicineId: new Types.ObjectId(dto.medicineId),
      sellingPrice: dto.sellingPrice,
      originalPrice: dto.originalPrice,
      quantity: dto.quantity,
      reservedQuantity: 0,
      lowStockThreshold: dto.lowStockThreshold ?? 10,
      batches,
      nearestExpiryDate: expiryDate,
      isAvailable: true,
    });

    if (dto.quantity > 0) {
      await this.movementRepo.create({
        inventoryId: created._id,
        pharmacyId: created.pharmacyId,
        medicineId: created.medicineId,
        type: InventoryMovementType.RESTOCK,
        quantityDelta: dto.quantity,
        reservedDelta: 0,
        previousQuantity: 0,
        newQuantity: dto.quantity,
        batchNumber: dto.batchNumber,
        expiryDate,
        reason: 'Initial inventory onboarding',
        performedBy: new Types.ObjectId(actor._id),
      });
    }

    return created;
  }

  async listPharmacyInventory(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    query: PaginationQueryDto,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    return this.inventoryRepo.paginate({
      filter: { pharmacyId: new Types.ObjectId(pharmacyId) },
      populate: {
        path: 'medicineId',
        select: 'name nameAr slug genericName dosageForm packSize requiresPrescription basePrice',
      },
      page: query.page,
      limit: query.limit,
    });
  }

  async listLowStock(actor: IAuthenticatedUser, pharmacyId: string) {
    this.assertTenantAccess(actor, pharmacyId);
    const items = await this.inventoryRepo.find({
      filter: {
        pharmacyId: new Types.ObjectId(pharmacyId),
        $expr: {
          $lte: [
            { $subtract: ['$quantity', '$reservedQuantity'] },
            '$lowStockThreshold',
          ],
        },
      },
      populate: { path: 'medicineId', select: 'name nameAr slug packSize' },
      sort: { quantity: 1 },
    });
    return items;
  }

  async listExpiringSoon(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    days = 60,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    const cutoff = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return this.inventoryRepo.find({
      filter: {
        pharmacyId: new Types.ObjectId(pharmacyId),
        nearestExpiryDate: { $lte: cutoff },
      },
      populate: { path: 'medicineId', select: 'name nameAr slug packSize' },
      sort: { nearestExpiryDate: 1 },
    });
  }

  async updateInventoryItem(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    inventoryId: string,
    dto: UpdateInventoryDto,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    const update: Record<string, unknown> = {};
    if (dto.sellingPrice !== undefined) update.sellingPrice = dto.sellingPrice;
    if (dto.originalPrice !== undefined) update.originalPrice = dto.originalPrice;
    if (dto.lowStockThreshold !== undefined) {
      update.lowStockThreshold = dto.lowStockThreshold;
    }
    if (dto.isAvailable !== undefined) update.isAvailable = dto.isAvailable;

    const updated = await this.inventoryRepo.findOneAndUpdate({
      filter: {
        _id: new Types.ObjectId(inventoryId),
        pharmacyId: new Types.ObjectId(pharmacyId),
      },
      update,
    });
    if (!updated) throw new NotFoundException('Inventory item not found');
    return updated;
  }

  async adjustStock(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    inventoryId: string,
    dto: AdjustStockDto,
  ) {
    this.assertTenantAccess(actor, pharmacyId);
    if (dto.delta === 0) {
      throw new BadRequestException('Stock adjustment delta cannot be zero');
    }

    const current = await this.inventoryRepo.findOne({
      filter: {
        _id: new Types.ObjectId(inventoryId),
        pharmacyId: new Types.ObjectId(pharmacyId),
      },
    });
    if (!current) throw new NotFoundException('Inventory item not found');

    const prevQty = current.quantity;
    const updated = await this.inventoryRepo.adjustStockAtomic({
      pharmacyId,
      medicineId: current.medicineId.toString(),
      delta: dto.delta,
    });

    if (!updated) {
      throw new BadRequestException(
        'Cannot reduce stock below currently reserved quantity (negative inventory prevented)',
      );
    }

    const expiryDate = dto.expiryDate ? new Date(dto.expiryDate) : undefined;
    if (dto.delta > 0 && dto.batchNumber && expiryDate) {
      const nextNearest =
        !updated.nearestExpiryDate || expiryDate < updated.nearestExpiryDate
          ? expiryDate
          : updated.nearestExpiryDate;

      await this.inventoryRepo.updateOne({
        filter: { _id: updated._id },
        update: {
          $push: {
            batches: {
              batchNumber: dto.batchNumber.trim(),
              quantity: dto.delta,
              expiryDate,
              receivedAt: new Date(),
            },
          },
          nearestExpiryDate: nextNearest,
        },
      });
    }

    await this.movementRepo.create({
      inventoryId: updated._id,
      pharmacyId: updated.pharmacyId,
      medicineId: updated.medicineId,
      type:
        dto.delta > 0
          ? InventoryMovementType.RESTOCK
          : InventoryMovementType.ADJUSTMENT,
      quantityDelta: dto.delta,
      reservedDelta: 0,
      previousQuantity: prevQty,
      newQuantity: updated.quantity,
      batchNumber: dto.batchNumber,
      expiryDate,
      reason: dto.reason,
      performedBy: new Types.ObjectId(actor._id),
    });

    return this.inventoryRepo.findById({ id: updated._id.toString() });
  }

  async reserveStockForOrder(params: {
    pharmacyId: string;
    orderId: string;
    items: { medicineId: string; quantity: number }[];
    actorId: string;
    session?: ClientSession;
  }): Promise<void> {
    const reservedSoFar: { medicineId: string; quantity: number }[] = [];

    for (const item of params.items) {
      const inv = await this.inventoryRepo.reserveStockAtomic({
        pharmacyId: params.pharmacyId,
        medicineId: item.medicineId,
        quantity: item.quantity,
        session: params.session,
      });

      if (!inv) {
        // Compensate previously reserved items when transactions aren't supported
        if (!params.session) {
          for (const prev of reservedSoFar) {
            await this.inventoryRepo.releaseReservedAtomic({
              pharmacyId: params.pharmacyId,
              medicineId: prev.medicineId,
              quantity: prev.quantity,
            });
          }
        }
        throw new ConflictException(
          `Insufficient available stock for medicine ${item.medicineId}`,
        );
      }

      reservedSoFar.push(item);

      await this.movementRepo.create(
        {
          inventoryId: inv._id,
          pharmacyId: inv.pharmacyId,
          medicineId: inv.medicineId,
          type: InventoryMovementType.RESERVE,
          quantityDelta: 0,
          reservedDelta: item.quantity,
          previousQuantity: inv.quantity,
          newQuantity: inv.quantity,
          referenceId: params.orderId,
          reason: `Reserved for order ${params.orderId}`,
          performedBy: new Types.ObjectId(params.actorId),
        },
        params.session,
      );
    }
  }

  async commitOrderStock(params: {
    pharmacyId: string;
    orderId: string;
    items: { medicineId: string; quantity: number }[];
    actorId?: string;
    session?: ClientSession;
  }): Promise<void> {
    for (const item of params.items) {
      const inv = await this.inventoryRepo.commitReservedAtomic({
        pharmacyId: params.pharmacyId,
        medicineId: item.medicineId,
        quantity: item.quantity,
        session: params.session,
      });
      if (inv) {
        await this.movementRepo.create(
          {
            inventoryId: inv._id,
            pharmacyId: inv.pharmacyId,
            medicineId: inv.medicineId,
            type: InventoryMovementType.SALE,
            quantityDelta: -item.quantity,
            reservedDelta: -item.quantity,
            previousQuantity: inv.quantity + item.quantity,
            newQuantity: inv.quantity,
            referenceId: params.orderId,
            reason: `Committed stock for confirmed order ${params.orderId}`,
            performedBy:
              params.actorId && Types.ObjectId.isValid(params.actorId)
                ? new Types.ObjectId(params.actorId)
                : undefined,
          },
          params.session,
        );
      }
    }
  }

  async releaseOrderReservation(params: {
    pharmacyId: string;
    orderId: string;
    items: { medicineId: string; quantity: number }[];
    actorId?: string;
    session?: ClientSession;
  }): Promise<void> {
    for (const item of params.items) {
      const inv = await this.inventoryRepo.releaseReservedAtomic({
        pharmacyId: params.pharmacyId,
        medicineId: item.medicineId,
        quantity: item.quantity,
        session: params.session,
      });
      if (inv) {
        await this.movementRepo.create(
          {
            inventoryId: inv._id,
            pharmacyId: inv.pharmacyId,
            medicineId: inv.medicineId,
            type: InventoryMovementType.RELEASE,
            quantityDelta: 0,
            reservedDelta: -item.quantity,
            previousQuantity: inv.quantity,
            newQuantity: inv.quantity,
            referenceId: params.orderId,
            reason: `Released reserved stock for order ${params.orderId}`,
            performedBy:
              params.actorId && Types.ObjectId.isValid(params.actorId)
                ? new Types.ObjectId(params.actorId)
                : undefined,
          },
          params.session,
        );
      }
    }
  }

  private assertTenantAccess(actor: IAuthenticatedUser, pharmacyId: string) {
    if (actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN) {
      return;
    }
    if (!actor.pharmacyId || actor.pharmacyId !== pharmacyId) {
      throw new ForbiddenException(
        'Tenant isolation violation: cannot access another pharmacy inventory',
      );
    }
  }
}
