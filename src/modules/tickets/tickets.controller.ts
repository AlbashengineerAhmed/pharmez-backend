import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TicketStatus } from '../../DB/model/Ticket.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AddTicketReplyDto,
  CreateTicketDto,
  UpdateTicketDto,
} from './dto/ticket.dto';
import { TicketsService } from './tickets.service';

@ApiTags('Tickets')
@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Auth()
  @ApiOperation({ summary: 'Open support ticket' })
  @Post()
  create(@User() actor: IAuthenticatedUser, @Body() dto: CreateTicketDto) {
    return this.ticketsService.create(actor, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'List support tickets' })
  @Get()
  list(
    @User() actor: IAuthenticatedUser,
    @Query() query: PaginationQueryDto & { status?: TicketStatus },
  ) {
    return this.ticketsService.list(actor, query);
  }

  @Auth()
  @ApiOperation({ summary: 'Reply on support ticket' })
  @Post(':id/replies')
  reply(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AddTicketReplyDto,
  ) {
    return this.ticketsService.addReply(actor, id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN, RoleSlug.SUPPORT_AGENT])
  @ApiOperation({ summary: 'Support/Admin: update ticket status or priority' })
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTicketDto) {
    return this.ticketsService.updateStatusPriority(id, dto);
  }
}
