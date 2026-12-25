import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum InventoryMovementType {
  RESTOCK = 'restock',
  SALE = 'sale',
  RESERVE = 'reserve',
  RELEASE = 'release',
  ADJUSTMENT = 'adjustment',
  EXPIRED_WRITEOFF = 'expired_writeoff',
  RETURN = 'return',
}

export type InventoryMovementDocument = HydratedDocument<InventoryMovement>;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'inventoryMovements' })
export class InventoryMovement {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Inventory', required: true })
  inventoryId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Medicine', required: true })
  medicineId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(InventoryMovementType), required: true })
  type: InventoryMovementType;

  @Prop({ type: Number, required: true })
  quantityDelta: number;

  @Prop({ type: Number, default: 0 })
  reservedDelta: number;

  @Prop({ type: Number, required: true })
  previousQuantity: number;

  @Prop({ type: Number, required: true })
  newQuantity: number;

  @Prop({ type: String })
  batchNumber?: string;

  @Prop({ type: Date })
  expiryDate?: Date;

  @Prop({ type: String })
  referenceId?: string;

  @Prop({ type: String, default: '' })
  reason: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  performedBy?: Types.ObjectId;

  createdAt: Date;
}

export const InventoryMovementSchema =
  SchemaFactory.createForClass(InventoryMovement);
InventoryMovementSchema.index({ pharmacyId: 1, createdAt: -1 });
InventoryMovementSchema.index({ inventoryId: 1, createdAt: -1 });
