import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum TestOrderStatus {
  SCHEDULED = 'scheduled',
  SAMPLE_COLLECTED = 'sample_collected',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export type TestOrderDocument = HydratedDocument<TestOrder>;

@Schema({ timestamps: true, collection: 'testOrders' })
export class TestOrder {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  orderNumber: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'MedicalTest', required: true })
  testId: Types.ObjectId;

  @Prop({ type: String, required: true })
  testNameSnapshot: string;

  @Prop({ type: Number, required: true, min: 0 })
  priceSnapshot: number;

  @Prop({ type: Date, required: true })
  scheduledDate: Date;

  @Prop({ type: String, required: true })
  homeVisitAddress: string;

  @Prop({
    type: String,
    enum: Object.values(TestOrderStatus),
    default: TestOrderStatus.SCHEDULED,
  })
  status: TestOrderStatus;

  @Prop({ type: String })
  resultSummary?: string;

  @Prop({ type: String })
  resultFileKey?: string;
}

export const TestOrderSchema = SchemaFactory.createForClass(TestOrder);
TestOrderSchema.index({ customerId: 1, createdAt: -1 });
TestOrderSchema.index({ pharmacyId: 1, status: 1 });
