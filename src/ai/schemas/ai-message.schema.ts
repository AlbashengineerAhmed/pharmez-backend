import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiMessageDocument = HydratedDocument<AiMessage>;

export enum AiMessageSenderType {
  USER = 'user',
  ASSISTANT = 'assistant',
  SYSTEM = 'system',
}

@Schema({ collection: 'aiMessages', timestamps: { createdAt: true, updatedAt: false } })
export class AiMessage {
  @Prop({
    type: Types.ObjectId,
    ref: 'AiConversation',
    required: true,
    index: true,
  })
  conversationId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(AiMessageSenderType),
    required: true,
  })
  senderType: AiMessageSenderType;

  @Prop({ type: String, required: true })
  content: string;

  @Prop({
    type: [
      {
        type: { type: String },
        name: { type: String },
        mimeType: { type: String },
        fileKey: { type: String },
      },
    ],
    default: [],
  })
  attachments: Array<{
    type: string;
    name: string;
    mimeType?: string;
    fileKey?: string;
  }>;

  @Prop({ type: Object, default: null })
  structuredData: Record<string, unknown> | null;

  @Prop({ type: [String], default: [] })
  suggestedPrompts: string[];

  @Prop({ type: String, default: '' })
  model: string;

  @Prop({ type: Object, default: null })
  usageMetadata: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    totalTokenCount: number;
    estimatedCostUsd: number;
  } | null;

  createdAt?: Date;
}

export const AiMessageSchema = SchemaFactory.createForClass(AiMessage);
AiMessageSchema.index({ conversationId: 1, createdAt: 1 });
