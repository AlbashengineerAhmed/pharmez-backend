import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum OrderStatus {
  PENDING = 'pending',
  AWAITING_PAYMENT = 'awaiting_payment',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  PREPARING = 'preparing',
  READY_FOR_PICKUP = 'ready_for_pickup',
  OUT_FOR_DELIVERY = 'out_for_delivery',
  DELIVERED = 'delivered',
  FAILED_DELIVERY = 'failed_delivery',
  CANCELLED = 'cancelled',
}

export enum OrderPaymentMethod {
  CASH_ON_DELIVERY = 'cash_on_delivery',
  CARD = 'card',
  WALLET = 'wallet',
}

export enum OrderPaymentStatus {
  UNPAID = 'unpaid',
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded',
}

export type OrderDocument = HydratedDocument<Order>;

@Schema({ timestamps: true, collection: 'orders' })
export class Order {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  orderNumber: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: String, required: true })
  pharmacyNameSnapshot: string;

  @Prop({ type: String, default: '' })
  pharmacyNameArSnapshot: string;

  @Prop(
    raw([
      {
        medicineId: { type: Types.ObjectId, ref: 'Medicine', required: true },
        name: { type: String, required: true },
        nameAr: { type: String, default: '' },
        packSize: { type: String, required: true },
        requiresPrescription: { type: Boolean, default: false },
        unitPrice: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1 },
        totalPrice: { type: Number, required: true, min: 0 },
      },
    ]),
  )
  items: {
    medicineId: Types.ObjectId;
    name: string;
    nameAr: string;
    packSize: string;
    requiresPrescription: boolean;
    unitPrice: number;
    quantity: number;
    totalPrice: number;
  }[];

  @Prop(
    raw({
      label: { type: String, required: true },
      governorate: { type: String, required: true },
      city: { type: String, required: true },
      street: { type: String, required: true },
      building: { type: String, required: true },
      phone: { type: String, required: true },
      notes: { type: String },
    }),
  )
  deliveryAddress: {
    label: string;
    governorate: string;
    city: string;
    street: string;
    building: string;
    phone: string;
    notes?: string;
  };

  @Prop({ type: Number, required: true, min: 0 })
  subtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  discountAmount: number;

  @Prop({ type: Number, required: true, min: 0 })
  deliveryFee: number;

  @Prop({ type: Number, required: true, min: 0 })
  totalAmount: number;

  @Prop({ type: String, uppercase: true, trim: true })
  couponCode?: string;

  @Prop({ type: Types.ObjectId, ref: 'Coupon' })
  couponId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(OrderPaymentMethod),
    default: OrderPaymentMethod.CASH_ON_DELIVERY,
  })
  paymentMethod: OrderPaymentMethod;

  @Prop({
    type: String,
    enum: Object.values(OrderPaymentStatus),
    default: OrderPaymentStatus.UNPAID,
  })
  paymentStatus: OrderPaymentStatus;

  @Prop({
    type: String,
    enum: Object.values(OrderStatus),
    default: OrderStatus.PENDING,
  })
  status: OrderStatus;

  @Prop({ type: Types.ObjectId, ref: 'Prescription' })
  prescriptionId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  deliveryAgentId?: Types.ObjectId;

  @Prop({ type: Date })
  reservationExpiresAt?: Date;

  @Prop({ type: Boolean, default: false })
  stockCommitted: boolean;

  @Prop({ type: Boolean, default: false })
  stockReleased: boolean;

  @Prop({ type: String })
  cancellationReason?: string;

  @Prop({ type: String })
  rejectionReason?: string;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ customerId: 1, createdAt: -1 });
OrderSchema.index({ pharmacyId: 1, status: 1, createdAt: -1 });
OrderSchema.index({ reservationExpiresAt: 1, status: 1 });
OrderSchema.index({ customerId: 1, couponId: 1 });
