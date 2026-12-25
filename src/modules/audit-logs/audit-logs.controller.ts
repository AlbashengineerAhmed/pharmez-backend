import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { RoleSlug } from '../../common/types';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { AuditLogsService } from './audit-logs.service';

@ApiTags('Audit Logs')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'List paginated immutable security & domain audit logs' })
  @Get()
  list(
    @Query()
    query: PaginationQueryDto & {
      resource?: string;
      pharmacyId?: string;
      actorId?: string;
    },
  ) {
    return this.auditLogsService.list(query);
  }
}
