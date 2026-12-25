import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiUsageLogDocument = HydratedDocument<AiUsageLog>;

@Schema({ collection: 'aiUsageLogs', timestamps: { createdAt: true, updatedAt: false } })
export class AiUsageLog {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null, index: true })
  pharmacyId: Types.ObjectId | null;

  @Prop({ type: String, required: true, index: true })
  feature: string;

  @Prop({ type: String, required: true })
  model: string;

  @Prop({ type: Number, default: 0 })
  inputTokens: number;

  @Prop({ type: Number, default: 0 })
  outputTokens: number;

  @Prop({ type: Number, default: 0 })
  audioDuration: number;

  @Prop({ type: Number, default: 0 })
  estimatedCost: number;

  @Prop({
    type: String,
    enum: ['success', 'failed', 'rate_limited', 'cancelled'],
    default: 'success',
    index: true,
  })
  requestStatus: 'success' | 'failed' | 'rate_limited' | 'cancelled';

  @Prop({ type: String, default: '' })
  correlationId: string;

  createdAt?: Date;
}

export const AiUsageLogSchema = SchemaFactory.createForClass(AiUsageLog);
AiUsageLogSchema.index({ userId: 1, createdAt: -1 });
AiUsageLogSchema.index({ pharmacyId: 1, createdAt: -1 });
AiUsageLogSchema.index({ feature: 1, createdAt: -1 });
