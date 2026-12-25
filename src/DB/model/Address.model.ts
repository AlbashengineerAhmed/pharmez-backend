import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AddressDocument = HydratedDocument<Address>;

@Schema({ timestamps: true, collection: 'addresses' })
export class Address {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  label: string;

  @Prop({ type: String, required: true, trim: true })
  governorate: string;

  @Prop({ type: String, required: true, trim: true })
  city: string;

  @Prop({ type: String, required: true, trim: true })
  street: string;

  @Prop({ type: String, required: true, trim: true })
  building: string;

  @Prop({ type: String, trim: true })
  floor?: string;

  @Prop({ type: String, trim: true })
  apartment?: string;

  @Prop({ type: String, required: true, trim: true })
  phone: string;

  @Prop({ type: String, trim: true })
  notes?: string;

  @Prop(
    raw({
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [31.2357, 30.0444] },
    }),
  )
  location?: { type: 'Point'; coordinates: [number, number] };

  @Prop({ type: Boolean, default: false })
  isDefault: boolean;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const AddressSchema = SchemaFactory.createForClass(Address);
AddressSchema.index({ userId: 1, isDefault: -1 });
