import { Injectable } from '@nestjs/common';
import { Type } from '@google/genai';
import { Types } from 'mongoose';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { IAuthenticatedUser } from '../../common/types';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiPromptGuardService } from '../core/ai-prompt-guard.service';
import { AiUsageService } from '../usage/ai-usage.service';

export interface SmartSearchFilters {
  keywords?: string;
  genericName?: string;
  activeIngredient?: string;
  brandName?: string;
  categoryName?: string;
  maxPrice?: number;
  minPrice?: number;
  pharmacyId?: string;
}

@Injectable()
export class AiSearchService {
  constructor(
    private readonly geminiProvider: GeminiProviderService,
    private readonly promptGuard: AiPromptGuardService,
    private readonly usageService: AiUsageService,
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
  ) {}

  async smartSearchMedicines(
    actor: IAuthenticatedUser,
    params: {
      query: string;
      pharmacyId?: string;
      maxPrice?: number;
      language?: 'ar' | 'en' | 'ar-EG';
    },
  ) {
    const { sanitized } = this.promptGuard.inspectUserInput(params.query);
    const extractedFilters = await this.extractValidatedFilters(
      actor,
      sanitized,
      params.pharmacyId,
      params.maxPrice,
    );

    const medicineFilter: Record<string, unknown> = {
      isActive: true,
      isDeleted: { $ne: true },
    };

    const searchTerms = [
      extractedFilters.keywords,
      extractedFilters.genericName,
      extractedFilters.activeIngredient,
    ]
      .filter(Boolean)
      .map((t) => t!.trim());

    if (searchTerms.length > 0) {
      const orClauses = searchTerms.flatMap((term) => {
        const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        return [
          { name: rx },
          { nameAr: rx },
          { genericName: rx },
          { activeIngredients: rx },
        ];
      });
      medicineFilter.$or = orClauses;
    }

    if (typeof extractedFilters.maxPrice === 'number') {
      medicineFilter.basePrice = {
        ...(medicineFilter.basePrice as Record<string, unknown> | undefined),
        $lte: extractedFilters.maxPrice,
      };
    }

    const medicines = await this.medicineRepo.find({
      filter: medicineFilter,
      populate: [
        { path: 'brandId', select: 'name nameAr' },
        { path: 'categoryId', select: 'name nameAr' },
      ],
      limit: 20,
    });

    const medIds = medicines.map((m) => m._id);
    const invFilter: Record<string, unknown> = {
      medicineId: { $in: medIds },
    };
    if (
      extractedFilters.pharmacyId &&
      Types.ObjectId.isValid(extractedFilters.pharmacyId)
    ) {
      invFilter.pharmacyId = new Types.ObjectId(extractedFilters.pharmacyId);
    }

    const inventories = medIds.length
      ? await this.inventoryRepo.find({
          filter: invFilter,
          populate: {
            path: 'pharmacyId',
            select: 'name nameAr city governorate isApproved isActive deliveryFee',
          },
          limit: 100,
        })
      : [];

    const invByMed = new Map<string, typeof inventories>();
    for (const inv of inventories) {
      const key = inv.medicineId.toString();
      const list = invByMed.get(key) ?? [];
      list.push(inv);
      invByMed.set(key, list);
    }

    const results = medicines.map((m) => {
      const medInvs = (invByMed.get(m._id.toString()) ?? []).filter((inv) => {
        const available = inv.quantity - inv.reservedQuantity;
        const pharm = inv.pharmacyId as unknown as {
          isApproved?: boolean;
          isActive?: boolean;
        };
        return available > 0 && pharm?.isApproved !== false && pharm?.isActive !== false;
      });

      const availablePharmacies = medInvs.map((inv) => {
        const pharm = inv.pharmacyId as unknown as {
          _id?: Types.ObjectId;
          name?: string;
          nameAr?: string;
          city?: string;
          deliveryFee?: number;
        };
        return {
          pharmacyId: pharm?._id?.toString() ?? inv.pharmacyId.toString(),
          pharmacyName: pharm?.name ?? 'Pharmacy',
          pharmacyNameAr: pharm?.nameAr ?? '',
          city: pharm?.city ?? '',
          availableQuantity: Math.max(0, inv.quantity - inv.reservedQuantity),
          sellingPrice: inv.sellingPrice,
          inventoryRecordId: inv._id.toString(),
        };
      });

      const brand = m.brandId as unknown as { name?: string; nameAr?: string } | null;

      return {
        medicineId: m._id.toString(),
        sourceRecordId: m._id.toString(),
        name: m.name,
        nameAr: m.nameAr,
        genericName: m.genericName,
        brand: brand?.name ?? '',
        activeIngredients: m.activeIngredients ?? [],
        dosageForm: m.dosageForm,
        strength: m.strength,
        basePrice: m.basePrice,
        requiresPrescription: m.requiresPrescription,
        inStock: availablePharmacies.length > 0,
        availablePharmacies,
      };
    });

    return {
      query: sanitized,
      parsedFilters: extractedFilters,
      count: results.length,
      results,
      disclaimer:
        'Catalog search results reflect real inventory records only. Semantic similarity is never used for medical equivalence or therapeutic substitution.',
    };
  }

  private async extractValidatedFilters(
    actor: IAuthenticatedUser,
    query: string,
    explicitPharmacyId?: string,
    explicitMaxPrice?: number,
  ): Promise<SmartSearchFilters> {
    if (!this.geminiProvider.isLiveConfigured()) {
      return {
        keywords: query,
        pharmacyId: explicitPharmacyId,
        maxPrice: explicitMaxPrice,
      };
    }

    try {
      const response = await this.geminiProvider.generateContent({
        capability: 'chat',
        systemInstruction:
          'Convert the user medicine search request into structured search parameters. Do not invent medicine names or medical claims. Extract only query terms and price/location constraints.',
        contents: this.promptGuard.wrapUntrustedData('search_query', query),
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: Type.OBJECT,
          properties: {
            keywords: { type: Type.STRING },
            genericName: { type: Type.STRING },
            activeIngredient: { type: Type.STRING },
            brandName: { type: Type.STRING },
            categoryName: { type: Type.STRING },
            maxPrice: { type: Type.NUMBER },
          },
        },
        temperature: 0.1,
      });

      await this.usageService.recordUsage({
        userId: actor._id,
        pharmacyId: actor.pharmacyId,
        feature: 'smart_search',
        model: response.model,
        inputTokens: response.usage.promptTokenCount,
        outputTokens: response.usage.candidatesTokenCount,
        estimatedCost: response.usage.estimatedCostUsd,
      });

      const parsed = JSON.parse(response.text || '{}') as SmartSearchFilters;
      return {
        keywords: parsed.keywords || query,
        genericName: parsed.genericName,
        activeIngredient: parsed.activeIngredient,
        brandName: parsed.brandName,
        categoryName: parsed.categoryName,
        maxPrice: explicitMaxPrice ?? parsed.maxPrice,
        pharmacyId: explicitPharmacyId,
      };
    } catch {
      return {
        keywords: query,
        pharmacyId: explicitPharmacyId,
        maxPrice: explicitMaxPrice,
      };
    }
  }
}
