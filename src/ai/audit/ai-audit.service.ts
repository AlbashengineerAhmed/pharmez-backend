import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AiAuditLog, AiAuditLogDocument } from '../schemas';

@Injectable()
export class AiAuditService {
  constructor(
    @InjectModel(AiAuditLog.name)
    private readonly auditModel: Model<AiAuditLogDocument>,
  ) {}

  async log(params: {
    userId: string;
    action: string;
    resourceType: string;
    resourceId?: string;
    result: 'allowed' | 'denied' | 'failed' | 'completed';
    correlationId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.auditModel.create({
        userId: new Types.ObjectId(params.userId),
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId ?? '',
        result: params.result,
        correlationId: params.correlationId ?? '',
        metadata: params.metadata ?? {},
      });
    } catch {
      // Never block primary business flow on audit persistence failure
    }
  }
}
