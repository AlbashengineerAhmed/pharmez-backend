import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiAuditLogDocument = HydratedDocument<AiAuditLog>;

@Schema({ collection: 'aiAuditLogs', timestamps: { createdAt: true, updatedAt: false } })
export class AiAuditLog {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  action: string;

  @Prop({ type: String, required: true, index: true })
  resourceType: string;

  @Prop({ type: String, default: '' })
  resourceId: string;

  @Prop({
    type: String,
    enum: ['allowed', 'denied', 'failed', 'completed'],
    required: true,
  })
  result: 'allowed' | 'denied' | 'failed' | 'completed';

  @Prop({ type: String, default: '' })
  correlationId: string;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, unknown>;

  createdAt?: Date;
}

export const AiAuditLogSchema = SchemaFactory.createForClass(AiAuditLog);
AiAuditLogSchema.index({ userId: 1, createdAt: -1 });
AiAuditLogSchema.index({ resourceType: 1, createdAt: -1 });
