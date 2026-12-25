import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum ChatStatus {
  OPEN = 'open',
  CLOSED = 'closed',
}

export type ChatDocument = HydratedDocument<Chat>;

@Schema({ timestamps: true, collection: 'chats' })
export class Chat {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  participants: Types.ObjectId[];

  @Prop({ type: String, default: '' })
  lastMessage: string;

  @Prop({ type: Date })
  lastMessageAt?: Date;

  @Prop({ type: Number, default: 0 })
  unreadByCustomer: number;

  @Prop({ type: Number, default: 0 })
  unreadByPharmacy: number;

  @Prop({ type: Boolean, default: false })
  isFlagged: boolean;

  @Prop({ type: String })
  flagReason?: string;

  @Prop({ type: String, enum: Object.values(ChatStatus), default: ChatStatus.OPEN })
  status: ChatStatus;
}

export const ChatSchema = SchemaFactory.createForClass(Chat);
ChatSchema.index({ customerId: 1, pharmacyId: 1 }, { unique: true });
ChatSchema.index({ participants: 1, lastMessageAt: -1 });
