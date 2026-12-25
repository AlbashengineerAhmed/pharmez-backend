import { ForbiddenException, Injectable } from '@nestjs/common';
import { Type } from '@google/genai';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiPromptGuardService } from '../core/ai-prompt-guard.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiLanguage } from '../interfaces/ai.interfaces';

@Injectable()
export class AiSupportService {
  constructor(
    private readonly geminiProvider: GeminiProviderService,
    private readonly promptGuard: AiPromptGuardService,
    private readonly usageService: AiUsageService,
  ) {}

  async classify(
    actor: IAuthenticatedUser,
    params: { text: string; language?: AiLanguage },
  ) {
    const { sanitized } = this.promptGuard.inspectUserInput(params.text);

    if (!this.geminiProvider.isLiveConfigured()) {
      return {
        category: 'order_delivery',
        intent: 'track_or_report_issue',
        priority: 'medium',
        suggestedQueue: 'customer_support',
        requiresHumanReview: true,
      };
    }

    const response = await this.geminiProvider.generateContent({
      capability: 'chat',
      systemInstruction:
        'Classify the pharmacy customer support message or complaint into category, intent, priority (low|medium|high|urgent), and suggestedQueue.',
      contents: this.promptGuard.wrapUntrustedData('support_text', sanitized),
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          intent: { type: Type.STRING },
          priority: { type: Type.STRING },
          suggestedQueue: { type: Type.STRING },
        },
      },
      temperature: 0.1,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId: actor.pharmacyId,
      feature: 'support_classify',
      model: response.model,
      inputTokens: response.usage.promptTokenCount,
      outputTokens: response.usage.candidatesTokenCount,
      estimatedCost: response.usage.estimatedCostUsd,
    });

    const parsed = JSON.parse(response.text || '{}') as Record<string, unknown>;
    return {
      ...parsed,
      requiresHumanReview: true,
    };
  }

  async summarizeAndDraftReply(
    actor: IAuthenticatedUser,
    params: {
      subject: string;
      messages: string[];
      language?: AiLanguage;
    },
  ) {
    const allowed = [
      RoleSlug.ADMIN,
      RoleSlug.SUPER_ADMIN,
      RoleSlug.SUPPORT_AGENT,
      RoleSlug.PHARMACY_OWNER,
      RoleSlug.PHARMACIST,
    ].includes(actor.role);
    if (!allowed) {
      throw new ForbiddenException('Support or pharmacy staff role required');
    }

    const language: AiLanguage = params.language ?? 'en';
    const payload = {
      subject: params.subject,
      messages: params.messages.slice(-20),
    };

    if (!this.geminiProvider.isLiveConfigured()) {
      return {
        summary: `Summary for "${params.subject}" (${params.messages.length} messages).`,
        suggestedReplyDraft:
          language === 'en'
            ? 'Thank you for contacting Pharmez Support. We have reviewed your request and will follow up shortly.'
            : 'شكراً لتواصلك مع دعم فارميز. تم مراجعة طلبك وسنتابع معك قريباً.',
        isDraft: true,
        requiresHumanReview: true,
      };
    }

    const response = await this.geminiProvider.generateContent({
      capability: 'chat',
      systemInstruction: `Summarize the support ticket/conversation and draft a polite customer reply in ${language === 'en' ? 'English' : 'Arabic'}. Never include internal admin notes in the suggested reply.`,
      contents: this.promptGuard.wrapUntrustedData('ticket_thread', payload),
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          suggestedReplyDraft: { type: Type.STRING },
        },
      },
      temperature: 0.2,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId: actor.pharmacyId,
      feature: 'support_summarize',
      model: response.model,
      inputTokens: response.usage.promptTokenCount,
      outputTokens: response.usage.candidatesTokenCount,
      estimatedCost: response.usage.estimatedCostUsd,
    });

    const parsed = JSON.parse(response.text || '{}') as {
      summary?: string;
      suggestedReplyDraft?: string;
    };
    return {
      summary: parsed.summary ?? '',
      suggestedReplyDraft: parsed.suggestedReplyDraft ?? '',
      isDraft: true,
      requiresHumanReview: true,
    };
  }
}
