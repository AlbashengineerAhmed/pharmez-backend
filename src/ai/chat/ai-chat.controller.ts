import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { SkipEnvelope } from '../../common/interceptors/response.interceptor';
import { IAuthenticatedUser } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiChatService } from './ai-chat.service';

class SendAiChatDto {
  @IsOptional()
  @IsString()
  conversationId?: string;

  @IsString()
  @MaxLength(4000)
  message: string;

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

@ApiTags('AI Chat')
@Controller('ai')
export class AiChatController {
  constructor(private readonly chatService: AiChatService) {}

  @Post('chat')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @ApiOperation({ summary: 'Send a message to the role-aware Gemini AI assistant' })
  sendMessage(
    @User() actor: IAuthenticatedUser,
    @Body() dto: SendAiChatDto,
    @Req() req: { correlationId?: string },
  ) {
    return this.chatService.sendMessage(actor, {
      ...dto,
      correlationId: req.correlationId,
    });
  }

  @Post('chat/stream')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @SkipEnvelope()
  @ApiOperation({ summary: 'Stream AI chat response via Server-Sent Events (SSE)' })
  async streamMessage(
    @User() actor: IAuthenticatedUser,
    @Body() dto: SendAiChatDto,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    for await (const event of this.chatService.streamMessage(actor, dto)) {
      res.write(event);
    }
    res.end();
  }

  @Get('conversations')
  @Auth()
  @ApiOperation({ summary: 'List authenticated user AI conversations' })
  listConversations(
    @User() actor: IAuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.chatService.listConversations(
      actor,
      Number(page) || 1,
      Number(limit) || 20,
    );
  }

  @Get('conversations/:id')
  @Auth()
  @ApiOperation({ summary: 'Get a single AI conversation owned by the user' })
  getConversation(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.chatService.getConversation(actor, id);
  }

  @Delete('conversations/:id')
  @Auth()
  @ApiOperation({ summary: 'Soft-delete an AI conversation owned by the user' })
  deleteConversation(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.chatService.deleteConversation(actor, id);
  }

  @Get('conversations/:id/messages')
  @Auth()
  @ApiOperation({ summary: 'Get paginated messages for a conversation' })
  getMessages(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.chatService.getMessages(
      actor,
      id,
      Number(page) || 1,
      Number(limit) || 50,
    );
  }
}
