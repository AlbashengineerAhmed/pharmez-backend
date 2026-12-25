import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MedicalTestDocument = HydratedDocument<MedicalTest>;

@Schema({ timestamps: true, collection: 'tests' })
export class MedicalTest {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, trim: true, default: '' })
  nameAr: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ type: String, required: true, trim: true })
  category: string;

  @Prop({ type: String, required: true, trim: true })
  sampleType: string;

  @Prop({ type: String, default: '' })
  preparationNotes: string;

  @Prop({ type: Number, required: true, min: 0 })
  price: number;

  @Prop({ type: Number, default: 24, min: 1 })
  turnaroundHours: number;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy' })
  pharmacyId?: Types.ObjectId;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const MedicalTestSchema = SchemaFactory.createForClass(MedicalTest);
MedicalTestSchema.index({ category: 1, isActive: 1, isDeleted: 1 });
