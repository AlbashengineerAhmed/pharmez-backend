import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PharmacyDocument = HydratedDocument<Pharmacy>;

@Schema({ timestamps: true, collection: 'pharmacies' })
export class Pharmacy {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, trim: true, default: '' })
  nameAr: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  ownerId: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, trim: true })
  licenseNumber: string;

  @Prop({ type: String })
  licenseDocumentKey?: string;

  @Prop({ type: String })
  logoUrl?: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: String, default: '' })
  descriptionAr: string;

  @Prop({ type: String, required: true, trim: true })
  phone: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email?: string;

  @Prop({ type: String, required: true, trim: true })
  address: string;

  @Prop({ type: String, required: true, trim: true })
  city: string;

  @Prop({ type: String, required: true, trim: true })
  governorate: string;

  @Prop(
    raw({
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [31.258, 29.96] },
    }),
  )
  location: { type: 'Point'; coordinates: [number, number] };

  @Prop({
    type: [
      {
        day: { type: String, required: true },
        openTime: { type: String, required: true },
        closeTime: { type: String, required: true },
        isClosed: { type: Boolean, default: false },
      },
    ],
    default: [],
  })
  workingHours: {
    day: string;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }[];

  @Prop({ type: Boolean, default: true })
  isApproved: boolean;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: true })
  isOpen: boolean;

  @Prop({ type: Boolean, default: true })
  codEnabled: boolean;

  @Prop({ type: Number, default: 25, min: 0 })
  deliveryFee: number;

  @Prop({ type: Number, default: 35, min: 5 })
  deliveryTimeMinutes: number;

  @Prop({ type: Number, default: 0, min: 0, max: 5 })
  rating: number;

  @Prop({ type: Number, default: 0, min: 0 })
  reviewsCount: number;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date })
  deletedAt?: Date;
}

export const PharmacySchema = SchemaFactory.createForClass(Pharmacy);
PharmacySchema.index({ location: '2dsphere' });
PharmacySchema.index({ isApproved: 1, isActive: 1, isDeleted: 1 });
PharmacySchema.index({ governorate: 1, city: 1 });
