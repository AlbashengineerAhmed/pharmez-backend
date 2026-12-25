import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { GeminiProviderService } from '../core/gemini-provider.service';
import { AiPromptGuardService } from '../core/ai-prompt-guard.service';
import { AiUsageService } from '../usage/ai-usage.service';
import {
  AiKnowledgeChunk,
  AiKnowledgeChunkDocument,
  AiKnowledgeDocStatus,
  AiKnowledgeDocument,
  AiKnowledgeDocumentDocument,
} from '../schemas';
import { AiLanguage } from '../interfaces/ai.interfaces';

@Injectable()
export class AiKnowledgeService {
  constructor(
    @InjectModel(AiKnowledgeDocument.name)
    private readonly docModel: Model<AiKnowledgeDocumentDocument>,
    @InjectModel(AiKnowledgeChunk.name)
    private readonly chunkModel: Model<AiKnowledgeChunkDocument>,
    private readonly geminiProvider: GeminiProviderService,
    private readonly promptGuard: AiPromptGuardService,
    private readonly usageService: AiUsageService,
  ) {}

  async createAndIndexDocument(
    actor: IAuthenticatedUser,
    params: {
      title: string;
      sourceType:
        | 'faq'
        | 'pharmacy_policy'
        | 'delivery_policy'
        | 'return_policy'
        | 'help_doc'
        | 'product_description';
      sourceReference?: string;
      language?: 'ar' | 'en' | 'both';
      rawText: string;
    },
  ) {
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException('Only admins can manage knowledge base documents');
    }

    const doc = await this.docModel.create({
      title: params.title.trim(),
      sourceType: params.sourceType,
      sourceReference: params.sourceReference ?? '',
      language: params.language ?? 'both',
      version: 1,
      status: AiKnowledgeDocStatus.PENDING,
      rawText: params.rawText.trim(),
      uploadedBy: new Types.ObjectId(actor._id),
    });

    await this.indexDocumentChunks(doc);
    return doc;
  }

  async reindexDocument(actor: IAuthenticatedUser, id: string) {
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException('Admin access required');
    }
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Knowledge document not found');
    }
    const doc = await this.docModel.findById(id);
    if (!doc) throw new NotFoundException('Knowledge document not found');

    doc.version += 1;
    await this.chunkModel.deleteMany({ documentId: doc._id });
    await this.indexDocumentChunks(doc);
    return doc;
  }

  async listDocuments(sourceType?: string) {
    const filter: Record<string, unknown> = {
      status: { $ne: AiKnowledgeDocStatus.ARCHIVED },
    };
    if (sourceType) {
      filter.sourceType = sourceType;
    }
    return this.docModel.find(filter).sort({ updatedAt: -1 }).lean();
  }

  async deleteDocument(actor: IAuthenticatedUser, id: string) {
    if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException('Admin access required');
    }
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Knowledge document not found');
    }
    await this.chunkModel.deleteMany({ documentId: new Types.ObjectId(id) });
    await this.docModel.deleteOne({ _id: new Types.ObjectId(id) });
    return { deleted: true, id };
  }

  async searchKnowledge(
    actor: IAuthenticatedUser,
    params: { query: string; language?: AiLanguage },
  ) {
    const { sanitized } = this.promptGuard.inspectUserInput(params.query);
    const language: AiLanguage = params.language ?? 'en';

    const chunks = await this.chunkModel.find().limit(300).lean();
    if (chunks.length === 0) {
      return {
        answer:
          language === 'en'
            ? 'I do not have a verified policy or help document for this question. Please contact Pharmez Customer Support.'
            : 'لا تتوفر لدي وثيقة معتمدة للإجابة عن هذا السؤال. يرجى التواصل مع دعم عملاء فارميز.',
        sources: [],
        grounded: false,
      };
    }

    const [queryEmbedding] = await this.geminiProvider.embedText([sanitized]);
    const scored = chunks
      .map((chunk) => ({
        chunk,
        score: this.cosineSimilarity(queryEmbedding, chunk.embedding ?? []),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const topChunks = scored.filter((s) => s.score > 0.15);
    if (topChunks.length === 0) {
      return {
        answer:
          language === 'en'
            ? 'No reliable source was found in the knowledge base. Please contact Pharmez Support.'
            : 'لم يتم العثور على مصدر موثوق في قاعدة المعرفة. يرجى التواصل مع الدعم.',
        sources: [],
        grounded: false,
      };
    }

    const docIds = Array.from(
      new Set(topChunks.map((t) => t.chunk.documentId.toString())),
    ).map((id) => new Types.ObjectId(id));
    const docs = await this.docModel
      .find({ _id: { $in: docIds } })
      .select('title sourceType sourceReference version')
      .lean();
    const docMap = new Map(docs.map((d) => [d._id.toString(), d]));

    const sources = topChunks.map((t) => {
      const doc = docMap.get(t.chunk.documentId.toString());
      return {
        documentId: t.chunk.documentId.toString(),
        title: doc?.title ?? 'Policy Document',
        sourceType: doc?.sourceType ?? 'help_doc',
        sourceReference: doc?.sourceReference ?? '',
        excerpt: t.chunk.content,
        score: Number(t.score.toFixed(3)),
      };
    });

    let answer = sources.map((s) => s.excerpt).join('\n\n');
    if (this.geminiProvider.isLiveConfigured()) {
      const response = await this.geminiProvider.generateContent({
        capability: 'chat',
        systemInstruction: `Answer the user's question using ONLY the provided knowledge base excerpts. Cite the source title. If the excerpts do not answer the question, state that you do not know and direct the user to support. Respond in ${language === 'en' ? 'English' : 'Arabic'}.`,
        contents: this.promptGuard.wrapUntrustedData('rag_context', {
          question: sanitized,
          sources,
        }),
        temperature: 0.1,
      });
      answer = response.text;

      await this.usageService.recordUsage({
        userId: actor._id,
        pharmacyId: actor.pharmacyId,
        feature: 'knowledge_rag_search',
        model: response.model,
        inputTokens: response.usage.promptTokenCount,
        outputTokens: response.usage.candidatesTokenCount,
        estimatedCost: response.usage.estimatedCostUsd,
      });
    }

    return {
      answer,
      sources,
      grounded: true,
    };
  }

  private async indexDocumentChunks(doc: AiKnowledgeDocumentDocument) {
    const chunks = this.chunkText(doc.rawText, 600);
    const embeddings = await this.geminiProvider.embedText(chunks);

    await this.chunkModel.insertMany(
      chunks.map((content, idx) => ({
        documentId: doc._id,
        chunkIndex: idx,
        content,
        embedding: embeddings[idx] ?? [],
        metadata: {
          title: doc.title,
          sourceType: doc.sourceType,
          version: doc.version,
        },
      })),
    );

    doc.chunkCount = chunks.length;
    doc.status = AiKnowledgeDocStatus.INDEXED;
    await doc.save();
  }

  private chunkText(text: string, maxChars: number): string[] {
    const clean = text.replace(/\r\n/g, '\n').trim();
    if (!clean) return [];
    const chunks: string[] = [];
    let cursor = 0;
    while (cursor < clean.length) {
      chunks.push(clean.slice(cursor, cursor + maxChars));
      cursor += maxChars;
    }
    return chunks;
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    if (!a.length || !b.length || a.length !== b.length) return 0;
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom > 0 ? dot / denom : 0;
  }
}
