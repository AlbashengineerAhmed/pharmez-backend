import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiVoiceSessionDocument = HydratedDocument<AiVoiceSession>;

export enum AiVoiceSessionStatus {
  ACTIVE = 'active',
  ENDED = 'ended',
  EXPIRED = 'expired',
  REVOKED = 'revoked',
}

@Schema({ collection: 'aiVoiceSessions', timestamps: true })
export class AiVoiceSession {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', default: null, index: true })
  pharmacyId: Types.ObjectId | null;

  @Prop({
    type: String,
    enum: ['push_to_talk', 'live_realtime'],
    required: true,
  })
  sessionType: 'push_to_talk' | 'live_realtime';

  @Prop({ type: String, default: 'google_gemini_live' })
  provider: string;

  @Prop({ type: String, required: true })
  model: string;

  @Prop({ type: String, enum: ['ar', 'en', 'ar-EG'], default: 'ar' })
  language: 'ar' | 'en' | 'ar-EG';

  @Prop({ type: Date, required: true })
  startedAt: Date;

  @Prop({ type: Date, required: true, index: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  endedAt: Date | null;

  @Prop({
    type: String,
    enum: Object.values(AiVoiceSessionStatus),
    default: AiVoiceSessionStatus.ACTIVE,
    index: true,
  })
  status: AiVoiceSessionStatus;

  @Prop({ type: Number, default: 0 })
  durationSeconds: number;

  @Prop({ type: Boolean, default: false })
  consentForAudioRetention: boolean;
}

export const AiVoiceSessionSchema =
  SchemaFactory.createForClass(AiVoiceSession);
AiVoiceSessionSchema.index({ userId: 1, status: 1, createdAt: -1 });
