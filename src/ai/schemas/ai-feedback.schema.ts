import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiFeedbackDocument = HydratedDocument<AiFeedback>;

@Schema({ collection: 'aiFeedback', timestamps: { createdAt: true, updatedAt: false } })
export class AiFeedback {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'AiMessage',
    required: true,
    index: true,
  })
  messageId: Types.ObjectId;

  @Prop({ type: String, enum: ['up', 'down'], required: true })
  rating: 'up' | 'down';

  @Prop({ type: String, default: '', maxlength: 1000 })
  feedbackText: string;

  createdAt?: Date;
}

export const AiFeedbackSchema = SchemaFactory.createForClass(AiFeedback);
AiFeedbackSchema.index({ userId: 1, messageId: 1 }, { unique: true });
