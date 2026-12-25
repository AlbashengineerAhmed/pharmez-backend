import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditLogRepositoryService } from '../../DB/repository/AuditLog.repository.service';
import { HashSecurity } from '../../common/security/hash.security';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

@Injectable()
export class AuditLogsService {
  constructor(
    private readonly auditLogRepo: AuditLogRepositoryService,
    private readonly hashSecurity: HashSecurity,
  ) {}

  async log(params: {
    actorId?: string;
    actorRole?: string;
    action: string;
    resource: string;
    resourceId?: string;
    pharmacyId?: string;
    metadata?: Record<string, unknown>;
    ipAddress?: string;
  }): Promise<void> {
    const safeMetadata = (this.hashSecurity.redactSensitive(
      params.metadata ?? {},
    ) || {}) as Record<string, unknown>;

    await this.auditLogRepo.create({
      actorId:
        params.actorId && Types.ObjectId.isValid(params.actorId)
          ? new Types.ObjectId(params.actorId)
          : undefined,
      actorRole: params.actorRole || 'system',
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId,
      pharmacyId:
        params.pharmacyId && Types.ObjectId.isValid(params.pharmacyId)
          ? new Types.ObjectId(params.pharmacyId)
          : undefined,
      metadata: safeMetadata,
      ipAddress: params.ipAddress,
    });
  }

  async list(
    query: PaginationQueryDto & {
      resource?: string;
      pharmacyId?: string;
      actorId?: string;
    },
  ) {
    const filter: Record<string, unknown> = {};
    if (query.resource) filter.resource = query.resource;
    if (query.pharmacyId && Types.ObjectId.isValid(query.pharmacyId)) {
      filter.pharmacyId = new Types.ObjectId(query.pharmacyId);
    }
    if (query.actorId && Types.ObjectId.isValid(query.actorId)) {
      filter.actorId = new Types.ObjectId(query.actorId);
    }
    if (query.search) {
      filter.$or = [
        { action: { $regex: query.search, $options: 'i' } },
        { resource: { $regex: query.search, $options: 'i' } },
      ];
    }

    return this.auditLogRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit,
      sort: { createdAt: -1 },
    });
  }
}
