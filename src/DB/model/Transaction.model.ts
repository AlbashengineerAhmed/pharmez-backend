import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export enum TransactionType {
  INTENT_CREATED = 'intent_created',
  CHARGE = 'charge',
  REFUND = 'refund',
  WEBHOOK_EVENT = 'webhook_event',
}

export type TransactionDocument = HydratedDocument<Transaction>;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'transactions' })
export class Transaction {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Payment', required: true })
  paymentId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Order', required: true })
  orderId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(TransactionType), required: true })
  type: TransactionType;

  @Prop({ type: String, unique: true, sparse: true })
  providerEventId?: string;

  @Prop({ type: Number, required: true })
  amount: number;

  @Prop({ type: String, default: 'EGP' })
  currency: string;

  @Prop({ type: String, required: true })
  status: string;

  @Prop({ type: SchemaTypes.Mixed, default: {} })
  summary: Record<string, unknown>;

  createdAt: Date;
}

export const TransactionSchema = SchemaFactory.createForClass(Transaction);
TransactionSchema.index({ orderId: 1, createdAt: -1 });
