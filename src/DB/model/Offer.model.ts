import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type OfferDocument = HydratedDocument<Offer>;

@Schema({ timestamps: true, collection: 'offers' })
export class Offer {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, trim: true, default: '' })
  titleAr: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null })
  pharmacyId?: Types.ObjectId | null;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Medicine' }], default: [] })
  medicineIds: Types.ObjectId[];

  @Prop({ type: Number, required: true, min: 1, max: 90 })
  discountPercentage: number;

  @Prop({ type: String })
  bannerImageUrl?: string;

  @Prop({ type: Date, required: true })
  startsAt: Date;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const OfferSchema = SchemaFactory.createForClass(Offer);
OfferSchema.index({ pharmacyId: 1, isActive: 1, expiresAt: 1 });
