import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { TicketRepositoryService } from '../../DB/repository/Ticket.repository.service';
import { TicketPriority, TicketStatus } from '../../DB/model/Ticket.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AddTicketReplyDto,
  CreateTicketDto,
  UpdateTicketDto,
} from './dto/ticket.dto';

@Injectable()
export class TicketsService {
  constructor(private readonly ticketRepo: TicketRepositoryService) {}

  async create(actor: IAuthenticatedUser, dto: CreateTicketDto) {
    const tid = new Types.ObjectId();
    return this.ticketRepo.create({
      _id: tid,
      ticketNumber: `TKT-${new Date().getFullYear()}-${tid.toString().slice(-5).toUpperCase()}`,
      userId: new Types.ObjectId(actor._id),
      userRole: actor.role,
      category: dto.category,
      priority: dto.priority ?? TicketPriority.MEDIUM,
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      status: TicketStatus.OPEN,
      replies: [],
    });
  }

  async list(
    actor: IAuthenticatedUser,
    query: PaginationQueryDto & { status?: TicketStatus },
  ) {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;

    const isStaff =
      actor.role === RoleSlug.ADMIN ||
      actor.role === RoleSlug.SUPER_ADMIN ||
      actor.role === RoleSlug.SUPPORT_AGENT;
    if (!isStaff) {
      filter.userId = new Types.ObjectId(actor._id);
    }

    return this.ticketRepo.paginate({
      filter,
      populate: { path: 'userId', select: 'name email role' },
      page: query.page,
      limit: query.limit,
    });
  }

  async addReply(
    actor: IAuthenticatedUser,
    ticketId: string,
    dto: AddTicketReplyDto,
  ) {
    const ticket = await this.ticketRepo.findById({ id: ticketId });
    if (!ticket) throw new NotFoundException('Support ticket not found');

    const isStaff =
      actor.role === RoleSlug.ADMIN ||
      actor.role === RoleSlug.SUPER_ADMIN ||
      actor.role === RoleSlug.SUPPORT_AGENT;
    if (!isStaff && ticket.userId.toString() !== actor._id) {
      throw new ForbiddenException('Not authorized to reply to this ticket');
    }

    return this.ticketRepo.findOneAndUpdate({
      filter: { _id: ticket._id },
      update: {
        status: isStaff
          ? TicketStatus.WAITING_CUSTOMER
          : TicketStatus.IN_PROGRESS,
        $push: {
          replies: {
            authorId: new Types.ObjectId(actor._id),
            authorName: actor.name,
            authorRole: actor.role,
            message: dto.message.trim(),
            createdAt: new Date(),
          },
        },
      },
    });
  }

  async updateStatusPriority(ticketId: string, dto: UpdateTicketDto) {
    const updated = await this.ticketRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(ticketId) },
      update: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.priority ? { priority: dto.priority } : {}),
      },
    });
    if (!updated) throw new NotFoundException('Ticket not found');
    return updated;
  }
}
