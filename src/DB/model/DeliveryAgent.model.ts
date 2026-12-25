import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum DeliveryAgentStatus {
  ACTIVE = 'active',
  OFFLINE = 'offline',
  SUSPENDED = 'suspended',
}

export type DeliveryAgentDocument = HydratedDocument<DeliveryAgent>;

@Schema({ timestamps: true, collection: 'deliveryAgents' })
export class DeliveryAgent {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ type: String, default: 'motorcycle' })
  vehicleType: string;

  @Prop({ type: String, trim: true })
  licensePlate?: string;

  @Prop({ type: Boolean, default: true })
  isAvailable: boolean;

  @Prop(
    raw({
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [31.2357, 30.0444] },
    }),
  )
  currentLocation: { type: 'Point'; coordinates: [number, number] };

  @Prop({ type: Number, default: 0, min: 0 })
  activeTasksCount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  completedTasksCount: number;

  @Prop({ type: Number, default: 5, min: 0, max: 5 })
  rating: number;

  @Prop({
    type: String,
    enum: Object.values(DeliveryAgentStatus),
    default: DeliveryAgentStatus.ACTIVE,
  })
  status: DeliveryAgentStatus;
}

export const DeliveryAgentSchema = SchemaFactory.createForClass(DeliveryAgent);
DeliveryAgentSchema.index({ isAvailable: 1, status: 1 });
DeliveryAgentSchema.index({ currentLocation: '2dsphere' });
