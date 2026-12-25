import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum PrescriptionStatus {
  UPLOADED = 'uploaded',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export type PrescriptionDocument = HydratedDocument<Prescription>;

@Schema({ timestamps: true, collection: 'prescriptions' })
export class Prescription {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: String, required: true })
  fileKey: string;

  @Prop({ type: String, required: true })
  fileMimeType: string;

  @Prop({ type: Number, required: true })
  fileSize: number;

  @Prop({ type: String, default: '' })
  patientNotes: string;

  @Prop({
    type: String,
    enum: Object.values(PrescriptionStatus),
    default: PrescriptionStatus.UPLOADED,
  })
  status: PrescriptionStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  reviewedBy?: Types.ObjectId;

  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: String })
  reviewNotes?: string;

  @Prop(
    raw([
      {
        status: { type: String, required: true },
        note: { type: String, default: '' },
        reviewedBy: { type: Types.ObjectId, ref: 'User' },
        createdAt: { type: Date, default: Date.now },
      },
    ]),
  )
  reviewHistory: {
    status: PrescriptionStatus;
    note: string;
    reviewedBy?: Types.ObjectId;
    createdAt: Date;
  }[];

  @Prop({ type: Types.ObjectId, ref: 'Order' })
  linkedOrderId?: Types.ObjectId;
}

export const PrescriptionSchema = SchemaFactory.createForClass(Prescription);
PrescriptionSchema.index({ customerId: 1, createdAt: -1 });
PrescriptionSchema.index({ pharmacyId: 1, status: 1, createdAt: -1 });
