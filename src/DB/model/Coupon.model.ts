import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum CouponDiscountType {
  PERCENTAGE = 'percentage',
  FIXED = 'fixed',
  FREE_DELIVERY = 'free_delivery',
}

export type CouponDocument = HydratedDocument<Coupon>;

@Schema({ timestamps: true, collection: 'coupons' })
export class Coupon {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, uppercase: true, trim: true })
  code: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: String, default: '' })
  descriptionAr: string;

  @Prop({
    type: String,
    enum: Object.values(CouponDiscountType),
    required: true,
  })
  discountType: CouponDiscountType;

  @Prop({ type: Number, required: true, min: 0 })
  discountValue: number;

  @Prop({ type: Number, min: 0 })
  maxDiscountAmount?: number;

  @Prop({ type: Number, min: 0, default: 0 })
  minOrderAmount: number;

  @Prop({ type: Number, min: 1, default: 1000 })
  usageLimit: number;

  @Prop({ type: Number, min: 0, default: 0 })
  usedCount: number;

  @Prop({ type: Number, min: 1, default: 1 })
  perCustomerLimit: number;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null })
  pharmacyId?: Types.ObjectId | null;

  @Prop({ type: Date, required: true })
  startsAt: Date;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const CouponSchema = SchemaFactory.createForClass(Coupon);
CouponSchema.index({ isActive: 1, expiresAt: 1 });
