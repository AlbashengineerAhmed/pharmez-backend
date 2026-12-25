import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser } from '../../common/types';
import { SendMessageDto } from './dto/message.dto';
import { MessagesService } from './messages.service';

@ApiTags('Messages')
@Controller('chats/threads/:chatId/messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Auth()
  @ApiOperation({ summary: 'List paginated chat messages (participant-only)' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Param('chatId') chatId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.messagesService.listMessages(actor, chatId, query);
  }

  @Auth()
  @ApiOperation({ summary: 'Send message with optional attachment and Socket.IO broadcast' })
  @Post()
  send(
    @User() actor: IAuthenticatedUser,
    @Param('chatId') chatId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessage(actor, chatId, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Mark thread messages as read' })
  @Patch('read')
  markRead(
    @User() actor: IAuthenticatedUser,
    @Param('chatId') chatId: string,
  ) {
    return this.messagesService.markThreadRead(actor, chatId);
  }
}
