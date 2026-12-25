import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { DeliveryAgentRepositoryService } from '../../DB/repository/DeliveryAgent.repository.service';
import { DeliveryTaskRepositoryService } from '../../DB/repository/DeliveryTask.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { RoleRepositoryService } from '../../DB/repository/Role.repository.service';
import { DeliveryAgentStatus } from '../../DB/model/DeliveryAgent.model';
import { DeliveryTaskStatus } from '../../DB/model/DeliveryTask.model';
import {
  OrderPaymentMethod,
  OrderPaymentStatus,
  OrderStatus,
} from '../../DB/model/Order.model';
import { OrderStatusHistoryService } from '../order-status-history/order-status-history.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  AssignDeliveryTaskDto,
  CompleteDeliveryDto,
  FailDeliveryDto,
  RegisterDeliveryAgentDto,
  UpdateDeliveryAvailabilityDto,
} from './dto/delivery.dto';

@Injectable()
export class DeliveryService {
  constructor(
    private readonly agentRepo: DeliveryAgentRepositoryService,
    private readonly taskRepo: DeliveryTaskRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly userRepo: UserRepositoryService,
    private readonly roleRepo: RoleRepositoryService,
    private readonly historyService: OrderStatusHistoryService,
    private readonly auditLogsService: AuditLogsService,
  ) { }

  async registerAgent(dto: RegisterDeliveryAgentDto) {
    const user = await this.userRepo.findById({ id: dto.userId });
    if (!user || user.isDeleted) throw new NotFoundException('User not found');

    const exists = await this.agentRepo.findOne({
      filter: { userId: user._id },
    });
    if (exists) throw new ConflictException('User already has a delivery profile');

    const roleDoc = await this.roleRepo.findOne({
      filter: { slug: RoleSlug.DELIVERY_AGENT, isDeleted: { $ne: true } },
    });

    await this.userRepo.updateOne({
      filter: { _id: user._id },
      update: {
        role: RoleSlug.DELIVERY_AGENT,
        ...(roleDoc ? { roleId: roleDoc._id } : {}),
      },
    });

    return this.agentRepo.create({
      userId: user._id,
      vehicleType: dto.vehicleType ?? 'motorcycle',
      licensePlate: dto.licensePlate,
      isAvailable: true,
      status: DeliveryAgentStatus.ACTIVE,
    });
  }

  async listAgents(query: PaginationQueryDto) {
    return this.agentRepo.paginate({
      filter: {},
      populate: { path: 'userId', select: 'name email phone status' },
      page: query.page,
      limit: query.limit,
    });
  }

  async getMyAgentProfile(actor: IAuthenticatedUser) {
    const profile = await this.agentRepo.findOne({
      filter: { userId: new Types.ObjectId(actor._id) },
      populate: { path: 'userId', select: 'name email phone status' },
    });
    if (!profile) throw new NotFoundException('Delivery agent profile not found');
    return profile;
  }

  async adminUpdateAgentStatus(agentId: string, status: string) {
    const allowed = [
      DeliveryAgentStatus.ACTIVE,
      DeliveryAgentStatus.OFFLINE,
      DeliveryAgentStatus.SUSPENDED,
    ];
    if (!allowed.includes(status as DeliveryAgentStatus)) {
      throw new BadRequestException('Invalid delivery agent status');
    }
    const updated = await this.agentRepo.findOneAndUpdate({
      filter: {
        $or: [
          { _id: Types.ObjectId.isValid(agentId) ? new Types.ObjectId(agentId) : undefined },
          { userId: Types.ObjectId.isValid(agentId) ? new Types.ObjectId(agentId) : undefined },
        ].filter((c) => Boolean(c._id || c.userId)),
      },
      update: { status: status as DeliveryAgentStatus },
      populate: { path: 'userId', select: 'name email phone status' },
    });
    if (!updated) throw new NotFoundException('Delivery agent profile not found');
    return updated;
  }

  async toggleAvailability(
    actor: IAuthenticatedUser,
    dto: UpdateDeliveryAvailabilityDto,
  ) {
    const updated = await this.agentRepo.findOneAndUpdate({
      filter: { userId: new Types.ObjectId(actor._id) },
      update: {
        isAvailable: dto.isAvailable,
        status: dto.isAvailable
          ? DeliveryAgentStatus.ACTIVE
          : DeliveryAgentStatus.OFFLINE,
      },
    });
    if (!updated) throw new NotFoundException('Delivery agent profile not found');
    return updated;
  }

  async assignTask(actor: IAuthenticatedUser, dto: AssignDeliveryTaskDto) {
    const [order, agentProfile] = await Promise.all([
      this.orderRepo.findById({ id: dto.orderId }),
      this.agentRepo.findOne({
        filter: { userId: new Types.ObjectId(dto.deliveryAgentId) },
      }),
    ]);

    if (!order || order.isDeleted) throw new NotFoundException('Order not found');
    if (!agentProfile) throw new NotFoundException('Delivery agent profile not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    if (!isAdmin && actor.pharmacyId !== order.pharmacyId.toString()) {
      throw new ForbiddenException(
        'Cannot assign delivery for another pharmacy order',
      );
    }

    const existingTask = await this.taskRepo.findOne({
      filter: { orderId: order._id },
    });
    if (existingTask) {
      throw new ConflictException('Order already has an assigned delivery task');
    }

    const pharmacy = await this.pharmacyRepo.findById({
      id: order.pharmacyId.toString(),
    });

    const pickupAddress = pharmacy
      ? `${pharmacy.address}, ${pharmacy.city}, ${pharmacy.governorate}`
      : order.pharmacyNameSnapshot;
    const dropoffAddress = `${order.deliveryAddress.building} ${order.deliveryAddress.street}, ${order.deliveryAddress.city}, ${order.deliveryAddress.governorate}`;

    const task = await this.taskRepo.create({
      orderId: order._id,
      pharmacyId: order.pharmacyId,
      deliveryAgentId: agentProfile.userId,
      customerId: order.customerId,
      status: DeliveryTaskStatus.ASSIGNED,
      pickupAddress,
      dropoffAddress,
      assignedAt: new Date(),
    });

    await Promise.all([
      this.orderRepo.updateOne({
        filter: { _id: order._id },
        update: { deliveryAgentId: agentProfile.userId },
      }),
      this.agentRepo.updateOne({
        filter: { _id: agentProfile._id },
        update: { $inc: { activeTasksCount: 1 } },
      }),
    ]);

    return task;
  }

  async listAssignedTasks(
    actor: IAuthenticatedUser,
    query: PaginationQueryDto & { status?: DeliveryTaskStatus; historyOnly?: boolean },
  ) {
    const filter: Record<string, unknown> = {};
    if (actor.role === RoleSlug.DELIVERY_AGENT) {
      filter.deliveryAgentId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    }

    const isHistoryOnly =
      query.historyOnly === true || String(query.historyOnly) === 'true';
    if (query.status) {
      filter.status = query.status;
    } else if (isHistoryOnly) {
      filter.status = {
        $in: [DeliveryTaskStatus.DELIVERED, DeliveryTaskStatus.FAILED],
      };
    }

    return this.taskRepo.paginate({
      filter,
      populate: [
        { path: 'orderId', select: 'orderNumber totalAmount paymentMethod status items' },
        { path: 'pharmacyId', select: 'name nameAr address phone' },
        { path: 'customerId', select: 'name phone' },
      ],
      page: query.page,
      limit: query.limit,
    });
  }

  async getTaskById(actor: IAuthenticatedUser, taskId: string) {
    const task = await this.assertTaskAuthorization(actor, taskId);
    return task;
  }

  async acceptTask(actor: IAuthenticatedUser, taskId: string) {
    const task = await this.assertTaskAuthorization(actor, taskId);
    if (task.status !== DeliveryTaskStatus.ASSIGNED) {
      throw new BadRequestException('Only assigned tasks can be accepted');
    }
    return this.taskRepo.findOneAndUpdate({
      filter: { _id: task._id },
      update: { status: DeliveryTaskStatus.ACCEPTED, acceptedAt: new Date() },
    });
  }

  async confirmPickup(actor: IAuthenticatedUser, taskId: string) {
    const task = await this.assertTaskAuthorization(actor, taskId);
    if (
      task.status !== DeliveryTaskStatus.ASSIGNED &&
      task.status !== DeliveryTaskStatus.ACCEPTED
    ) {
      throw new BadRequestException('Task is not ready for pickup confirmation');
    }

    const updated = await this.taskRepo.findOneAndUpdate({
      filter: { _id: task._id },
      update: {
        status: DeliveryTaskStatus.IN_TRANSIT,
        pickedUpAt: new Date(),
      },
    });

    const orderIdStr =
      task.orderId && typeof task.orderId === 'object' && '_id' in task.orderId
        ? String((task.orderId as { _id: Types.ObjectId })._id)
        : String(task.orderId);
    const order = await this.orderRepo.findById({ id: orderIdStr });
    if (order) {
      await this.orderRepo.updateOne({
        filter: { _id: order._id },
        update: { status: OrderStatus.OUT_FOR_DELIVERY },
      });
      await this.historyService.record({
        orderId: order._id,
        pharmacyId: order.pharmacyId,
        fromStatus: order.status,
        toStatus: OrderStatus.OUT_FOR_DELIVERY,
        note: 'Courier confirmed pickup and is out for delivery',
        changedBy: actor._id,
        changedByRole: actor.role,
      });
    }

    return updated;
  }

  async confirmDelivered(
    actor: IAuthenticatedUser,
    taskId: string,
    dto: CompleteDeliveryDto,
  ) {
    const task = await this.assertTaskAuthorization(actor, taskId);
    if (
      task.status === DeliveryTaskStatus.DELIVERED ||
      task.status === DeliveryTaskStatus.FAILED
    ) {
      throw new BadRequestException('Delivery task already finalized');
    }

    const updated = await this.taskRepo.findOneAndUpdate({
      filter: { _id: task._id },
      update: {
        status: DeliveryTaskStatus.DELIVERED,
        deliveredAt: new Date(),
        proofNotes: dto.proofNotes ?? '',
      },
    });

    const orderIdStr =
      task.orderId && typeof task.orderId === 'object' && '_id' in task.orderId
        ? String((task.orderId as { _id: Types.ObjectId })._id)
        : String(task.orderId);
    const order = await this.orderRepo.findById({ id: orderIdStr });
    if (order) {
      const paymentStatus =
        order.paymentMethod === OrderPaymentMethod.CASH_ON_DELIVERY
          ? OrderPaymentStatus.PAID
          : order.paymentStatus;

      await this.orderRepo.updateOne({
        filter: { _id: order._id },
        update: { status: OrderStatus.DELIVERED, paymentStatus },
      });
      await this.historyService.record({
        orderId: order._id,
        pharmacyId: order.pharmacyId,
        fromStatus: order.status,
        toStatus: OrderStatus.DELIVERED,
        note: dto.proofNotes || 'Order delivered by courier',
        changedBy: actor._id,
        changedByRole: actor.role,
      });
    }

    await this.agentRepo.updateOne({
      filter: { userId: task.deliveryAgentId },
      update: { $inc: { activeTasksCount: -1, completedTasksCount: 1 } },
    });

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId: task.pharmacyId.toString(),
      action: 'DELIVERY_CONFIRMED',
      resource: 'deliveryTasks',
      resourceId: task._id.toString(),
    });

    return updated;
  }

  async reportFailed(
    actor: IAuthenticatedUser,
    taskId: string,
    dto: FailDeliveryDto,
  ) {
    const task = await this.assertTaskAuthorization(actor, taskId);
    const updated = await this.taskRepo.findOneAndUpdate({
      filter: { _id: task._id },
      update: {
        status: DeliveryTaskStatus.FAILED,
        failedReason: dto.reason.trim(),
      },
    });

    await this.agentRepo.updateOne({
      filter: { userId: task.deliveryAgentId },
      update: { $inc: { activeTasksCount: -1 } },
    });

    return updated;
  }

  async getPerformanceReport(actor: IAuthenticatedUser) {
    const filter: Record<string, unknown> =
      actor.role === RoleSlug.DELIVERY_AGENT
        ? { deliveryAgentId: new Types.ObjectId(actor._id) }
        : {};

    const tasks = await this.taskRepo.find({ filter });
    const delivered = tasks.filter(
      (t) => t.status === DeliveryTaskStatus.DELIVERED,
    ).length;
    const failed = tasks.filter(
      (t) => t.status === DeliveryTaskStatus.FAILED,
    ).length;
    const active = tasks.length - delivered - failed;

    return {
      totalTasks: tasks.length,
      delivered,
      failed,
      active,
      successRatePercent:
        delivered + failed === 0
          ? 100
          : Number(((delivered / (delivered + failed)) * 100).toFixed(1)),
    };
  }

  private async assertTaskAuthorization(
    actor: IAuthenticatedUser,
    taskId: string,
  ) {
    const task = await this.taskRepo.findById({
      id: taskId,
      populate: [
        { path: 'orderId', select: 'orderNumber totalAmount deliveryAddress paymentMethod items status' },
        { path: 'pharmacyId', select: 'name nameAr address phone' },
        { path: 'customerId', select: 'name phone' },
      ],
    });
    if (!task) throw new NotFoundException('Delivery task not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isAssignedCourier = task.deliveryAgentId.toString() === actor._id;
    const phId = task.pharmacyId?._id
      ? task.pharmacyId._id.toString()
      : String(task.pharmacyId);
    const isPharmacy = Boolean(actor.pharmacyId) && phId === actor.pharmacyId;

    if (!isAdmin && !isAssignedCourier && !isPharmacy) {
      throw new ForbiddenException(
        'Delivery authorization error: couriers can only access tasks assigned to them',
      );
    }

    return task;
  }
}
