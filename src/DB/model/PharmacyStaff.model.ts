import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum PharmacyStaffRole {
  OWNER = 'pharmacy_owner',
  PHARMACIST = 'pharmacist',
  ASSISTANT = 'assistant',
}

export enum PharmacyStaffStatus {
  INVITED = 'invited',
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
}

export type PharmacyStaffDocument = HydratedDocument<PharmacyStaff>;

@Schema({ timestamps: true, collection: 'pharmacyStaff' })
export class PharmacyStaff {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(PharmacyStaffRole),
    required: true,
  })
  staffRole: PharmacyStaffRole;

  @Prop({ type: [String], default: [] })
  permissions: string[];

  @Prop({
    type: String,
    enum: Object.values(PharmacyStaffStatus),
    default: PharmacyStaffStatus.ACTIVE,
  })
  status: PharmacyStaffStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  invitedBy?: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;
}

export const PharmacyStaffSchema = SchemaFactory.createForClass(PharmacyStaff);
PharmacyStaffSchema.index({ pharmacyId: 1, userId: 1 }, { unique: true });
