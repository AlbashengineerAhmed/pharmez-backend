import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Type } from '@google/genai';
import * as fs from 'fs';
import * as path from 'path';
import { Model, Types } from 'mongoose';
import { PrescriptionRepositoryService } from '../../DB/repository/Prescription.repository.service';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { PrescriptionStatus } from '../../DB/model/Prescription.model';
import { StorageService } from '../../common/service/storage.service';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiModuleConfig } from '../config/ai-config';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiAuditService } from '../audit/ai-audit.service';
import {
  AiPrescriptionAnalysis,
  AiPrescriptionAnalysisDocument,
  AiPrescriptionProcessingStatus,
} from '../schemas';
import { AiPrescriptionExtractionPayload } from '../interfaces/ai.interfaces';

const ALLOWED_MIME_EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
};

@Injectable()
export class AiPrescriptionService {
  private readonly storageRoot: string;

  constructor(
    @InjectModel(AiPrescriptionAnalysis.name)
    private readonly analysisModel: Model<AiPrescriptionAnalysisDocument>,
    private readonly prescriptionRepo: PrescriptionRepositoryService,
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly storageService: StorageService,
    private readonly geminiProvider: GeminiProviderService,
    private readonly usageService: AiUsageService,
    private readonly auditService: AiAuditService,
    private readonly configService: ConfigService,
  ) {
    this.storageRoot = path.resolve(process.cwd(), 'storage');
  }

  async analyzePrescription(
    actor: IAuthenticatedUser,
    params: {
      prescriptionId?: string;
      pharmacyId?: string;
      file?: Express.Multer.File;
    },
  ) {
    const cfg = this.configService.get<AiModuleConfig>('ai')!;
    const maxBytes = cfg.maxFileSizeMb * 1024 * 1024;

    let rx = null;
    if (params.prescriptionId) {
      if (!Types.ObjectId.isValid(params.prescriptionId)) {
        throw new BadRequestException('Invalid prescriptionId');
      }
      rx = await this.prescriptionRepo.findById({ id: params.prescriptionId });
      if (!rx) throw new NotFoundException('Prescription not found');
      this.assertCanAccessPrescription(actor, rx);
    }

    let fileKey = rx?.fileKey ?? '';
    let mimeType = rx?.fileMimeType ?? '';
    let buffer: Buffer;

    if (params.file) {
      this.validateUploadedFile(params.file, maxBytes);
      const saved = await this.storageService.saveFile({
        file: params.file,
        folder: 'prescriptions',
        visibility: 'private',
        imagesOnly: false,
      });
      fileKey = saved.key;
      mimeType = saved.mimeType;
      buffer = params.file.buffer;

      if (!rx) {
        const targetPharmacyId = params.pharmacyId || actor.pharmacyId;
        if (!targetPharmacyId || !Types.ObjectId.isValid(targetPharmacyId)) {
          throw new BadRequestException('Valid pharmacyId is required');
        }
        rx = await this.prescriptionRepo.create({
          customerId: new Types.ObjectId(actor._id),
          pharmacyId: new Types.ObjectId(targetPharmacyId),
          fileKey,
          fileMimeType: mimeType,
          fileSize: params.file.size,
          patientNotes: 'Uploaded for AI draft extraction',
          status: PrescriptionStatus.UPLOADED,
          reviewHistory: [
            {
              status: PrescriptionStatus.UPLOADED,
              note: 'Uploaded securely for AI extraction',
              createdAt: new Date(),
            },
          ],
        });
      }
    } else if (rx && rx.fileKey) {
      if (!rx.fileKey.startsWith('private/')) {
        throw new BadRequestException('Only private uploaded references are allowed');
      }
      const absPath = path.resolve(this.storageRoot, rx.fileKey);
      if (!absPath.startsWith(this.storageRoot) || !fs.existsSync(absPath)) {
        throw new NotFoundException('Private prescription file not found in storage');
      }
      buffer = await fs.promises.readFile(absPath);
      if (buffer.byteLength > maxBytes) {
        throw new BadRequestException('Stored prescription exceeds max AI file size');
      }
      this.validateMagicBytes(mimeType, buffer);
    } else {
      throw new BadRequestException(
        'Either a private prescriptionId or an uploaded file is required',
      );
    }

    const analysis = await this.analysisModel.create({
      prescriptionId: rx._id,
      pharmacyId: rx.pharmacyId,
      requestedBy: new Types.ObjectId(actor._id),
      fileKey,
      processingStatus: AiPrescriptionProcessingStatus.PROCESSING,
      reviewHistory: [
        {
          status: AiPrescriptionProcessingStatus.PROCESSING,
          actorId: new Types.ObjectId(actor._id),
          note: 'Started Gemini multimodal draft extraction',
          at: new Date(),
        },
      ],
    });

    try {
      const extraction = await this.runGeminiExtraction(
        actor,
        rx.pharmacyId.toString(),
        mimeType,
        buffer,
      );

      // Enrich with real catalog matches (never invent matches)
      for (const item of extraction.items) {
        item.requiresManualReview = true;
        const term = (item.rawText || '').split(/\s+/)[0]?.trim();
        if (term && term.length >= 2) {
          const rxPattern = new RegExp(
            term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            'i',
          );
          const matches = await this.medicineRepo.find({
            filter: {
              isActive: true,
              isDeleted: { $ne: true },
              $or: [
                { name: rxPattern },
                { nameAr: rxPattern },
                { genericName: rxPattern },
              ],
            },
            limit: 3,
          });
          item.possibleCatalogMatches = matches.map((m) => ({
            medicineId: m._id.toString(),
            name: m.name,
            nameAr: m.nameAr,
            genericName: m.genericName,
            strength: m.strength,
            dosageForm: m.dosageForm,
            score: 0.7,
          }));
        }
      }

      // Enforce: AI analysis NEVER sets approved_by_pharmacist
      extraction.overallStatus = 'needs_review';
      const avgConf =
        extraction.items.length > 0
          ? Number(
              (
                extraction.items.reduce((s, i) => s + (i.confidence || 0), 0) /
                extraction.items.length
              ).toFixed(2),
            )
          : 0;

      analysis.extractedData = extraction as unknown as Record<string, unknown>;
      analysis.confidenceMetadata = {
        averageConfidence: avgConf,
        hasUnreadableSections: (extraction.unreadableSections ?? []).length > 0,
        model: 'multimodal',
      };
      analysis.processingStatus = AiPrescriptionProcessingStatus.NEEDS_REVIEW;
      analysis.reviewHistory.push({
        status: AiPrescriptionProcessingStatus.NEEDS_REVIEW,
        actorId: new Types.ObjectId(actor._id),
        note: 'AI draft extraction completed; awaiting qualified pharmacist review',
        at: new Date(),
      });
      await analysis.save();

      await this.auditService.log({
        userId: actor._id,
        action: 'prescription:ai_analyze',
        resourceType: 'ai_prescription_analysis',
        resourceId: analysis._id.toString(),
        result: 'completed',
      });

      return analysis;
    } catch (err) {
      analysis.processingStatus = AiPrescriptionProcessingStatus.FAILED;
      analysis.reviewHistory.push({
        status: AiPrescriptionProcessingStatus.FAILED,
        actorId: new Types.ObjectId(actor._id),
        note: err instanceof Error ? err.message : 'Extraction failed',
        at: new Date(),
      });
      await analysis.save();
      throw err;
    }
  }

  async getAnalysis(actor: IAuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Prescription analysis not found');
    }
    const analysis = await this.analysisModel.findById(id).lean();
    if (!analysis) {
      throw new NotFoundException('Prescription analysis not found');
    }

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacy =
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST;

    if (!isAdmin) {
      if (isPharmacy) {
        if (analysis.pharmacyId.toString() !== actor.pharmacyId) {
          throw new ForbiddenException('Cannot access another pharmacy prescription analysis');
        }
      } else if (analysis.requestedBy.toString() !== actor._id) {
        throw new ForbiddenException('Cannot access another customer prescription analysis');
      }
    }

    const signedPreviewUrl = this.storageService.generateSignedUrl(
      analysis.fileKey,
      actor._id,
      300,
    );

    return {
      ...analysis,
      signedPreviewUrl,
      disclaimer:
        'AI extraction is a draft only. A qualified pharmacist must verify the original prescription before approval.',
    };
  }

  async reviewAnalysis(
    actor: IAuthenticatedUser,
    id: string,
    params: {
      decision: 'approved_by_pharmacist' | 'rejected_by_pharmacist';
      notes: string;
      editedItems?: unknown[];
    },
  ) {
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacist =
      actor.role === RoleSlug.PHARMACIST ||
      actor.role === RoleSlug.PHARMACY_OWNER;

    if (!isAdmin && !isPharmacist) {
      throw new ForbiddenException(
        'Only a qualified pharmacist or admin can approve or reject prescriptions',
      );
    }

    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Prescription analysis not found');
    }
    const analysis = await this.analysisModel.findById(id);
    if (!analysis) {
      throw new NotFoundException('Prescription analysis not found');
    }

    if (!isAdmin && analysis.pharmacyId.toString() !== actor.pharmacyId) {
      throw new ForbiddenException('Cannot review another pharmacy prescription');
    }

    const nextStatus =
      params.decision === 'approved_by_pharmacist'
        ? AiPrescriptionProcessingStatus.APPROVED_BY_PHARMACIST
        : AiPrescriptionProcessingStatus.REJECTED_BY_PHARMACIST;

    analysis.processingStatus = nextStatus;
    analysis.pharmacistReview = {
      reviewerId: new Types.ObjectId(actor._id),
      reviewerName: actor.name,
      decision: params.decision,
      notes: params.notes.trim(),
      editedItems: params.editedItems ?? [],
      reviewedAt: new Date(),
    };
    analysis.reviewHistory.push({
      status: nextStatus,
      actorId: new Types.ObjectId(actor._id),
      note: params.notes.trim(),
      at: new Date(),
    });
    await analysis.save();

    // Sync underlying Prescription status
    const rxStatus =
      params.decision === 'approved_by_pharmacist'
        ? PrescriptionStatus.APPROVED
        : PrescriptionStatus.REJECTED;
    await this.prescriptionRepo.updateOne({
      filter: { _id: analysis.prescriptionId },
      update: {
        $set: {
          status: rxStatus,
          reviewedBy: new Types.ObjectId(actor._id),
        },
        $push: {
          reviewHistory: {
            status: rxStatus,
            note: params.notes.trim(),
            reviewedBy: new Types.ObjectId(actor._id),
            reviewedAt: new Date(),
          },
        },
      },
    });

    await this.auditService.log({
      userId: actor._id,
      action: `prescription:${params.decision}`,
      resourceType: 'ai_prescription_analysis',
      resourceId: analysis._id.toString(),
      result: 'completed',
    });

    return analysis;
  }

  async requestClarification(
    actor: IAuthenticatedUser,
    id: string,
    note: string,
  ) {
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacist =
      actor.role === RoleSlug.PHARMACIST ||
      actor.role === RoleSlug.PHARMACY_OWNER;

    if (!isAdmin && !isPharmacist) {
      throw new ForbiddenException('Pharmacist authorization required');
    }

    const analysis = await this.analysisModel.findById(id);
    if (!analysis) {
      throw new NotFoundException('Prescription analysis not found');
    }
    if (!isAdmin && analysis.pharmacyId.toString() !== actor.pharmacyId) {
      throw new ForbiddenException('Cannot modify another pharmacy prescription');
    }

    analysis.processingStatus =
      AiPrescriptionProcessingStatus.CLARIFICATION_REQUESTED;
    analysis.reviewHistory.push({
      status: AiPrescriptionProcessingStatus.CLARIFICATION_REQUESTED,
      actorId: new Types.ObjectId(actor._id),
      note: note.trim(),
      at: new Date(),
    });
    await analysis.save();

    return analysis;
  }

  private assertCanAccessPrescription(
    actor: IAuthenticatedUser,
    rx: { customerId: Types.ObjectId; pharmacyId: Types.ObjectId },
  ) {
    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    if (isAdmin) return;
    const isPharmacy =
      actor.role === RoleSlug.PHARMACIST ||
      actor.role === RoleSlug.PHARMACY_OWNER;
    if (isPharmacy) {
      if (rx.pharmacyId.toString() !== actor.pharmacyId) {
        throw new ForbiddenException('Prescription belongs to another pharmacy');
      }
      return;
    }
    if (rx.customerId.toString() !== actor._id) {
      throw new ForbiddenException('Prescription belongs to another customer');
    }
  }

  private validateUploadedFile(file: Express.Multer.File, maxBytes: number) {
    const allowedExts = ALLOWED_MIME_EXTENSIONS[file.mimetype];
    if (!allowedExts) {
      throw new BadRequestException(
        'Unsupported prescription file MIME type. Allowed: JPEG, PNG, WEBP, PDF',
      );
    }
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext && !allowedExts.includes(ext)) {
      throw new BadRequestException('File extension does not match MIME type');
    }
    if (file.size > maxBytes) {
      throw new BadRequestException('File exceeds maximum allowed size');
    }
    this.validateMagicBytes(file.mimetype, file.buffer);
  }

  private validateMagicBytes(mimeType: string, buf: Buffer) {
    if (!buf || buf.length < 4) {
      throw new BadRequestException('Empty or corrupted file');
    }
    if (mimeType === 'application/pdf') {
      if (buf.subarray(0, 4).toString('ascii') !== '%PDF') {
        throw new BadRequestException('Invalid PDF file signature');
      }
    } else if (mimeType === 'image/png') {
      if (
        buf[0] !== 0x89 ||
        buf[1] !== 0x50 ||
        buf[2] !== 0x4e ||
        buf[3] !== 0x47
      ) {
        throw new BadRequestException('Invalid PNG file signature');
      }
    } else if (mimeType === 'image/jpeg') {
      if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
        throw new BadRequestException('Invalid JPEG file signature');
      }
    }
  }

  private async runGeminiExtraction(
    actor: IAuthenticatedUser,
    pharmacyId: string,
    mimeType: string,
    buffer: Buffer,
  ): Promise<AiPrescriptionExtractionPayload> {
    if (!this.geminiProvider.isLiveConfigured()) {
      return {
        documentLanguage: 'unknown',
        extractedText:
          '[Mock Extraction] Please verify original prescription image manually.',
        prescriberName: null,
        patientName: null,
        prescriptionDate: null,
        items: [
          {
            rawText: 'Panadol Extra (draft)',
            possibleCatalogMatches: [],
            strengthText: null,
            formText: null,
            quantityText: null,
            directionsText: null,
            confidence: 0.45,
            uncertainty: ['Mock mode active — manual verification required'],
            requiresManualReview: true,
          },
        ],
        unreadableSections: ['Handwritten signature'],
        overallStatus: 'needs_review',
      };
    }

    const response = await this.geminiProvider.generateContent({
      capability: 'multimodal',
      systemInstruction:
        'Extract ONLY clearly visible text from this prescription. Never invent missing dosages, quantities, or substitutions. Return null for unreadable fields. Always set overallStatus to needs_review.',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType,
                data: buffer.toString('base64'),
              },
            },
            {
              text: 'Extract visible prescription fields into the required JSON schema. Mark ambiguous handwriting in uncertainty and unreadableSections.',
            },
          ],
        },
      ],
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.OBJECT,
        properties: {
          documentLanguage: { type: Type.STRING },
          extractedText: { type: Type.STRING },
          prescriberName: { type: Type.STRING, nullable: true },
          patientName: { type: Type.STRING, nullable: true },
          prescriptionDate: { type: Type.STRING, nullable: true },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rawText: { type: Type.STRING },
                strengthText: { type: Type.STRING, nullable: true },
                formText: { type: Type.STRING, nullable: true },
                quantityText: { type: Type.STRING, nullable: true },
                directionsText: { type: Type.STRING, nullable: true },
                confidence: { type: Type.NUMBER },
                uncertainty: { type: Type.ARRAY, items: { type: Type.STRING } },
                requiresManualReview: { type: Type.BOOLEAN },
              },
            },
          },
          unreadableSections: { type: Type.ARRAY, items: { type: Type.STRING } },
          overallStatus: { type: Type.STRING },
        },
      },
      temperature: 0.1,
    });

    await this.usageService.recordUsage({
      userId: actor._id,
      pharmacyId,
      feature: 'prescription_analyze',
      model: response.model,
      inputTokens: response.usage.promptTokenCount,
      outputTokens: response.usage.candidatesTokenCount,
      estimatedCost: response.usage.estimatedCostUsd,
    });

    const parsed = JSON.parse(
      response.text || '{}',
    ) as Partial<AiPrescriptionExtractionPayload>;

    return {
      documentLanguage: parsed.documentLanguage ?? 'unknown',
      extractedText: parsed.extractedText ?? '',
      prescriberName: parsed.prescriberName ?? null,
      patientName: parsed.patientName ?? null,
      prescriptionDate: parsed.prescriptionDate ?? null,
      items: (parsed.items ?? []).map((item) => ({
        rawText: item.rawText ?? '',
        possibleCatalogMatches: [],
        strengthText: item.strengthText ?? null,
        formText: item.formText ?? null,
        quantityText: item.quantityText ?? null,
        directionsText: item.directionsText ?? null,
        confidence: Number(item.confidence ?? 0),
        uncertainty: item.uncertainty ?? [],
        requiresManualReview: true,
      })),
      unreadableSections: parsed.unreadableSections ?? [],
      overallStatus: 'needs_review',
    };
  }
}
