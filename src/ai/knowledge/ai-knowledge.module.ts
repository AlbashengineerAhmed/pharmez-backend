import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AiKnowledgeChunk,
  AiKnowledgeChunkSchema,
  AiKnowledgeDocument,
  AiKnowledgeDocumentSchema,
} from '../schemas';
import { AiKnowledgeService } from './ai-knowledge.service';
import { AiKnowledgeController } from './ai-knowledge.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiKnowledgeDocument.name, schema: AiKnowledgeDocumentSchema },
      { name: AiKnowledgeChunk.name, schema: AiKnowledgeChunkSchema },
    ]),
  ],
  controllers: [AiKnowledgeController],
  providers: [AiKnowledgeService],
  exports: [AiKnowledgeService],
})
export class AiKnowledgeModule {}
