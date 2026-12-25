import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { IAuthenticatedUser } from '../../common/types';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiPromptGuardService } from '../core/ai-prompt-guard.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiLanguage } from '../interfaces/ai.interfaces';

@Injectable()
export class AiContentService {
  constructor(
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly geminiProvider: GeminiProviderService,
    private readonly promptGuard: AiPromptGuardService,
    private readonly usageService: AiUsageService,
  ) {}

  async generateProductDescription(
    actor: IAuthenticatedUser,
    params: {
      medicineId?: string;
      name?: string;
      genericName?: string;
      dosageForm?: string;
      strength?: string;
      packSize?: string;
      targetLanguage: AiLanguage;
    },
  ) {
    let facts = {
      name: params.name ?? '',
      genericName: params.genericName ?? '',
      dosageForm: params.dosageForm ?? '',
      strength: params.strength ?? '',
      packSize: params.packSize ?? '',
    };

    if (params.medicineId) {
      if (!Types.ObjectId.isValid(params.medicineId)) {
        throw new NotFoundException('Medicine not found');
      }
      const med = await this.medicineRepo.findById({ id: params.medicineId });
      if (!med) throw new NotFoundException('Medicine not found');
      facts = {
        name: med.name,
        genericName: med.genericName,
        dosageForm: med.dosageForm,
        strength: med.strength,
        packSize: med.packSize,
      };
    }

    if (!this.geminiProvider.isLiveConfigured()) {
      const draft =
        params.targetLanguage === 'en'
          ? `[AI Draft] ${facts.name} (${facts.genericName}) — ${facts.dosageForm} ${facts.strength}, Pack: ${facts.packSize}. Consult a licensed pharmacist before use.`
          : `[مسودة ذكاء اصطناعي] ${facts.name} (${facts.genericName}) — ${facts.dosageForm} ${facts.strength}، العبوة: ${facts.packSize}. يرجى استشارة الصيدلي المختص قبل الاستخدام.`;
      return {
        draft,
        targetLanguage: params.targetLanguage,
        isDraft: true,
        requiresReview: true,
        factsUsed: facts,
      };
    }

    const langName =
      params.targetLanguage === 'en' ? 'English' : 'Arabic';

    const response = await this.geminiProvider.generateContent({
      capability: 'chat',
      systemInstruction: `Write a clean, factual ${langName} catalog product description using ONLY the supplied catalog facts. Do NOT generate medical claims, dosage recommendations, treatment claims, guaranteed effects, or false regulatory claims.`,
      contents: this.promptGuard.wrapUntrustedData('catalog_facts', facts),
      temperature: 0.3,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId: actor.pharmacyId,
      feature: 'content_product_description',
      model: response.model,
      inputTokens: response.usage.promptTokenCount,
      outputTokens: response.usage.candidatesTokenCount,
      estimatedCost: response.usage.estimatedCostUsd,
    });

    return {
      draft: response.text,
      targetLanguage: params.targetLanguage,
      isDraft: true,
      requiresReview: true,
      factsUsed: facts,
    };
  }

  async translateContent(
    actor: IAuthenticatedUser,
    params: {
      text: string;
      sourceLanguage: 'ar' | 'en';
      targetLanguage: 'ar' | 'en';
    },
  ) {
    const { sanitized } = this.promptGuard.inspectUserInput(params.text);

    if (!this.geminiProvider.isLiveConfigured()) {
      return {
        translatedText: `[Mock ${params.sourceLanguage}->${params.targetLanguage}] ${sanitized}`,
        isDraft: true,
        requiresReview: true,
      };
    }

    const response = await this.geminiProvider.generateContent({
      capability: 'chat',
      systemInstruction: `Translate the provided pharmacy catalog text accurately from ${params.sourceLanguage} to ${params.targetLanguage}. Preserve medical/product facts without adding medical claims.`,
      contents: this.promptGuard.wrapUntrustedData('source_text', sanitized),
      temperature: 0.1,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId: actor.pharmacyId,
      feature: 'content_translate',
      model: response.model,
      inputTokens: response.usage.promptTokenCount,
      outputTokens: response.usage.candidatesTokenCount,
      estimatedCost: response.usage.estimatedCostUsd,
    });

    return {
      translatedText: response.text,
      isDraft: true,
      requiresReview: true,
    };
  }
}
