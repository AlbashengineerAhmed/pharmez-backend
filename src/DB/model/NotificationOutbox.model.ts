import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export enum OutboxStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  PUBLISHED = 'published',
  FAILED = 'failed',
}

export enum OutboxEventType {
  NOTIFICATION_CREATED = 'notification_created',
}

export type NotificationOutboxDocument = HydratedDocument<NotificationOutbox>;

@Schema({ timestamps: true, collection: 'notification_outbox' })
export class NotificationOutbox {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  eventId: string;

  @Prop({ type: Types.ObjectId, ref: 'Notification', required: true })
  notificationId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(OutboxEventType),
    default: OutboxEventType.NOTIFICATION_CREATED,
    required: true,
  })
  eventType: OutboxEventType;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  recipientId?: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  payload: Record<string, unknown>;

  @Prop({
    type: String,
    enum: Object.values(OutboxStatus),
    default: OutboxStatus.PENDING,
    required: true,
  })
  status: OutboxStatus;

  /** Total times a worker has claimed/reclaimed this record (including mid-flight crashes). */
  @Prop({ type: Number, default: 0 })
  claimCount: number;

  /** Total times Socket.IO emission was actually attempted. */
  @Prop({ type: Number, default: 0 })
  publishAttempts: number;

  @Prop({ type: Date, default: () => new Date() })
  nextAttemptAt: Date;

  @Prop({ type: Date })
  lockedAt?: Date;

  @Prop({ type: String })
  lockedBy?: string;

  /** Per-claim fencing token used to guard all MongoDB state transitions. */
  @Prop({ type: String })
  leaseToken?: string;

  @Prop({ type: Date })
  leaseExpiresAt?: Date;

  @Prop({ type: Date })
  publishedAt?: Date;

  @Prop({ type: String })
  lastError?: string;
}

export const NotificationOutboxSchema =
  SchemaFactory.createForClass(NotificationOutbox);

NotificationOutboxSchema.index({ eventId: 1 }, { unique: true });
NotificationOutboxSchema.index(
  { notificationId: 1, eventType: 1 },
  { unique: true },
);
NotificationOutboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
NotificationOutboxSchema.index({ status: 1, createdAt: 1 });
NotificationOutboxSchema.index({ status: 1, leaseExpiresAt: 1 });
NotificationOutboxSchema.index(
  { publishedAt: 1 },
  {
    expireAfterSeconds: 604800, // 7 days retention for published events
    partialFilterExpression: { status: OutboxStatus.PUBLISHED },
  },
);
