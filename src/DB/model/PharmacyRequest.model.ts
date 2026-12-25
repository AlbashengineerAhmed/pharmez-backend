import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum PharmacyRequestStatus {
  PENDING = 'pending',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export type PharmacyRequestDocument = HydratedDocument<PharmacyRequest>;

@Schema({ timestamps: true, collection: 'pharmacyrequests' })
export class PharmacyRequest {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  applicantId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  pharmacyName: string;

  @Prop({ type: String, trim: true, default: '' })
  pharmacyNameAr: string;

  @Prop({ type: String, required: true, trim: true })
  licenseNumber: string;

  @Prop({ type: String, required: true })
  licenseDocumentKey: string;

  @Prop({ type: String, required: true, trim: true })
  phone: string;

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
    type: String,
    enum: Object.values(PharmacyRequestStatus),
    default: PharmacyRequestStatus.PENDING,
  })
  status: PharmacyRequestStatus;

  @Prop({ type: String })
  reviewNotes?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  reviewedBy?: Types.ObjectId;

  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy' })
  approvedPharmacyId?: Types.ObjectId;
}

export const PharmacyRequestSchema =
  SchemaFactory.createForClass(PharmacyRequest);
PharmacyRequestSchema.index({ status: 1, createdAt: -1 });
PharmacyRequestSchema.index({ applicantId: 1 });
