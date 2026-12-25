import { RoleSlug } from '../../common/types';

export type AiLanguage = 'ar' | 'en' | 'ar-EG';

export type AiRoleContext = 'customer' | 'pharmacy' | 'admin';

export interface AiUsageMetadata {
  promptTokenCount: number;
  candidatesTokenCount: number;
  totalTokenCount: number;
  estimatedCostUsd: number;
}

export interface AiToolCallRecord {
  name: string;
  args: Record<string, unknown>;
  resultSummary?: string;
}

export interface AiGenerateTextRequest {
  capability: 'chat' | 'reasoning' | 'multimodal';
  systemInstruction?: string;
  contents: unknown;
  tools?: unknown[];
  responseMimeType?: string;
  responseJsonSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface AiGenerateTextResponse {
  text: string;
  model: string;
  usage: AiUsageMetadata;
  functionCalls: Array<{
    name: string;
    args: Record<string, unknown>;
  }>;
  finishReason?: string;
  rawCandidates?: unknown[];
}

export interface AiPrescriptionExtractedItem {
  rawText: string;
  possibleCatalogMatches: Array<{
    medicineId: string;
    name: string;
    nameAr?: string;
    genericName?: string;
    strength?: string;
    dosageForm?: string;
    score: number;
  }>;
  strengthText: string | null;
  formText: string | null;
  quantityText: string | null;
  directionsText: string | null;
  confidence: number;
  uncertainty: string[];
  requiresManualReview: boolean;
}

export interface AiPrescriptionExtractionPayload {
  documentLanguage: string;
  extractedText: string;
  prescriberName: string | null;
  patientName: string | null;
  prescriptionDate: string | null;
  items: AiPrescriptionExtractedItem[];
  unreadableSections: string[];
  overallStatus: 'needs_review';
}

export interface AiActorContext {
  userId: string;
  role: RoleSlug;
  pharmacyId?: string;
  permissions: string[];
}
