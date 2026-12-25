import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import slugify from 'slugify';
import { TransactionService } from '../../DB/transaction.service';
import { PharmacyRequestRepositoryService } from '../../DB/repository/PharmacyRequest.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { PharmacyStaffRepositoryService } from '../../DB/repository/PharmacyStaff.repository.service';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { RoleRepositoryService } from '../../DB/repository/Role.repository.service';
import { PharmacyRequestStatus } from '../../DB/model/PharmacyRequest.model';
import {
  PharmacyStaffRole,
  PharmacyStaffStatus,
} from '../../DB/model/PharmacyStaff.model';
import { NotificationType } from '../../DB/model/Notification.model';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../../common/service/storage.service';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  CreatePharmacyRequestDto,
  ReviewPharmacyRequestDto,
} from './dto/pharmacy-request.dto';

@Injectable()
export class PharmacyRequestsService {
  constructor(
    private readonly requestRepo: PharmacyRequestRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly staffRepo: PharmacyStaffRepositoryService,
    private readonly userRepo: UserRepositoryService,
    private readonly roleRepo: RoleRepositoryService,
    private readonly notificationsService: NotificationsService,
    private readonly transactionService: TransactionService,
    private readonly storageService: StorageService,
    private readonly auditLogsService: AuditLogsService,
  ) { }

  async submit(actor: IAuthenticatedUser, dto: CreatePharmacyRequestDto) {
    const duplicate = await this.pharmacyRepo.findOne({
      filter: { licenseNumber: dto.licenseNumber.trim(), isDeleted: { $ne: true } },
    });
    if (duplicate) {
      throw new ConflictException('A pharmacy with this license number already exists');
    }

    return this.requestRepo.create({
      applicantId: new Types.ObjectId(actor._id),
      pharmacyName: dto.pharmacyName.trim(),
      pharmacyNameAr: dto.pharmacyNameAr?.trim() ?? '',
      licenseNumber: dto.licenseNumber.trim(),
      licenseDocumentKey: dto.licenseDocumentKey.trim(),
      phone: dto.phone.trim(),
      address: dto.address.trim(),
      city: dto.city.trim(),
      governorate: dto.governorate.trim(),
      location: {
        type: 'Point',
        coordinates: [dto.longitude ?? 31.2357, dto.latitude ?? 30.0444],
      },
      status: PharmacyRequestStatus.PENDING,
    });
  }

  async listMyRequests(actor: IAuthenticatedUser) {
    return this.requestRepo.find({
      filter: { applicantId: new Types.ObjectId(actor._id) },
      sort: { createdAt: -1 },
    });
  }

  async adminList(
    query: PaginationQueryDto & { status?: PharmacyRequestStatus },
    actor: IAuthenticatedUser,
  ) {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.search) {
      filter.$or = [
        { pharmacyName: { $regex: query.search, $options: 'i' } },
        { licenseNumber: { $regex: query.search, $options: 'i' } },
      ];
    }

    const result = await this.requestRepo.paginate({
      filter,
      populate: { path: 'applicantId', select: 'name email phone' },
      page: query.page,
      limit: query.limit,
    });

    const items = result.items.map((req) => {
      const plain = req.toObject() as unknown as Record<string, unknown>;
      return {
        ...plain,
        licenseDownloadUrl: this.storageService.generateSignedUrl(
          req.licenseDocumentKey,
          actor._id,
          300,
        ),
      };
    });

    return { items, meta: result.meta };
  }

  async adminReview(
    actor: IAuthenticatedUser,
    requestId: string,
    dto: ReviewPharmacyRequestDto,
  ) {
    const requestDoc = await this.requestRepo.findById({ id: requestId });
    if (!requestDoc) throw new NotFoundException('Pharmacy request not found');
    if (requestDoc.status !== PharmacyRequestStatus.PENDING &&
      requestDoc.status !== PharmacyRequestStatus.UNDER_REVIEW) {
      throw new BadRequestException('Request has already been reviewed');
    }

    if (dto.decision === PharmacyRequestStatus.REJECTED) {
      const rejected = await this.requestRepo.findOneAndUpdate({
        filter: { _id: requestDoc._id },
        update: {
          status: PharmacyRequestStatus.REJECTED,
          reviewNotes: dto.reviewNotes ?? 'Application rejected during compliance review',
          reviewedBy: new Types.ObjectId(actor._id),
          reviewedAt: new Date(),
        },
      });

      await this.notificationsService.createAndEmit({
        recipientId: requestDoc.applicantId,
        type: NotificationType.SYSTEM,
        title: 'Pharmacy Application Update',
        body: `Your pharmacy registration "${requestDoc.pharmacyName}" was rejected.`,
      });

      await this.auditLogsService.log({
        actorId: actor._id,
        actorRole: actor.role,
        action: 'PHARMACY_REQUEST_REJECTED',
        resource: 'pharmacyrequests',
        resourceId: requestId,
        metadata: { notes: dto.reviewNotes },
      });

      return rejected;
    }

    // Approve & provision tenant cleanly
    let createdNotification: Awaited<
      ReturnType<NotificationsService['createAndEmit']>
    > = null;

    const result = await this.transactionService.runInTransaction(
      async (session) => {
        const slugBase = slugify(requestDoc.pharmacyName, {
          lower: true,
          strict: true,
        });
        const slug = `${slugBase}-${requestDoc._id.toString().slice(-4)}`;

        const pharmacy = await this.pharmacyRepo.create(
          {
            name: requestDoc.pharmacyName,
            nameAr: requestDoc.pharmacyNameAr,
            slug,
            ownerId: requestDoc.applicantId,
            licenseNumber: requestDoc.licenseNumber,
            licenseDocumentKey: requestDoc.licenseDocumentKey,
            phone: requestDoc.phone,
            address: requestDoc.address,
            city: requestDoc.city,
            governorate: requestDoc.governorate,
            location: requestDoc.location,
            isApproved: true,
            isActive: true,
            isOpen: true,
          },
          session,
        );

        await this.staffRepo.create(
          {
            pharmacyId: pharmacy._id,
            userId: requestDoc.applicantId,
            staffRole: PharmacyStaffRole.OWNER,
            permissions: [
              'pharmacy:manage',
              'staff:manage',
              'inventory:write',
              'orders:manage',
              'prescriptions:review',
              'reports:read',
            ],
            status: PharmacyStaffStatus.ACTIVE,
            invitedBy: new Types.ObjectId(actor._id),
          },
          session,
        );

        const ownerRole = await this.roleRepo.findOne({
          filter: { slug: RoleSlug.PHARMACY_OWNER, isDeleted: { $ne: true } },
          session,
        });

        await this.userRepo.updateOne({
          filter: { _id: requestDoc.applicantId },
          update: {
            role: RoleSlug.PHARMACY_OWNER,
            ...(ownerRole ? { roleId: ownerRole._id } : {}),
            pharmacyId: pharmacy._id,
          },
          session,
        });

        const approved = await this.requestRepo.findOneAndUpdate({
          filter: { _id: requestDoc._id },
          update: {
            status: PharmacyRequestStatus.APPROVED,
            reviewNotes: dto.reviewNotes ?? 'Approved and activated',
            reviewedBy: new Types.ObjectId(actor._id),
            reviewedAt: new Date(),
            approvedPharmacyId: pharmacy._id,
          },
          session,
        });

        createdNotification = await this.notificationsService.createAndEmit(
          {
            recipientId: requestDoc.applicantId,
            pharmacyId: pharmacy._id,
            type: NotificationType.SYSTEM,
            title: 'Pharmacy Application Approved',
            body: `${pharmacy.name} has been approved and is now live on Pharmez.`,
            href: '/pharmacy/dashboard',
          },
          { session, deferEmit: true },
        );

        await this.auditLogsService.log({
          actorId: actor._id,
          actorRole: actor.role,
          pharmacyId: pharmacy._id.toString(),
          action: 'PHARMACY_REQUEST_APPROVED',
          resource: 'pharmacyrequests',
          resourceId: requestId,
        });

        return { request: approved, pharmacy };
      });

    if (createdNotification) {
      this.notificationsService.emitPersisted(createdNotification);
    }

    return result;
  }
}
