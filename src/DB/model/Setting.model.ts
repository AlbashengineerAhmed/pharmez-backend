import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SettingDocument = HydratedDocument<Setting>;

@Schema({ timestamps: true, collection: 'settings' })
export class Setting {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, default: 'platform' })
  key: string;

  @Prop({ type: String, default: 'Pharmez' })
  platformName: string;

  @Prop({ type: String, default: 'EGP' })
  defaultCurrency: string;

  @Prop({ type: Number, default: 25, min: 0 })
  defaultDeliveryFee: number;

  @Prop({ type: Boolean, default: true })
  codGlobalEnabled: boolean;

  @Prop({ type: Number, default: 0, min: 0, max: 30 })
  taxRatePercent: number;

  @Prop({ type: Number, default: 30, min: 5 })
  reservationTimeoutMinutes: number;

  @Prop(
    raw([
      {
        id: { type: String, required: true },
        title: { type: String, required: true },
        titleAr: { type: String, default: '' },
        subtitle: { type: String, default: '' },
        imageUrl: { type: String, default: '' },
        href: { type: String, default: '/medicines' },
        isActive: { type: Boolean, default: true },
      },
    ]),
  )
  banners: {
    id: string;
    title: string;
    titleAr: string;
    subtitle: string;
    imageUrl: string;
    href: string;
    isActive: boolean;
  }[];

  @Prop(
    raw([
      {
        governorate: { type: String, required: true },
        city: { type: String, required: true },
        deliveryFee: { type: Number, required: true, min: 0 },
        isActive: { type: Boolean, default: true },
      },
    ]),
  )
  serviceAreas: {
    governorate: string;
    city: string;
    deliveryFee: number;
    isActive: boolean;
  }[];
}

export const SettingSchema = SchemaFactory.createForClass(Setting);
