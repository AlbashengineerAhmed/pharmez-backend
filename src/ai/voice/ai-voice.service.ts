import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { IAuthenticatedUser } from '../../common/types';
import { AiModuleConfig } from '../config/ai-config';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiAuditService } from '../audit/ai-audit.service';
import {
  AiVoiceSession,
  AiVoiceSessionDocument,
  AiVoiceSessionStatus,
} from '../schemas';
import { AiLanguage } from '../interfaces/ai.interfaces';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/ogg',
  'audio/mp4',
]);

@Injectable()
export class AiVoiceService {
  constructor(
    @InjectModel(AiVoiceSession.name)
    private readonly sessionModel: Model<AiVoiceSessionDocument>,
    private readonly geminiProvider: GeminiProviderService,
    private readonly usageService: AiUsageService,
    private readonly auditService: AiAuditService,
    private readonly configService: ConfigService,
  ) {}

  async transcribeAndRespond(
    actor: IAuthenticatedUser,
    params: {
      file: Express.Multer.File;
      language?: AiLanguage;
      durationSeconds?: number;
      speakResponse?: boolean;
    },
  ) {
    if (!params.file) {
      throw new BadRequestException('Audio file is required');
    }
    const baseMime = params.file.mimetype.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
      throw new BadRequestException(
        `Unsupported audio format: ${params.file.mimetype}`,
      );
    }

    const cfg = this.configService.get<AiModuleConfig>('ai')!;
    const maxBytes = cfg.maxFileSizeMb * 1024 * 1024;
    if (params.file.size > maxBytes) {
      throw new BadRequestException('Audio file exceeds maximum size limit');
    }

    const durationSeconds = Math.min(180, Math.max(1, params.durationSeconds ?? 5));
    const language: AiLanguage = params.language ?? 'ar';

    let transcript = '';
    let replyText = '';
    let modelUsed = cfg.models.multimodal;

    if (!this.geminiProvider.isLiveConfigured()) {
      transcript =
        language === 'en'
          ? '[Mock Voice Transcript] Where is my recent pharmacy order?'
          : '[نسخ صوتي تجريبي] أين طلبي الأخير من الصيدلية؟';
      replyText =
        language === 'en'
          ? 'You can check your active orders in the Orders section or ask me with your order number.'
          : 'يمكنك متابعة طلباتك الحالية من قسم الطلبات أو تزويدي برقم الطلب.';
    } else {
      const response = await this.geminiProvider.generateContent({
        capability: 'multimodal',
        systemInstruction:
          language === 'ar-EG'
            ? 'Transcribe the user audio accurately (Egyptian Arabic / Arabic / English) and provide a helpful, concise pharmacy assistant reply in Egyptian Arabic. Return JSON: {"transcript": "...", "reply": "..."}'
            : language === 'ar'
              ? 'Transcribe the user audio accurately and provide a helpful, concise pharmacy assistant reply in Arabic. Return JSON: {"transcript": "...", "reply": "..."}'
              : 'Transcribe the user audio accurately and provide a helpful, concise pharmacy assistant reply in English. Return JSON: {"transcript": "...", "reply": "..."}',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: baseMime,
                  data: params.file.buffer.toString('base64'),
                },
              },
              { text: 'Transcribe and respond concisely.' },
            ],
          },
        ],
        responseMimeType: 'application/json',
      });
      modelUsed = response.model;
      try {
        const parsed = JSON.parse(response.text || '{}') as {
          transcript?: string;
          reply?: string;
        };
        transcript = parsed.transcript || response.text;
        replyText = parsed.reply || response.text;
      } catch {
        transcript = response.text;
        replyText = response.text;
      }

      await this.usageService.recordUsage({
        userId: actor._id,
        pharmacyId: actor.pharmacyId,
        feature: 'voice_push_to_talk',
        model: modelUsed,
        inputTokens: response.usage.promptTokenCount,
        outputTokens: response.usage.candidatesTokenCount,
        audioDuration: durationSeconds,
        estimatedCost: response.usage.estimatedCostUsd,
      });
    }

    let tts: {
      audioBase64: string | null;
      mimeType: string;
      fallbackToText: boolean;
    } | null = null;
    if (params.speakResponse) {
      const spoken = await this.geminiProvider.synthesizeSpeech({
        text: replyText,
        language,
      });
      tts = {
        audioBase64: spoken.audioBase64,
        mimeType: spoken.mimeType,
        fallbackToText: spoken.fallbackToText,
      };
    }

    // Note: raw audio buffer is NEVER persisted to MongoDB or disk
    return {
      transcript,
      reply: replyText,
      language,
      durationSeconds,
      model: modelUsed,
      audioStored: false,
      tts,
    };
  }

  async speakText(
    actor: IAuthenticatedUser,
    params: { text: string; language?: AiLanguage },
  ) {
    const language: AiLanguage = params.language ?? 'ar';
    const result = await this.geminiProvider.synthesizeSpeech({
      text: params.text.slice(0, 1500),
      language,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId: actor.pharmacyId,
      feature: 'voice_tts',
      model: result.model,
    });

    return result;
  }

  async createLiveSession(
    actor: IAuthenticatedUser,
    params: { language?: AiLanguage; consentForAudioRetention?: boolean },
  ) {
    const language: AiLanguage = params.language ?? 'ar';
    const expireSeconds = 300; // 5 minutes short-lived session

    const systemInstruction =
      language === 'en'
        ? 'You are Pharmez Voice Assistant. Answer concisely in English. Read-only pharmacy assistance only; never alter stock or approve prescriptions.'
        : 'أنت المساعد الصوتي لمنصة فارميز. أجب باختصار ووضوح باللغة العربية. المساعدة للقراءة فقط.';

    const ephemeral = await this.geminiProvider.createLiveEphemeralToken({
      expireSeconds,
      systemInstruction,
    });

    const startedAt = new Date();
    const expiresAt = new Date(ephemeral.expiresAt);

    const session = await this.sessionModel.create({
      userId: new Types.ObjectId(actor._id),
      pharmacyId: actor.pharmacyId ? new Types.ObjectId(actor.pharmacyId) : null,
      sessionType: 'live_realtime',
      provider: 'google_gemini_live',
      model: ephemeral.model,
      language,
      startedAt,
      expiresAt,
      status: AiVoiceSessionStatus.ACTIVE,
      consentForAudioRetention: Boolean(params.consentForAudioRetention),
    } as never);

    await this.auditService.log({
      userId: actor._id,
      action: 'voice:live_session_created',
      resourceType: 'ai_voice_session',
      resourceId: session._id.toString(),
      result: 'completed',
    });

    // NEVER return GEMINI_API_KEY — only the short-lived ephemeral token!
    return {
      sessionId: session._id.toString(),
      ephemeralToken: ephemeral.token,
      isMockSession: ephemeral.isMock,
      model: ephemeral.model,
      language,
      expiresAt: expiresAt.toISOString(),
      status: session.status,
      connectionInstructions: {
        apiVersion: 'v1alpha',
        transport: 'websocket',
        useEphemeralTokenAsApiKey: true,
        readOnlyToolsEnforced: true,
      },
    };
  }

  async getSession(actor: IAuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Voice session not found');
    }
    const session = await this.sessionModel.findById(id);
    if (!session) throw new NotFoundException('Voice session not found');
    if (session.userId.toString() !== actor._id) {
      throw new ForbiddenException('Cannot access another user voice session');
    }

    if (
      session.status === AiVoiceSessionStatus.ACTIVE &&
      session.expiresAt.getTime() <= Date.now()
    ) {
      session.status = AiVoiceSessionStatus.EXPIRED;
      session.endedAt = new Date();
      await session.save();
    }

    return session;
  }

  async endSession(
    actor: IAuthenticatedUser,
    id: string,
    durationSeconds?: number,
  ) {
    const session = await this.getSession(actor, id);
    if (session.status === AiVoiceSessionStatus.ACTIVE) {
      const computedDuration =
        durationSeconds ??
        Math.max(
          0,
          Math.round((Date.now() - session.startedAt.getTime()) / 1000),
        );
      session.status = AiVoiceSessionStatus.ENDED;
      session.endedAt = new Date();
      session.durationSeconds = computedDuration;
      await session.save();

      await this.usageService.recordUsage({
        userId: actor._id,
        pharmacyId: actor.pharmacyId,
        feature: 'voice_live_session',
        model: session.model,
        audioDuration: computedDuration,
      });
    }
    return session;
  }
}
