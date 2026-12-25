import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { RoleSlug } from '../../common/types';

export enum NotificationType {
  ORDER = 'order',
  PRESCRIPTION = 'prescription',
  INVENTORY = 'inventory',
  CHAT = 'chat',
  SYSTEM = 'system',
}

export type NotificationDocument = HydratedDocument<Notification>;

@Schema({ timestamps: true, collection: 'notifications' })
export class Notification {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  recipientId?: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(RoleSlug) })
  targetRole?: RoleSlug;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy' })
  pharmacyId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(NotificationType),
    default: NotificationType.SYSTEM,
  })
  type: NotificationType;

  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String, default: '' })
  titleAr: string;

  @Prop({ type: String, required: true })
  body: string;

  @Prop({ type: String, default: '' })
  bodyAr: string;

  @Prop({ type: String })
  href?: string;

  @Prop({ type: String })
  referenceId?: string;

  @Prop({ type: String })
  dedupeKey?: string;

  @Prop({ type: Boolean, default: false })
  isRead: boolean;

  @Prop({ type: Date })
  readAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ pharmacyId: 1, createdAt: -1 });
NotificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });
