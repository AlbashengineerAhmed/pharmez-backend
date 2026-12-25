import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum TicketCategory {
  ORDER = 'order',
  PAYMENT = 'payment',
  TECHNICAL = 'technical',
  ACCOUNT = 'account',
}

export enum TicketPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent',
}

export enum TicketStatus {
  OPEN = 'open',
  IN_PROGRESS = 'in_progress',
  WAITING_CUSTOMER = 'waiting_customer',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
}

export type TicketDocument = HydratedDocument<Ticket>;

@Schema({ timestamps: true, collection: 'tickets' })
export class Ticket {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  ticketNumber: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true })
  userRole: string;

  @Prop({
    type: String,
    enum: Object.values(TicketCategory),
    default: TicketCategory.ORDER,
  })
  category: TicketCategory;

  @Prop({
    type: String,
    enum: Object.values(TicketPriority),
    default: TicketPriority.MEDIUM,
  })
  priority: TicketPriority;

  @Prop({ type: String, required: true, trim: true })
  subject: string;

  @Prop({ type: String, required: true, trim: true })
  description: string;

  @Prop({
    type: String,
    enum: Object.values(TicketStatus),
    default: TicketStatus.OPEN,
  })
  status: TicketStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  assignedTo?: Types.ObjectId;

  @Prop(
    raw([
      {
        authorId: { type: Types.ObjectId, ref: 'User', required: true },
        authorName: { type: String, required: true },
        authorRole: { type: String, required: true },
        message: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ]),
  )
  replies: {
    authorId: Types.ObjectId;
    authorName: string;
    authorRole: string;
    message: string;
    createdAt: Date;
  }[];
}

export const TicketSchema = SchemaFactory.createForClass(Ticket);
TicketSchema.index({ userId: 1, createdAt: -1 });
TicketSchema.index({ status: 1, priority: 1 });
