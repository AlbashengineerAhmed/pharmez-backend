import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type AuditLogDocument = HydratedDocument<AuditLog>;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'auditLogs' })
export class AuditLog {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  actorId?: Types.ObjectId;

  @Prop({ type: String, default: 'system' })
  actorRole: string;

  @Prop({ type: String, required: true, trim: true })
  action: string;

  @Prop({ type: String, required: true, trim: true })
  resource: string;

  @Prop({ type: String })
  resourceId?: string;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy' })
  pharmacyId?: Types.ObjectId;

  @Prop({ type: SchemaTypes.Mixed, default: {} })
  metadata: Record<string, unknown>;

  @Prop({ type: String })
  ipAddress?: string;

  createdAt: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ resource: 1, createdAt: -1 });
AuditLogSchema.index({ pharmacyId: 1, createdAt: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
