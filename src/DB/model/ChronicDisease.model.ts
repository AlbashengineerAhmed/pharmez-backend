import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ChronicDiseaseDocument = HydratedDocument<ChronicDisease>;

@Schema({ timestamps: true, collection: 'chronicdiseases' })
export class ChronicDisease {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  conditionName: string;

  @Prop({ type: Number })
  diagnosedYear?: number;

  @Prop({ type: [String], default: [] })
  allergies: string[];

  @Prop({ type: String, default: '' })
  notes: string;

  @Prop({ type: Boolean, default: true })
  consentGiven: boolean;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const ChronicDiseaseSchema =
  SchemaFactory.createForClass(ChronicDisease);
ChronicDiseaseSchema.index({ customerId: 1, isDeleted: 1 });
