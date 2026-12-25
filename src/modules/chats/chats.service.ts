import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { ChatRepositoryService } from '../../DB/repository/Chat.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { FlagChatDto } from './dto/chat.dto';

@Injectable()
export class ChatsService {
  constructor(
    private readonly chatRepo: ChatRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
  ) {}

  async createOrGetThread(actor: IAuthenticatedUser, pharmacyId: string) {
    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: new Types.ObjectId(pharmacyId),
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      },
    });
    if (!pharmacy) throw new NotFoundException('Active pharmacy not found');

    const cid = new Types.ObjectId(actor._id);
    const existing = await this.chatRepo.findOne({
      filter: { customerId: cid, pharmacyId: pharmacy._id },
      populate: [
        { path: 'customerId', select: 'name email' },
        { path: 'pharmacyId', select: 'name nameAr slug' },
      ],
    });
    if (existing) return existing;

    const participants = [cid];
    if (pharmacy.ownerId && !pharmacy.ownerId.equals(cid)) {
      participants.push(pharmacy.ownerId);
    }

    return this.chatRepo.create({
      customerId: cid,
      pharmacyId: pharmacy._id,
      participants,
    });
  }

  async listThreads(actor: IAuthenticatedUser, query: PaginationQueryDto) {
    const filter: Record<string, unknown> = {};
    if (actor.role === RoleSlug.CUSTOMER) {
      filter.customerId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      if (!actor.pharmacyId) {
        throw new ForbiddenException('Missing assigned pharmacy tenant');
      }
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    } else if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN &&
      actor.role !== RoleSlug.SUPPORT_AGENT
    ) {
      filter.participants = new Types.ObjectId(actor._id);
    }

    return this.chatRepo.paginate({
      filter,
      populate: [
        { path: 'customerId', select: 'name email' },
        { path: 'pharmacyId', select: 'name nameAr slug' },
      ],
      sort: { lastMessageAt: -1, createdAt: -1 },
      page: query.page,
      limit: query.limit,
    });
  }

  async assertParticipantAccess(actor: IAuthenticatedUser, chatId: string) {
    const chat = await this.chatRepo.findById({ id: chatId });
    if (!chat) throw new NotFoundException('Chat thread not found');

    const isAdminOrSupport =
      actor.role === RoleSlug.ADMIN ||
      actor.role === RoleSlug.SUPER_ADMIN ||
      actor.role === RoleSlug.SUPPORT_AGENT;
    const isCustomer = chat.customerId.toString() === actor._id;
    const isListedParticipant = chat.participants.some(
      (p) => p.toString() === actor._id,
    );
    const isPharmacyStaff =
      (actor.role === RoleSlug.PHARMACY_OWNER ||
        actor.role === RoleSlug.PHARMACIST) &&
      Boolean(actor.pharmacyId) &&
      chat.pharmacyId.toString() === actor.pharmacyId;

    if (
      !isAdminOrSupport &&
      !isCustomer &&
      !isListedParticipant &&
      !isPharmacyStaff
    ) {
      throw new ForbiddenException(
        'Access denied: you are not a participant in this conversation',
      );
    }

    return chat;
  }

  async flagThread(
    actor: IAuthenticatedUser,
    chatId: string,
    dto: FlagChatDto,
  ) {
    const updated = await this.chatRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(chatId) },
      update: {
        isFlagged: dto.isFlagged,
        flagReason: dto.reason ?? (dto.isFlagged ? 'Flagged by moderation' : ''),
      },
    });
    if (!updated) throw new NotFoundException('Chat thread not found');
    return updated;
  }
}
