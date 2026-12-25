import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiKnowledgeDocumentDocument =
  HydratedDocument<AiKnowledgeDocument>;

export enum AiKnowledgeDocStatus {
  PENDING = 'pending',
  INDEXED = 'indexed',
  FAILED = 'failed',
  ARCHIVED = 'archived',
}

@Schema({ collection: 'aiKnowledgeDocuments', timestamps: true })
export class AiKnowledgeDocument {
  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({
    type: String,
    enum: [
      'faq',
      'pharmacy_policy',
      'delivery_policy',
      'return_policy',
      'help_doc',
      'product_description',
    ],
    required: true,
    index: true,
  })
  sourceType:
    | 'faq'
    | 'pharmacy_policy'
    | 'delivery_policy'
    | 'return_policy'
    | 'help_doc'
    | 'product_description';

  @Prop({ type: String, default: '' })
  sourceReference: string;

  @Prop({ type: String, enum: ['ar', 'en', 'both'], default: 'both' })
  language: 'ar' | 'en' | 'both';

  @Prop({ type: Number, default: 1 })
  version: number;

  @Prop({
    type: String,
    enum: Object.values(AiKnowledgeDocStatus),
    default: AiKnowledgeDocStatus.PENDING,
    index: true,
  })
  status: AiKnowledgeDocStatus;

  @Prop({ type: String, required: true })
  rawText: string;

  @Prop({ type: Number, default: 0 })
  chunkCount: number;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  uploadedBy: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const AiKnowledgeDocumentSchema =
  SchemaFactory.createForClass(AiKnowledgeDocument);
AiKnowledgeDocumentSchema.index({ sourceType: 1, status: 1, createdAt: -1 });
