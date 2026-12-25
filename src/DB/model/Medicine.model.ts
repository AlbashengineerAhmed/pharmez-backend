import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum DosageForm {
  TABLET = 'Tablet',
  CAPSULE = 'Capsule',
  SYRUP = 'Syrup',
  CREAM = 'Cream',
  DROPS = 'Drops',
  INJECTION = 'Injection',
  SPRAY = 'Spray',
  OTHER = 'Other',
}

export type MedicineDocument = HydratedDocument<Medicine>;

@Schema({ timestamps: true, collection: 'medicines' })
export class Medicine {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, trim: true, default: '' })
  nameAr: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ type: String, required: true, trim: true })
  genericName: string;

  @Prop({ type: [String], default: [] })
  activeIngredients: string[];

  @Prop({ type: Types.ObjectId, ref: 'Category', required: true })
  categoryId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Category' })
  subcategoryId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Brand', required: true })
  brandId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(DosageForm), required: true })
  dosageForm: DosageForm;

  @Prop({ type: String, trim: true, default: '' })
  strength: string;

  @Prop({ type: String, required: true, trim: true })
  packSize: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: String, default: '' })
  descriptionAr: string;

  @Prop({ type: Boolean, default: false })
  requiresPrescription: boolean;

  @Prop({ type: String })
  imageUrl?: string;

  @Prop({ type: [String], default: [] })
  galleryUrls: string[];

  @Prop({ type: Number, required: true, min: 0 })
  basePrice: number;

  @Prop({ type: Number, default: 0, min: 0, max: 5 })
  rating: number;

  @Prop({ type: Number, default: 0, min: 0 })
  reviewsCount: number;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date })
  deletedAt?: Date;
}

export const MedicineSchema = SchemaFactory.createForClass(Medicine);
MedicineSchema.index({ name: 'text', genericName: 'text', activeIngredients: 'text' });
MedicineSchema.index({ categoryId: 1, brandId: 1, isActive: 1, isDeleted: 1 });
MedicineSchema.index({ requiresPrescription: 1 });
