import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum OtpPurpose {
  VERIFY_EMAIL = 'verify_email',
  VERIFY_PHONE = 'verify_phone',
  RESET_PASSWORD = 'reset_password',
}

export type OtpCodeDocument = HydratedDocument<OtpCode>;

@Schema({ timestamps: true, collection: 'otpCodes' })
export class OtpCode {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId?: Types.ObjectId;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  identifier: string;

  @Prop({ type: String, enum: Object.values(OtpPurpose), required: true })
  purpose: OtpPurpose;

  @Prop({ type: String, required: true })
  codeHash: string;

  @Prop({ type: Number, default: 0 })
  attempts: number;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Date })
  consumedAt?: Date;
}

export const OtpCodeSchema = SchemaFactory.createForClass(OtpCode);
OtpCodeSchema.index({ identifier: 1, purpose: 1 });
OtpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
