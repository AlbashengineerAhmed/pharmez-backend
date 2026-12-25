import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { OrderStatus } from './Order.model';

export type OrderStatusHistoryDocument = HydratedDocument<OrderStatusHistory>;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'orderStatusHistory' })
export class OrderStatusHistory {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Order', required: true })
  orderId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(OrderStatus) })
  fromStatus?: OrderStatus;

  @Prop({ type: String, enum: Object.values(OrderStatus), required: true })
  toStatus: OrderStatus;

  @Prop({ type: String, default: '' })
  note: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  changedBy?: Types.ObjectId;

  @Prop({ type: String, default: 'system' })
  changedByRole: string;

  createdAt: Date;
}

export const OrderStatusHistorySchema =
  SchemaFactory.createForClass(OrderStatusHistory);
OrderStatusHistorySchema.index({ orderId: 1, createdAt: 1 });
