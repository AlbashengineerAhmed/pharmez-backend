import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { BroadcastNotificationDto } from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) { }

  @Auth()
  @ApiOperation({ summary: 'List paginated in-app notifications for current user' })
  @Get()
  list(@User() actor: IAuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.notificationsService.listForUser(actor, query);
  }

  @Auth()
  @ApiOperation({ summary: 'Mark single notification read' })
  @Patch(':id/read')
  markRead(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.notificationsService.markAsRead(actor, id);
  }

  @Auth()
  @ApiOperation({ summary: 'Mark all notifications read' })
  @Patch('read-all')
  markAll(@User() actor: IAuthenticatedUser) {
    return this.notificationsService.markAllAsRead(actor);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: broadcast targeted system notification' })
  @Post('broadcast')
  broadcast(@Body() dto: BroadcastNotificationDto) {
    return this.notificationsService.broadcast(dto);
  }

  // NEW: unread count endpoint
  @Auth()
  @ApiOperation({ summary: 'Get count of unread notifications for current user' })
  @Get('unread-count')
  unreadCount(@User() actor: IAuthenticatedUser) {
    return this.notificationsService.countUnreadForUser(actor);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: inspect notification outbox status metrics' })
  @Get('outbox/stats')
  outboxStats() {
    return this.notificationsService.getOutboxStats();
  }
}
