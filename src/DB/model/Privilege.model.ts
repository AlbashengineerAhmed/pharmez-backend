import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PrivilegeDocument = HydratedDocument<Privilege>;

@Schema({ timestamps: true, collection: 'privileges' })
export class Privilege {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  key: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true, trim: true })
  module: string;

  @Prop({ type: String, trim: true, default: '' })
  description: string;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date })
  deletedAt?: Date;
}

export const PrivilegeSchema = SchemaFactory.createForClass(Privilege);
PrivilegeSchema.index({ module: 1 });
