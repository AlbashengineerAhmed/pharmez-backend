import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { TestOrderRepositoryService } from '../../DB/repository/TestOrder.repository.service';
import { MedicalTestRepositoryService } from '../../DB/repository/MedicalTest.repository.service';
import { TestOrderStatus } from '../../DB/model/TestOrder.model';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CreateTestOrderDto,
  UpdateTestOrderStatusDto,
} from './dto/test-order.dto';

@Injectable()
export class TestOrdersService {
  constructor(
    private readonly testOrderRepo: TestOrderRepositoryService,
    private readonly testRepo: MedicalTestRepositoryService,
  ) {}

  async create(actor: IAuthenticatedUser, dto: CreateTestOrderDto) {
    const testDoc = await this.testRepo.findOne({
      filter: {
        _id: new Types.ObjectId(dto.testId),
        isActive: true,
        isDeleted: { $ne: true },
      },
    });
    if (!testDoc) throw new NotFoundException('Medical test not found');

    const oid = new Types.ObjectId();
    return this.testOrderRepo.create({
      _id: oid,
      orderNumber: `TST-${new Date().getFullYear()}-${oid.toString().slice(-6).toUpperCase()}`,
      customerId: new Types.ObjectId(actor._id),
      pharmacyId: new Types.ObjectId(dto.pharmacyId),
      testId: testDoc._id,
      testNameSnapshot: testDoc.name,
      priceSnapshot: testDoc.price,
      scheduledDate: new Date(dto.scheduledDate),
      homeVisitAddress: dto.homeVisitAddress.trim(),
      status: TestOrderStatus.SCHEDULED,
    });
  }

  async list(actor: IAuthenticatedUser, query: PaginationQueryDto) {
    const filter: Record<string, unknown> = {};
    if (actor.role === RoleSlug.CUSTOMER) {
      filter.customerId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    }
    return this.testOrderRepo.paginate({
      filter,
      page: query.page,
      limit: query.limit,
    });
  }

  async updateStatus(
    actor: IAuthenticatedUser,
    id: string,
    dto: UpdateTestOrderStatusDto,
  ) {
    const order = await this.testOrderRepo.findById({ id });
    if (!order) throw new NotFoundException('Test order not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isPharmacy =
      Boolean(actor.pharmacyId) &&
      order.pharmacyId.toString() === actor.pharmacyId;
    if (!isAdmin && !isPharmacy) {
      throw new ForbiddenException('Not authorized to update this test order');
    }

    return this.testOrderRepo.findOneAndUpdate({
      filter: { _id: order._id },
      update: {
        status: dto.status,
        ...(dto.resultSummary !== undefined
          ? { resultSummary: dto.resultSummary }
          : {}),
        ...(dto.resultFileKey !== undefined
          ? { resultFileKey: dto.resultFileKey }
          : {}),
      },
    });
  }
}
