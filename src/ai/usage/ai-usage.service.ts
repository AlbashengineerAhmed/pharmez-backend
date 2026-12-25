import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AiModuleConfig } from '../config/ai-config';
import { AiModelRegistry } from '../config/ai-model-registry';
import {
  AiFeatureSetting,
  AiFeatureSettingDocument,
  AiUsageLog,
  AiUsageLogDocument,
} from '../schemas';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';

@Injectable()
export class AiUsageService {
  constructor(
    @InjectModel(AiUsageLog.name)
    private readonly usageModel: Model<AiUsageLogDocument>,
    @InjectModel(AiFeatureSetting.name)
    private readonly settingModel: Model<AiFeatureSettingDocument>,
    private readonly configService: ConfigService,
    private readonly modelRegistry: AiModelRegistry,
  ) {}

  async recordUsage(params: {
    userId: string;
    pharmacyId?: string | null;
    feature: string;
    model: string;
    inputTokens?: number;
    outputTokens?: number;
    audioDuration?: number;
    estimatedCost?: number;
    requestStatus?: 'success' | 'failed' | 'rate_limited' | 'cancelled';
    correlationId?: string;
  }): Promise<void> {
    await this.usageModel.create({
      userId: new Types.ObjectId(params.userId),
      pharmacyId: params.pharmacyId
        ? new Types.ObjectId(params.pharmacyId)
        : null,
      feature: params.feature,
      model: params.model,
      inputTokens: params.inputTokens ?? 0,
      outputTokens: params.outputTokens ?? 0,
      audioDuration: params.audioDuration ?? 0,
      estimatedCost: params.estimatedCost ?? 0,
      requestStatus: params.requestStatus ?? 'success',
      correlationId: params.correlationId ?? '',
    } as never);
  }

  async checkDailyQuota(actor: IAuthenticatedUser): Promise<{
    allowed: boolean;
    usedToday: number;
    dailyLimit: number;
  }> {
    const cfg = this.configService.get<AiModuleConfig>('ai')!;
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    let dailyLimit = cfg.dailyLimits.user;
    let filter: Record<string, unknown> = {
      userId: new Types.ObjectId(actor._id),
      createdAt: { $gte: startOfDay },
    };

    if (
      actor.role === RoleSlug.ADMIN ||
      actor.role === RoleSlug.SUPER_ADMIN
    ) {
      dailyLimit = cfg.dailyLimits.admin;
    } else if (
      (actor.role === RoleSlug.PHARMACY_OWNER ||
        actor.role === RoleSlug.PHARMACIST) &&
      actor.pharmacyId
    ) {
      dailyLimit = cfg.dailyLimits.pharmacy;
      filter = {
        pharmacyId: new Types.ObjectId(actor.pharmacyId),
        createdAt: { $gte: startOfDay },
      };
    }

    const usedToday = await this.usageModel.countDocuments(filter);
    return {
      allowed: usedToday < dailyLimit,
      usedToday,
      dailyLimit,
    };
  }

  async getUsageSummary(actor: IAuthenticatedUser, scope?: string) {
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacy =
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST;

    const match: Record<string, unknown> = {};
    if (scope === 'platform') {
      if (!isAdmin) {
        throw new ForbiddenException('Admin access required for platform AI usage');
      }
    } else if (scope === 'pharmacy' || (isPharmacy && !isAdmin)) {
      if (!actor.pharmacyId) {
        throw new ForbiddenException('Missing pharmacy tenant');
      }
      match.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    } else {
      match.userId = new Types.ObjectId(actor._id);
    }

    const logs = await this.usageModel
      .find(match)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const totals = logs.reduce(
      (acc, l) => {
        acc.requestCount += 1;
        if (l.requestStatus === 'failed') acc.failedCount += 1;
        acc.inputTokens += l.inputTokens || 0;
        acc.outputTokens += l.outputTokens || 0;
        acc.audioMinutes += (l.audioDuration || 0) / 60;
        acc.estimatedCost += l.estimatedCost || 0;
        return acc;
      },
      {
        requestCount: 0,
        failedCount: 0,
        inputTokens: 0,
        outputTokens: 0,
        audioMinutes: 0,
        estimatedCost: 0,
      },
    );

    const quota = await this.checkDailyQuota(actor);

    return {
      totals: {
        ...totals,
        audioMinutes: Number(totals.audioMinutes.toFixed(2)),
        estimatedCost: Number(totals.estimatedCost.toFixed(4)),
      },
      quota,
      recentLogs: logs.slice(0, 25),
    };
  }

  async getSettings(actor: IAuthenticatedUser) {
    const cfg = this.configService.get<AiModuleConfig>('ai')!;
    const features = await this.settingModel.find().lean();
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;

    return {
      aiEnabled: cfg.enabled,
      defaultLanguage: cfg.defaultLanguage,
      dailyLimits: cfg.dailyLimits,
      models: isAdmin ? this.modelRegistry.listConfiguredModels() : undefined,
      features,
    };
  }

  async updateFeatureSetting(
    actor: IAuthenticatedUser,
    featureKey: string,
    payload: {
      enabled?: boolean;
      allowedRoles?: string[];
      rateLimits?: { requestsPerMinute: number; dailyLimit: number };
    },
  ) {
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException('Only admins can update AI feature settings');
    }

    return this.settingModel.findOneAndUpdate(
      { featureKey },
      {
        $set: {
          ...(payload.enabled !== undefined ? { enabled: payload.enabled } : {}),
          ...(payload.allowedRoles ? { allowedRoles: payload.allowedRoles } : {}),
          ...(payload.rateLimits ? { rateLimits: payload.rateLimits } : {}),
        },
      },
      { upsert: true, new: true },
    );
  }
}
