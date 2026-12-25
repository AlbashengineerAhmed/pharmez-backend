import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum ComplaintSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
}

export enum ComplaintStatus {
  OPEN = 'open',
  ASSIGNED = 'assigned',
  INVESTIGATING = 'investigating',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
}

export type ComplaintDocument = HydratedDocument<Complaint>;

@Schema({ timestamps: true, collection: 'complaints' })
export class Complaint {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  referenceCode: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Order' })
  orderId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  subject: string;

  @Prop({ type: String, required: true, trim: true })
  description: string;

  @Prop({
    type: String,
    enum: Object.values(ComplaintSeverity),
    default: ComplaintSeverity.MEDIUM,
  })
  severity: ComplaintSeverity;

  @Prop({
    type: String,
    enum: Object.values(ComplaintStatus),
    default: ComplaintStatus.OPEN,
  })
  status: ComplaintStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  assignedTo?: Types.ObjectId;

  @Prop({ type: String })
  resolutionNote?: string;

  @Prop({ type: Date })
  resolvedAt?: Date;
}

export const ComplaintSchema = SchemaFactory.createForClass(Complaint);
ComplaintSchema.index({ customerId: 1, createdAt: -1 });
ComplaintSchema.index({ pharmacyId: 1, status: 1 });
