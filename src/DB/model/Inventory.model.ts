import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type InventoryDocument = HydratedDocument<Inventory>;

@Schema({ timestamps: true, collection: 'inventory' })
export class Inventory {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Medicine', required: true })
  medicineId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0 })
  sellingPrice: number;

  @Prop({ type: Number, min: 0 })
  originalPrice?: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  quantity: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  reservedQuantity: number;

  @Prop({ type: Number, min: 0, default: 10 })
  lowStockThreshold: number;

  @Prop(
    raw([
      {
        batchNumber: { type: String, required: true },
        quantity: { type: Number, required: true, min: 0 },
        expiryDate: { type: Date, required: true },
        receivedAt: { type: Date, default: Date.now },
      },
    ]),
  )
  batches: {
    batchNumber: string;
    quantity: number;
    expiryDate: Date;
    receivedAt: Date;
  }[];

  @Prop({ type: Date })
  nearestExpiryDate?: Date;

  @Prop({ type: Boolean, default: true })
  isAvailable: boolean;

  @Prop({ type: Date })
  lastLowStockAlertAt?: Date;

  @Prop({ type: Date })
  lastExpiryAlertAt?: Date;
}

export const InventorySchema = SchemaFactory.createForClass(Inventory);
InventorySchema.index({ pharmacyId: 1, medicineId: 1 }, { unique: true });
InventorySchema.index({ pharmacyId: 1, quantity: 1 });
InventorySchema.index({ nearestExpiryDate: 1 });
