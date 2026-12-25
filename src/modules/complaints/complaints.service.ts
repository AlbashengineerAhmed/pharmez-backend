import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ComplaintRepositoryService } from '../../DB/repository/Complaint.repository.service';
import {
  ComplaintSeverity,
  ComplaintStatus,
} from '../../DB/model/Complaint.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AssignComplaintDto,
  CreateComplaintDto,
  UpdateComplaintStatusDto,
} from './dto/complaint.dto';

@Injectable()
export class ComplaintsService {
  constructor(private readonly complaintRepo: ComplaintRepositoryService) {}

  async create(actor: IAuthenticatedUser, dto: CreateComplaintDto) {
    const cid = new Types.ObjectId();
    return this.complaintRepo.create({
      _id: cid,
      referenceCode: `CMP-${new Date().getFullYear()}-${cid.toString().slice(-5).toUpperCase()}`,
      customerId: new Types.ObjectId(actor._id),
      pharmacyId: new Types.ObjectId(dto.pharmacyId),
      orderId: dto.orderId ? new Types.ObjectId(dto.orderId) : undefined,
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      severity: dto.severity ?? ComplaintSeverity.MEDIUM,
      status: ComplaintStatus.OPEN,
    });
  }

  async list(
    actor: IAuthenticatedUser,
    query: PaginationQueryDto & { status?: ComplaintStatus },
  ) {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;

    if (actor.role === RoleSlug.CUSTOMER) {
      filter.customerId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    }

    return this.complaintRepo.paginate({
      filter,
      populate: [
        { path: 'customerId', select: 'name email' },
        { path: 'pharmacyId', select: 'name nameAr slug' },
      ],
      page: query.page,
      limit: query.limit,
    });
  }

  async assign(id: string, dto: AssignComplaintDto) {
    const updated = await this.complaintRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id) },
      update: {
        assignedTo: new Types.ObjectId(dto.assignedTo),
        status: ComplaintStatus.ASSIGNED,
      },
    });
    if (!updated) throw new NotFoundException('Complaint not found');
    return updated;
  }

  async updateStatus(id: string, dto: UpdateComplaintStatusDto) {
    const updated = await this.complaintRepo.findOneAndUpdate({
      filter: { _id: new Types.ObjectId(id) },
      update: {
        status: dto.status,
        ...(dto.resolutionNote !== undefined
          ? { resolutionNote: dto.resolutionNote }
          : {}),
        ...(dto.status === ComplaintStatus.RESOLVED ||
        dto.status === ComplaintStatus.CLOSED
          ? { resolvedAt: new Date() }
          : {}),
      },
    });
    if (!updated) throw new NotFoundException('Complaint not found');
    return updated;
  }
}
