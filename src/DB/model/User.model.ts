import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AccountStatus, RoleSlug } from '../../common/types';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: 'users' })
export class User {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({ type: String, required: true, select: false })
  passwordHash: string;

  @Prop({ type: String, trim: true, sparse: true })
  phone?: string;

  @Prop({
    type: String,
    enum: Object.values(RoleSlug),
    default: RoleSlug.CUSTOMER,
  })
  role: RoleSlug;

  @Prop({ type: Types.ObjectId, ref: 'Role' })
  roleId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy' })
  pharmacyId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(AccountStatus),
    default: AccountStatus.ACTIVE,
  })
  status: AccountStatus;

  @Prop({ type: Boolean, default: false })
  emailVerified: boolean;

  @Prop({ type: Boolean, default: false })
  phoneVerified: boolean;

  @Prop({ type: Boolean, default: false })
  blocked: boolean;

  @Prop({ type: String })
  avatarUrl?: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Medicine' }], default: [] })
  favoriteMedicineIds: Types.ObjectId[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Pharmacy' }], default: [] })
  favoritePharmacyIds: Types.ObjectId[];

  @Prop({ type: Number, default: 0 })
  failedLoginAttempts: number;

  @Prop({ type: Date })
  lockUntil?: Date;

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date })
  deletedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ role: 1, status: 1 });
UserSchema.index({ pharmacyId: 1 });
