import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AiPrescriptionAnalysisDocument =
  HydratedDocument<AiPrescriptionAnalysis>;

export enum AiPrescriptionProcessingStatus {
  UPLOADED = 'uploaded',
  PROCESSING = 'processing',
  NEEDS_REVIEW = 'needs_review',
  APPROVED_BY_PHARMACIST = 'approved_by_pharmacist',
  REJECTED_BY_PHARMACIST = 'rejected_by_pharmacist',
  CLARIFICATION_REQUESTED = 'clarification_requested',
  FAILED = 'failed',
}

@Schema({ collection: 'aiPrescriptionAnalyses', timestamps: true })
export class AiPrescriptionAnalysis {
  @Prop({
    type: Types.ObjectId,
    ref: 'Prescription',
    required: true,
    index: true,
  })
  prescriptionId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pharmacy', required: true, index: true })
  pharmacyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  requestedBy: Types.ObjectId;

  @Prop({ type: String, required: true })
  fileKey: string;

  @Prop({ type: Object, default: null })
  extractedData: Record<string, unknown> | null;

  @Prop({ type: Object, default: null })
  confidenceMetadata: {
    averageConfidence: number;
    hasUnreadableSections: boolean;
    model: string;
  } | null;

  @Prop({
    type: String,
    enum: Object.values(AiPrescriptionProcessingStatus),
    default: AiPrescriptionProcessingStatus.UPLOADED,
    index: true,
  })
  processingStatus: AiPrescriptionProcessingStatus;

  @Prop({
    type: {
      reviewerId: { type: Types.ObjectId, ref: 'User' },
      reviewerName: { type: String },
      decision: { type: String },
      notes: { type: String },
      editedItems: { type: Array, default: [] },
      reviewedAt: { type: Date },
    },
    default: null,
  })
  pharmacistReview: {
    reviewerId: Types.ObjectId;
    reviewerName: string;
    decision: string;
    notes: string;
    editedItems: unknown[];
    reviewedAt: Date;
  } | null;

  @Prop({
    type: [
      {
        status: { type: String },
        actorId: { type: Types.ObjectId, ref: 'User' },
        note: { type: String },
        at: { type: Date },
      },
    ],
    default: [],
  })
  reviewHistory: Array<{
    status: string;
    actorId: Types.ObjectId;
    note: string;
    at: Date;
  }>;

  createdAt?: Date;
  updatedAt?: Date;
}

export const AiPrescriptionAnalysisSchema = SchemaFactory.createForClass(
  AiPrescriptionAnalysis,
);
AiPrescriptionAnalysisSchema.index({ pharmacyId: 1, processingStatus: 1, createdAt: -1 });
AiPrescriptionAnalysisSchema.index({ prescriptionId: 1, createdAt: -1 });
