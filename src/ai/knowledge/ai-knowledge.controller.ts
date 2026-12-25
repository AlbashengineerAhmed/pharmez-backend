import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiKnowledgeService } from './ai-knowledge.service';

class CreateKnowledgeDocumentDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsIn([
    'faq',
    'pharmacy_policy',
    'delivery_policy',
    'return_policy',
    'help_doc',
    'product_description',
  ])
  sourceType:
    | 'faq'
    | 'pharmacy_policy'
    | 'delivery_policy'
    | 'return_policy'
    | 'help_doc'
    | 'product_description';

  @IsOptional()
  @IsString()
  sourceReference?: string;

  @IsOptional()
  @IsIn(['ar', 'en', 'both'])
  language?: 'ar' | 'en' | 'both';

  @IsString()
  @MaxLength(30000)
  rawText: string;
}

class SearchKnowledgeDto {
  @IsString()
  @MaxLength(500)
  query: string;

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

@ApiTags('AI Knowledge Base')
@Controller('ai/knowledge')
export class AiKnowledgeController {
  constructor(private readonly knowledgeService: AiKnowledgeService) {}

  @Post('documents')
  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Upload and index an approved knowledge document (Admin)' })
  createDocument(
    @User() actor: IAuthenticatedUser,
    @Body() dto: CreateKnowledgeDocumentDto,
  ) {
    return this.knowledgeService.createAndIndexDocument(actor, dto);
  }

  @Get('documents')
  @Auth()
  @ApiOperation({ summary: 'List approved knowledge documents & FAQs' })
  listDocuments(@Query('sourceType') sourceType?: string) {
    return this.knowledgeService.listDocuments(sourceType);
  }

  @Post('documents/:id/reindex')
  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Reindex a knowledge document (Admin)' })
  reindex(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.knowledgeService.reindexDocument(actor, id);
  }

  @Delete('documents/:id')
  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Delete a knowledge document and its chunks (Admin)' })
  remove(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.knowledgeService.deleteDocument(actor, id);
  }

  @Post('search')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @ApiOperation({ summary: 'Grounded RAG search over approved knowledge base' })
  search(
    @User() actor: IAuthenticatedUser,
    @Body() dto: SearchKnowledgeDto,
  ) {
    return this.knowledgeService.searchKnowledge(actor, dto);
  }
}
