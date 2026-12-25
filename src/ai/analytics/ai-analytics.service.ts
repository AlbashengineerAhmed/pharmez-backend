import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { ComplaintRepositoryService } from '../../DB/repository/Complaint.repository.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiReport, AiReportDocument } from '../schemas';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiPromptGuardService } from '../core/ai-prompt-guard.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiLanguage } from '../interfaces/ai.interfaces';

@Injectable()
export class AiAnalyticsService {
  constructor(
    @InjectModel(AiReport.name)
    private readonly reportModel: Model<AiReportDocument>,
    private readonly orderRepo: OrderRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly userRepo: UserRepositoryService,
    private readonly complaintRepo: ComplaintRepositoryService,
    private readonly geminiProvider: GeminiProviderService,
    private readonly promptGuard: AiPromptGuardService,
    private readonly usageService: AiUsageService,
  ) {}

  async generateReport(
    actor: IAuthenticatedUser,
    params: {
      scope?: 'pharmacy' | 'platform';
      period: 'daily' | 'weekly' | 'monthly' | 'custom';
      fromDate?: string;
      toDate?: string;
      pharmacyId?: string;
      language?: AiLanguage;
    },
  ) {
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacy =
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST;

    if (!isAdmin && !isPharmacy) {
      throw new ForbiddenException(
        'Analytics reports are restricted to pharmacy and admin roles',
      );
    }

    const scope: 'pharmacy' | 'platform' =
      params.scope === 'platform' || (isAdmin && !params.pharmacyId && !actor.pharmacyId)
        ? 'platform'
        : 'pharmacy';

    if (scope === 'platform' && !isAdmin) {
      throw new ForbiddenException('Admin authorization required for platform reports');
    }

    const { fromDate, toDate } = this.resolveDateRange(
      params.period,
      params.fromDate,
      params.toDate,
    );

    let targetPharmacyId: string | null = null;
    if (scope === 'pharmacy') {
      targetPharmacyId = isAdmin
        ? params.pharmacyId || actor.pharmacyId || null
        : actor.pharmacyId || null;

      if (!targetPharmacyId) {
        throw new ForbiddenException('Missing assigned pharmacy tenant');
      }
      if (!isAdmin && params.pharmacyId && params.pharmacyId !== actor.pharmacyId) {
        throw new ForbiddenException('Cannot generate report for another pharmacy');
      }
    }

    const warnings: string[] = [];
    const metrics =
      scope === 'platform'
        ? await this.computePlatformMetrics(fromDate, toDate, warnings)
        : await this.computePharmacyMetrics(targetPharmacyId!, fromDate, toDate, warnings);

    const language: AiLanguage = params.language ?? 'en';
    const explanation = await this.generateAiExplanation(
      actor,
      scope,
      params.period,
      metrics,
      language,
    );

    return this.reportModel.create({
      requestedBy: new Types.ObjectId(actor._id),
      pharmacyId: targetPharmacyId ? new Types.ObjectId(targetPharmacyId) : null,
      scope,
      period: params.period,
      fromDate,
      toDate,
      dataSource: 'mongodb_aggregations',
      metrics,
      explanation,
      warnings,
      language,
    });
  }

  async listReports(actor: IAuthenticatedUser, page = 1, limit = 20) {
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacy =
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST;

    if (!isAdmin && !isPharmacy) {
      throw new ForbiddenException('Access denied');
    }

    const filter: Record<string, unknown> = {};
    if (!isAdmin) {
      if (!actor.pharmacyId) {
        throw new ForbiddenException('Missing assigned pharmacy tenant');
      }
      filter.scope = 'pharmacy';
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    }

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const [total, items] = await Promise.all([
      this.reportModel.countDocuments(filter),
      this.reportModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
    ]);

    return {
      items,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async getReportById(actor: IAuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Report not found');
    }
    const report = await this.reportModel.findById(id).lean();
    if (!report) throw new NotFoundException('Report not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    if (!isAdmin) {
      if (
        report.scope !== 'pharmacy' ||
        report.pharmacyId?.toString() !== actor.pharmacyId
      ) {
        throw new ForbiddenException('Cannot access another tenant report');
      }
    }
    return report;
  }

  private resolveDateRange(
    period: 'daily' | 'weekly' | 'monthly' | 'custom',
    fromRaw?: string,
    toRaw?: string,
  ) {
    const toDate = toRaw ? new Date(toRaw) : new Date();
    let fromDate: Date;
    if (period === 'custom' && fromRaw) {
      fromDate = new Date(fromRaw);
    } else if (period === 'daily') {
      fromDate = new Date(toDate.getTime() - 24 * 60 * 60 * 1000);
    } else if (period === 'weekly') {
      fromDate = new Date(toDate.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else {
      fromDate = new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
    return { fromDate, toDate };
  }

  private async computePharmacyMetrics(
    pharmacyId: string,
    fromDate: Date,
    toDate: Date,
    warnings: string[],
  ) {
    const pid = new Types.ObjectId(pharmacyId);
    const [orders, inventory] = await Promise.all([
      this.orderRepo.find({
        filter: {
          pharmacyId: pid,
          createdAt: { $gte: fromDate, $lte: toDate },
          isDeleted: { $ne: true },
        },
      }),
      this.inventoryRepo.find({
        filter: { pharmacyId: pid },
        populate: { path: 'medicineId', select: 'name nameAr' },
      }),
    ]);

    if (orders.length === 0) {
      warnings.push('No orders recorded in the selected date range.');
    }

    const validOrders = orders.filter(
      (o) => ![OrderStatus.CANCELLED, OrderStatus.REJECTED].includes(o.status),
    );
    const grossRevenue = Number(
      validOrders.reduce((s, o) => s + o.totalAmount, 0).toFixed(2),
    );
    const pendingOrders = orders.filter((o) =>
      [OrderStatus.PENDING, OrderStatus.AWAITING_PAYMENT].includes(o.status),
    ).length;
    const completedOrders = orders.filter(
      (o) => o.status === OrderStatus.DELIVERED,
    ).length;

    const productSales = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const o of validOrders) {
      for (const item of o.items ?? []) {
        const key = item.medicineId?.toString() ?? item.name;
        const curr = productSales.get(key) ?? {
          name: item.name || 'Medicine',
          quantity: 0,
          revenue: 0,
        };
        curr.quantity += item.quantity;
        curr.revenue += item.totalPrice;
        productSales.set(key, curr);
      }
    }

    const topProducts = Array.from(productSales.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    const lowStockCount = inventory.filter(
      (i) => i.quantity - i.reservedQuantity <= i.lowStockThreshold,
    ).length;

    const soonCutoff = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    const expiringSoonCount = inventory.filter(
      (i) => i.nearestExpiryDate && new Date(i.nearestExpiryDate) <= soonCutoff,
    ).length;

    return {
      pharmacyId,
      totalOrders: orders.length,
      completedOrders,
      pendingOrders,
      cancelledOrRejected: orders.length - validOrders.length,
      grossRevenue,
      averageOrderValue:
        validOrders.length > 0
          ? Number((grossRevenue / validOrders.length).toFixed(2))
          : 0,
      totalInventorySkus: inventory.length,
      lowStockCount,
      expiringSoonCount,
      topProducts,
    };
  }

  private async computePlatformMetrics(
    fromDate: Date,
    toDate: Date,
    warnings: string[],
  ) {
    const [orders, pharmacies, totalUsers, complaints] = await Promise.all([
      this.orderRepo.find({
        filter: {
          createdAt: { $gte: fromDate, $lte: toDate },
          isDeleted: { $ne: true },
        },
      }),
      this.pharmacyRepo.find({
        filter: { isApproved: true, isDeleted: { $ne: true } },
        limit: 50,
      }),
      this.userRepo.countDocuments({ isDeleted: { $ne: true } }),
      this.complaintRepo.find({
        filter: { createdAt: { $gte: fromDate, $lte: toDate } },
        limit: 200,
      }),
    ]);

    if (orders.length === 0) {
      warnings.push('No platform orders found in the selected date range.');
    }

    const validOrders = orders.filter(
      (o) => ![OrderStatus.CANCELLED, OrderStatus.REJECTED].includes(o.status),
    );
    const totalSalesGmv = Number(
      validOrders.reduce((s, o) => s + o.totalAmount, 0).toFixed(2),
    );
    const cancelledOrders = orders.filter(
      (o) => o.status === OrderStatus.CANCELLED,
    ).length;

    const complaintCategories: Record<string, number> = {};
    for (const c of complaints) {
      const cat = c.severity || 'medium';
      complaintCategories[cat] = (complaintCategories[cat] ?? 0) + 1;
    }

    return {
      totalUsers,
      activePharmacies: pharmacies.filter((p) => p.isActive).length,
      totalOrders: orders.length,
      completedOrders: orders.filter((o) => o.status === OrderStatus.DELIVERED)
        .length,
      cancelledOrders,
      cancellationRate:
        orders.length > 0
          ? Number(((cancelledOrders / orders.length) * 100).toFixed(2))
          : 0,
      totalSalesGmv,
      complaintsCount: complaints.length,
      complaintCategories,
      topPharmacies: pharmacies
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .slice(0, 5)
        .map((p) => ({
          id: p._id.toString(),
          name: p.name,
          ratingAverage: p.rating,
        })),
    };
  }

  private async generateAiExplanation(
    actor: IAuthenticatedUser,
    scope: 'pharmacy' | 'platform',
    period: string,
    metrics: Record<string, unknown>,
    language: AiLanguage,
  ): Promise<string> {
    const langInstruction =
      language === 'en'
        ? 'Write a concise executive summary in English.'
        : 'اكتب ملخصاً تنفيذياً واضحاً باللغة العربية.';

    const response = await this.geminiProvider.generateContent({
      capability: 'reasoning',
      systemInstruction: `You are a pharmacy analytics assistant. Explain ONLY the exact numerical metrics provided. Never invent or extrapolate numbers. ${langInstruction}`,
      contents: this.promptGuard.wrapUntrustedData('metrics', {
        scope,
        period,
        metrics,
      }),
      temperature: 0.2,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId: actor.pharmacyId,
      feature: `analytics_${scope}`,
      model: response.model,
      inputTokens: response.usage.promptTokenCount,
      outputTokens: response.usage.candidatesTokenCount,
      estimatedCost: response.usage.estimatedCostUsd,
    });

    return response.text;
  }
}
