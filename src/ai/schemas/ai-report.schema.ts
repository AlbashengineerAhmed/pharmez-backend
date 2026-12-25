import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiReportDocument = HydratedDocument<AiReport>;

@Schema({ collection: 'aiReports', timestamps: { createdAt: true, updatedAt: false } })
export class AiReport {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  requestedBy: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null, index: true })
  pharmacyId: Types.ObjectId | null;

  @Prop({
    type: String,
    enum: ['pharmacy', 'platform'],
    required: true,
    index: true,
  })
  scope: 'pharmacy' | 'platform';

  @Prop({
    type: String,
    enum: ['daily', 'weekly', 'monthly', 'custom'],
    required: true,
  })
  period: 'daily' | 'weekly' | 'monthly' | 'custom';

  @Prop({ type: Date, required: true })
  fromDate: Date;

  @Prop({ type: Date, required: true })
  toDate: Date;

  @Prop({ type: String, default: 'mongodb_aggregations' })
  dataSource: string;

  @Prop({ type: Object, required: true })
  metrics: Record<string, unknown>;

  @Prop({ type: String, required: true })
  explanation: string;

  @Prop({ type: [String], default: [] })
  warnings: string[];

  @Prop({ type: String, enum: ['ar', 'en', 'ar-EG'], default: 'en' })
  language: 'ar' | 'en' | 'ar-EG';

  createdAt?: Date;
}

export const AiReportSchema = SchemaFactory.createForClass(AiReport);
AiReportSchema.index({ scope: 1, pharmacyId: 1, createdAt: -1 });
