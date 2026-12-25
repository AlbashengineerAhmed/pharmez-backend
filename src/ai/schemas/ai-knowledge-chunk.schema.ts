import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiKnowledgeChunkDocument = HydratedDocument<AiKnowledgeChunk>;

@Schema({ collection: 'aiKnowledgeChunks', timestamps: { createdAt: true, updatedAt: false } })
export class AiKnowledgeChunk {
  @Prop({
    type: Types.ObjectId,
    ref: 'AiKnowledgeDocument',
    required: true,
    index: true,
  })
  documentId: Types.ObjectId;

  @Prop({ type: Number, required: true })
  chunkIndex: number;

  @Prop({ type: String, required: true })
  content: string;

  @Prop({ type: [Number], default: [] })
  embedding: number[];

  @Prop({ type: Object, default: {} })
  metadata: Record<string, unknown>;

  createdAt?: Date;
}

export const AiKnowledgeChunkSchema =
  SchemaFactory.createForClass(AiKnowledgeChunk);
AiKnowledgeChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
