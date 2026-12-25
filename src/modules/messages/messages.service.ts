import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { MessageRepositoryService } from '../../DB/repository/Message.repository.service';
import { ChatRepositoryService } from '../../DB/repository/Chat.repository.service';
import { ChatsService } from '../chats/chats.service';
import { ChatsGateway } from '../chats/chats.gateway';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { SendMessageDto } from './dto/message.dto';

@Injectable()
export class MessagesService {
  constructor(
    private readonly messageRepo: MessageRepositoryService,
    private readonly chatRepo: ChatRepositoryService,
    private readonly chatsService: ChatsService,
    private readonly chatsGateway: ChatsGateway,
  ) {}

  async listMessages(
    actor: IAuthenticatedUser,
    chatId: string,
    query: PaginationQueryDto,
  ) {
    const chat = await this.chatsService.assertParticipantAccess(actor, chatId);
    return this.messageRepo.paginate({
      filter: { chatId: chat._id, isDeleted: { $ne: true } },
      populate: { path: 'senderId', select: 'name role' },
      sort: { createdAt: -1 },
      page: query.page,
      limit: query.limit ?? 30,
    });
  }

  async sendMessage(
    actor: IAuthenticatedUser,
    chatId: string,
    dto: SendMessageDto,
  ) {
    const chat = await this.chatsService.assertParticipantAccess(actor, chatId);
    const senderObjId = new Types.ObjectId(actor._id);

    const message = await this.messageRepo.create({
      chatId: chat._id,
      senderId: senderObjId,
      senderRole: actor.role,
      content: dto.content.trim(),
      attachments: dto.attachments ?? [],
      readBy: [senderObjId],
    });

    const isCustomer = actor.role === RoleSlug.CUSTOMER;
    await this.chatRepo.updateOne({
      filter: { _id: chat._id },
      update: {
        $addToSet: { participants: senderObjId },
        lastMessage: dto.content.trim().slice(0, 200),
        lastMessageAt: new Date(),
        $inc: isCustomer ? { unreadByPharmacy: 1 } : { unreadByCustomer: 1 },
      },
    });

    this.chatsGateway.emitMessageReceived(chatId, message);
    return message;
  }

  async markThreadRead(actor: IAuthenticatedUser, chatId: string) {
    const chat = await this.chatsService.assertParticipantAccess(actor, chatId);
    const uid = new Types.ObjectId(actor._id);

    await this.messageRepo.updateOne({
      filter: { chatId: chat._id, readBy: { $ne: uid } },
      update: { $addToSet: { readBy: uid } },
    });

    const isCustomer = actor.role === RoleSlug.CUSTOMER;
    await this.chatRepo.updateOne({
      filter: { _id: chat._id },
      update: isCustomer ? { unreadByCustomer: 0 } : { unreadByPharmacy: 0 },
    });

    return { markedRead: true, chatId };
  }
}
