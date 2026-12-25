import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiConversationDocument = HydratedDocument<AiConversation>;

export enum AiConversationStatus {
  ACTIVE = 'active',
  ARCHIVED = 'archived',
  DELETED = 'deleted',
}

@Schema({ collection: 'aiConversations', timestamps: true })
export class AiConversation {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  ownerUserId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['customer', 'pharmacy', 'admin'],
    required: true,
    index: true,
  })
  roleContext: 'customer' | 'pharmacy' | 'admin';

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null, index: true })
  pharmacyId: Types.ObjectId | null;

  @Prop({ type: String, required: true, trim: true, maxlength: 160 })
  title: string;

  @Prop({ type: String, enum: ['ar', 'en', 'ar-EG'], default: 'ar' })
  language: 'ar' | 'en' | 'ar-EG';

  @Prop({
    type: String,
    enum: Object.values(AiConversationStatus),
    default: AiConversationStatus.ACTIVE,
    index: true,
  })
  status: AiConversationStatus;

  @Prop({ type: String, default: '' })
  rollingSummary: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const AiConversationSchema = SchemaFactory.createForClass(AiConversation);
AiConversationSchema.index({ ownerUserId: 1, status: 1, updatedAt: -1 });
AiConversationSchema.index({ pharmacyId: 1, roleContext: 1, updatedAt: -1 });
