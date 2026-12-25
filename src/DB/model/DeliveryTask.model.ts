import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum DeliveryTaskStatus {
  ASSIGNED = 'assigned',
  ACCEPTED = 'accepted',
  PICKED_UP = 'picked_up',
  IN_TRANSIT = 'in_transit',
  DELIVERED = 'delivered',
  FAILED = 'failed',
}

export type DeliveryTaskDocument = HydratedDocument<DeliveryTask>;

@Schema({ timestamps: true, collection: 'deliveryTasks' })
export class DeliveryTask {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Order', required: true, unique: true })
  orderId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  deliveryAgentId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(DeliveryTaskStatus),
    default: DeliveryTaskStatus.ASSIGNED,
  })
  status: DeliveryTaskStatus;

  @Prop({ type: String, required: true })
  pickupAddress: string;

  @Prop({ type: String, required: true })
  dropoffAddress: string;

  @Prop({ type: Date, default: Date.now })
  assignedAt: Date;

  @Prop({ type: Date })
  acceptedAt?: Date;

  @Prop({ type: Date })
  pickedUpAt?: Date;

  @Prop({ type: Date })
  deliveredAt?: Date;

  @Prop({ type: String })
  failedReason?: string;

  @Prop({ type: String })
  proofNotes?: string;
}

export const DeliveryTaskSchema = SchemaFactory.createForClass(DeliveryTask);
DeliveryTaskSchema.index({ deliveryAgentId: 1, status: 1, createdAt: -1 });
