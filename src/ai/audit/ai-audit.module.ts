import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiAuditLog, AiAuditLogSchema } from '../schemas';
import { AiAuditService } from './ai-audit.service';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiAuditLog.name, schema: AiAuditLogSchema },
    ]),
  ],
  providers: [AiAuditService],
  exports: [AiAuditService],
})
export class AiAuditModule {}
