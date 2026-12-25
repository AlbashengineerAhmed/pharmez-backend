import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AiFeatureSettingDocument = HydratedDocument<AiFeatureSetting>;

@Schema({ collection: 'aiFeatureSettings', timestamps: true })
export class AiFeatureSetting {
  @Prop({ type: String, required: true, unique: true, index: true })
  featureKey: string;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({ type: [String], default: [] })
  allowedRoles: string[];

  @Prop({
    type: {
      requestsPerMinute: { type: Number, default: 20 },
      dailyLimit: { type: Number, default: 200 },
    },
    default: { requestsPerMinute: 20, dailyLimit: 200 },
  })
  rateLimits: {
    requestsPerMinute: number;
    dailyLimit: number;
  };

  @Prop({ type: Object, default: {} })
  configuration: Record<string, unknown>;
}

export const AiFeatureSettingSchema =
  SchemaFactory.createForClass(AiFeatureSetting);
