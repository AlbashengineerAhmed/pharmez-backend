import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum ReviewModerationStatus {
  APPROVED = 'approved',
  PENDING = 'pending',
  HIDDEN = 'hidden',
}

export type ReviewDocument = HydratedDocument<Review>;

@Schema({ timestamps: true, collection: 'reviews' })
export class Review {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Order', required: true, unique: true })
  orderId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Medicine' })
  medicineId?: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1, max: 5 })
  rating: number;

  @Prop({ type: String, default: '', trim: true })
  comment: string;

  @Prop({ type: String, trim: true })
  pharmacyReply?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  repliedBy?: Types.ObjectId;

  @Prop({ type: Date })
  repliedAt?: Date;

  @Prop({
    type: String,
    enum: Object.values(ReviewModerationStatus),
    default: ReviewModerationStatus.APPROVED,
  })
  moderationStatus: ReviewModerationStatus;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const ReviewSchema = SchemaFactory.createForClass(Review);
ReviewSchema.index({ pharmacyId: 1, moderationStatus: 1, createdAt: -1 });
ReviewSchema.index({ medicineId: 1, moderationStatus: 1 });
