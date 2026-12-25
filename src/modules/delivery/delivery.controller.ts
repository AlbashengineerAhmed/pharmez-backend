import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { DeliveryTaskStatus } from '../../DB/model/DeliveryTask.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AssignDeliveryTaskDto,
  CompleteDeliveryDto,
  FailDeliveryDto,
  RegisterDeliveryAgentDto,
  UpdateDeliveryAvailabilityDto,
} from './dto/delivery.dto';
import { DeliveryService } from './delivery.service';

@ApiTags('Delivery')
@Controller('delivery')
export class DeliveryController {
  constructor(private readonly deliveryService: DeliveryService) {}

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: register user as delivery courier' })
  @Post('agents')
  registerAgent(@Body() dto: RegisterDeliveryAgentDto) {
    return this.deliveryService.registerAgent(dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN, RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST])
  @ApiOperation({ summary: 'List registered delivery agents' })
  @Get('agents')
  listAgents(@Query() query: PaginationQueryDto) {
    return this.deliveryService.listAgents(query);
  }

  @Auth([RoleSlug.DELIVERY_AGENT])
  @ApiOperation({ summary: 'Courier: get own delivery agent profile' })
  @Get('agents/me')
  getMyProfile(@User() actor: IAuthenticatedUser) {
    return this.deliveryService.getMyAgentProfile(actor);
  }

  @Auth([RoleSlug.DELIVERY_AGENT])
  @ApiOperation({ summary: 'Courier: update online availability status' })
  @Patch('agents/me/availability')
  toggleAvailability(
    @User() actor: IAuthenticatedUser,
    @Body() dto: UpdateDeliveryAvailabilityDto,
  ) {
    return this.deliveryService.toggleAvailability(actor, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: update delivery agent account status' })
  @Patch('agents/:agentId/status')
  adminUpdateAgentStatus(
    @Param('agentId') agentId: string,
    @Body('status') status: string,
  ) {
    return this.deliveryService.adminUpdateAgentStatus(agentId, status);
  }

  @Auth([RoleSlug.PHARMACY_OWNER, RoleSlug.PHARMACIST, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Assign delivery courier task to ready order' })
  @Post('tasks')
  assignTask(
    @User() actor: IAuthenticatedUser,
    @Body() dto: AssignDeliveryTaskDto,
  ) {
    return this.deliveryService.assignTask(actor, dto);
  }

  @Auth([
    RoleSlug.DELIVERY_AGENT,
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
    RoleSlug.SUPER_ADMIN,
  ])
  @ApiOperation({ summary: 'List assigned delivery tasks (couriers see only own tasks)' })
  @Get('tasks')
  listTasks(
    @User() actor: IAuthenticatedUser,
    @Query()
    query: PaginationQueryDto & {
      status?: DeliveryTaskStatus;
      historyOnly?: boolean;
    },
  ) {
    return this.deliveryService.listAssignedTasks(actor, query);
  }

  @Auth([
    RoleSlug.DELIVERY_AGENT,
    RoleSlug.PHARMACY_OWNER,
    RoleSlug.PHARMACIST,
    RoleSlug.ADMIN,
  ])
  @ApiOperation({ summary: 'Get delivery task details (strictly authorized to assigned courier)' })
  @Get('tasks/:taskId')
  getTask(
    @User() actor: IAuthenticatedUser,
    @Param('taskId') taskId: string,
  ) {
    return this.deliveryService.getTaskById(actor, taskId);
  }

  @Auth([RoleSlug.DELIVERY_AGENT])
  @ApiOperation({ summary: 'Courier: accept assigned delivery task' })
  @Patch('tasks/:taskId/accept')
  accept(
    @User() actor: IAuthenticatedUser,
    @Param('taskId') taskId: string,
  ) {
    return this.deliveryService.acceptTask(actor, taskId);
  }

  @Auth([RoleSlug.DELIVERY_AGENT])
  @ApiOperation({ summary: 'Courier: confirm pharmacy parcel pickup' })
  @Patch('tasks/:taskId/pickup')
  pickup(
    @User() actor: IAuthenticatedUser,
    @Param('taskId') taskId: string,
  ) {
    return this.deliveryService.confirmPickup(actor, taskId);
  }

  @Auth([RoleSlug.DELIVERY_AGENT])
  @ApiOperation({ summary: 'Courier: confirm customer delivery completion' })
  @Patch('tasks/:taskId/deliver')
  deliver(
    @User() actor: IAuthenticatedUser,
    @Param('taskId') taskId: string,
    @Body() dto: CompleteDeliveryDto,
  ) {
    return this.deliveryService.confirmDelivered(actor, taskId, dto);
  }

  @Auth([RoleSlug.DELIVERY_AGENT])
  @ApiOperation({ summary: 'Courier: report failed delivery attempt with reason' })
  @Patch('tasks/:taskId/fail')
  fail(
    @User() actor: IAuthenticatedUser,
    @Param('taskId') taskId: string,
    @Body() dto: FailDeliveryDto,
  ) {
    return this.deliveryService.reportFailed(actor, taskId, dto);
  }

  @Auth([RoleSlug.DELIVERY_AGENT, RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Get courier or fleet delivery performance stats' })
  @Get('performance')
  performance(@User() actor: IAuthenticatedUser) {
    return this.deliveryService.getPerformanceReport(actor);
  }
}
