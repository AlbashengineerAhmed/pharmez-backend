import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { ChatsService } from './chats.service';
import { CreateChatDto, FlagChatDto } from './dto/chat.dto';

@ApiTags('Chats')
@Controller('chats/threads')
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Auth()
  @ApiOperation({ summary: 'Create or open chat thread between customer & pharmacy' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateChatDto) {
    return this.chatsService.createOrGetThread(actor, dto.pharmacyId);
  }

  @Auth()
  @ApiOperation({ summary: 'List chat threads for participant or pharmacy tenant' })
  @Get()
  list(@User() actor: IAuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.chatsService.listThreads(actor, query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN, RoleSlug.SUPPORT_AGENT])
  @ApiOperation({ summary: 'Moderation: flag or unflag chat thread' })
  @Patch(':chatId/flag')
  flag(
    @User() actor: IAuthenticatedUser,
    @Param('chatId') chatId: string,
    @Body() dto: FlagChatDto,
  ) {
    return this.chatsService.flagThread(actor, chatId, dto);
  }
}
