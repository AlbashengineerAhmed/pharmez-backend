import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { Inventory, InventoryDocument } from '../model/Inventory.model';
import { DataBaseRepository } from './Database.repository';

@Injectable()
export class InventoryRepositoryService extends DataBaseRepository<InventoryDocument> {
  constructor(@InjectModel(Inventory.name) model: Model<InventoryDocument>) {
    super(model);
  }

  /**
   * Atomically reserve stock only when (quantity - reservedQuantity) >= qty.
   * Prevents race-condition overselling when concurrent requests arrive simultaneously.
   */
  async reserveStockAtomic(params: {
    pharmacyId: string;
    medicineId: string;
    quantity: number;
    session?: ClientSession;
  }): Promise<InventoryDocument | null> {
    const qty = Math.floor(params.quantity);
    if (qty <= 0) return null;

    return this.model
      .findOneAndUpdate(
        {
          pharmacyId: new Types.ObjectId(params.pharmacyId),
          medicineId: new Types.ObjectId(params.medicineId),
          isAvailable: true,
          $expr: {
            $gte: [{ $subtract: ['$quantity', '$reservedQuantity'] }, qty],
          },
        },
        { $inc: { reservedQuantity: qty } },
        { returnDocument: 'after', session: params.session },
      )
      .exec();
  }

  /**
   * Release previously reserved units (e.g. cancelled order or expired reservation).
   */
  async releaseReservedAtomic(params: {
    pharmacyId: string;
    medicineId: string;
    quantity: number;
    session?: ClientSession;
  }): Promise<InventoryDocument | null> {
    const qty = Math.floor(params.quantity);
    if (qty <= 0) return null;

    return this.model
      .findOneAndUpdate(
        {
          pharmacyId: new Types.ObjectId(params.pharmacyId),
          medicineId: new Types.ObjectId(params.medicineId),
          reservedQuantity: { $gte: qty },
        },
        { $inc: { reservedQuantity: -qty } },
        { returnDocument: 'after', session: params.session },
      )
      .exec();
  }

  /**
   * Commit reserved stock upon final order confirmation/fulfillment:
   * atomically decrements both quantity and reservedQuantity without ever going negative.
   */
  async commitReservedAtomic(params: {
    pharmacyId: string;
    medicineId: string;
    quantity: number;
    session?: ClientSession;
  }): Promise<InventoryDocument | null> {
    const qty = Math.floor(params.quantity);
    if (qty <= 0) return null;

    return this.model
      .findOneAndUpdate(
        {
          pharmacyId: new Types.ObjectId(params.pharmacyId),
          medicineId: new Types.ObjectId(params.medicineId),
          quantity: { $gte: qty },
          reservedQuantity: { $gte: qty },
        },
        { $inc: { quantity: -qty, reservedQuantity: -qty } },
        { returnDocument: 'after', session: params.session },
      )
      .exec();
  }

  async adjustStockAtomic(params: {
    pharmacyId: string;
    medicineId: string;
    delta: number;
    session?: ClientSession;
  }): Promise<InventoryDocument | null> {
    const delta = Math.floor(params.delta);
    const filter: Record<string, unknown> = {
      pharmacyId: new Types.ObjectId(params.pharmacyId),
      medicineId: new Types.ObjectId(params.medicineId),
    };
    if (delta < 0) {
      filter.$expr = {
        $gte: [
          { $subtract: ['$quantity', '$reservedQuantity'] },
          Math.abs(delta),
        ],
      };
    }

    return this.model
      .findOneAndUpdate(
        filter,
        { $inc: { quantity: delta } },
        { returnDocument: 'after', session: params.session },
      )
      .exec();
  }
}
