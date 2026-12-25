import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CartDocument = HydratedDocument<Cart>;

@Schema({ timestamps: true, collection: 'carts' })
export class Cart {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null })
  pharmacyId: Types.ObjectId | null;

  @Prop(
    raw([
      {
        medicineId: { type: Types.ObjectId, ref: 'Medicine', required: true },
        quantity: { type: Number, required: true, min: 1 },
      },
    ]),
  )
  items: {
    medicineId: Types.ObjectId;
    quantity: number;
  }[];

  @Prop({ type: String, uppercase: true, trim: true })
  couponCode?: string;
}

export const CartSchema = SchemaFactory.createForClass(Cart);
CartSchema.index({ pharmacyId: 1 });
