import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PrescriptionRepositoryService } from '../../DB/repository/Prescription.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { PrescriptionStatus } from '../../DB/model/Prescription.model';
import { NotificationType } from '../../DB/model/Notification.model';
import { StorageService } from '../../common/service/storage.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import {
  CreatePrescriptionDto,
  ReviewPrescriptionDto,
} from './dto/prescription.dto';

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prescriptionRepo: PrescriptionRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly notificationsService: NotificationsService,
    private readonly storageService: StorageService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async create(
    actor: IAuthenticatedUser,
    dto: CreatePrescriptionDto,
    file?: Express.Multer.File,
  ) {
    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: new Types.ObjectId(dto.pharmacyId),
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      },
    });
    if (!pharmacy) {
      throw new NotFoundException('Selected active pharmacy not found');
    }

    let fileKey = dto.fileKey;
    let fileMimeType = 'application/pdf';
    let fileSize = 0;

    if (file) {
      const saved = await this.storageService.saveFile({
        file,
        folder: 'prescriptions',
        visibility: 'private',
        imagesOnly: false,
      });
      fileKey = saved.key;
      fileMimeType = saved.mimeType;
      fileSize = saved.size;
    } else if (!fileKey) {
      throw new BadRequestException(
        'Prescription file upload or private fileKey is required',
      );
    }

    const rx = await this.prescriptionRepo.create({
      customerId: new Types.ObjectId(actor._id),
      pharmacyId: pharmacy._id,
      fileKey,
      fileMimeType,
      fileSize,
      patientNotes: dto.patientNotes ?? '',
      status: PrescriptionStatus.UPLOADED,
      reviewHistory: [
        {
          status: PrescriptionStatus.UPLOADED,
          note: 'Uploaded securely by patient',
          createdAt: new Date(),
        },
      ],
    });

    await this.notificationsService.createAndEmit({
      recipientId: pharmacy.ownerId,
      pharmacyId: pharmacy._id,
      type: NotificationType.PRESCRIPTION,
      title: 'New Prescription Uploaded',
      body: 'A patient uploaded a new prescription awaiting pharmacist verification.',
      href: '/pharmacy/prescriptions',
      referenceId: rx._id.toString(),
    });

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId: pharmacy._id.toString(),
      action: 'PRESCRIPTION_UPLOADED',
      resource: 'prescriptions',
      resourceId: rx._id.toString(),
    });

    return rx;
  }

  async list(
    actor: IAuthenticatedUser,
    query: PaginationQueryDto & { status?: PrescriptionStatus },
  ) {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;

    if (actor.role === RoleSlug.CUSTOMER) {
      filter.customerId = new Types.ObjectId(actor._id);
    } else if (
      actor.role === RoleSlug.PHARMACY_OWNER ||
      actor.role === RoleSlug.PHARMACIST
    ) {
      if (!actor.pharmacyId) {
        throw new ForbiddenException('Missing pharmacy tenant');
      }
      filter.pharmacyId = new Types.ObjectId(actor.pharmacyId);
    } else if (
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'Not authorized to view prescription documents',
      );
    }

    return this.prescriptionRepo.paginate({
      filter,
      populate: [
        { path: 'customerId', select: 'name' },
        { path: 'pharmacyId', select: 'name nameAr slug' },
      ],
      page: query.page,
      limit: query.limit,
    });
  }

  async getSignedDownloadUrl(actor: IAuthenticatedUser, prescriptionId: string) {
    const rx = await this.findAuthorizedPrescription(actor, prescriptionId);
    const url = this.storageService.generateSignedUrl(rx.fileKey, actor._id, 180);

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId: rx.pharmacyId.toString(),
      action: 'PRESCRIPTION_SIGNED_URL_ISSUED',
      resource: 'prescriptions',
      resourceId: rx._id.toString(),
    });

    return { url, expiresInSeconds: 180 };
  }

  async review(
    actor: IAuthenticatedUser,
    prescriptionId: string,
    dto: ReviewPrescriptionDto,
  ) {
    const rx = await this.findAuthorizedPrescription(actor, prescriptionId);
    if (actor.role === RoleSlug.CUSTOMER) {
      throw new ForbiddenException(
        'Only qualified pharmacy staff or administrators can review prescriptions',
      );
    }

    const updated = await this.prescriptionRepo.findOneAndUpdate({
      filter: { _id: rx._id },
      update: {
        status: dto.status,
        reviewedBy: new Types.ObjectId(actor._id),
        reviewedAt: new Date(),
        reviewNotes: dto.reviewNotes ?? '',
        $push: {
          reviewHistory: {
            status: dto.status,
            note: dto.reviewNotes ?? '',
            reviewedBy: new Types.ObjectId(actor._id),
            createdAt: new Date(),
          },
        },
      },
    });

    await this.notificationsService.createAndEmit({
      recipientId: rx.customerId,
      type: NotificationType.PRESCRIPTION,
      title: `Prescription ${dto.status.toUpperCase()}`,
      body: dto.reviewNotes || `Your prescription status is now ${dto.status}.`,
      href: '/prescriptions',
      referenceId: rx._id.toString(),
    });

    await this.auditLogsService.log({
      actorId: actor._id,
      actorRole: actor.role,
      pharmacyId: rx.pharmacyId.toString(),
      action: 'PRESCRIPTION_REVIEWED',
      resource: 'prescriptions',
      resourceId: rx._id.toString(),
      metadata: { status: dto.status },
    });

    return updated;
  }

  async findAuthorizedPrescription(
    actor: IAuthenticatedUser,
    prescriptionId: string,
  ) {
    const rx = await this.prescriptionRepo.findById({ id: prescriptionId });
    if (!rx) throw new NotFoundException('Prescription not found');

    const isAdmin =
      actor.role === RoleSlug.ADMIN || actor.role === RoleSlug.SUPER_ADMIN;
    const isOwnerCustomer = rx.customerId.toString() === actor._id;
    const isAssignedPharmacyStaff =
      (actor.role === RoleSlug.PHARMACIST ||
        actor.role === RoleSlug.PHARMACY_OWNER) &&
      Boolean(actor.pharmacyId) &&
      rx.pharmacyId.toString() === actor.pharmacyId;

    if (!isAdmin && !isOwnerCustomer && !isAssignedPharmacyStaff) {
      throw new ForbiddenException(
        'Least-privilege violation: access restricted to owning patient and assigned pharmacy staff',
      );
    }

    return rx;
  }
}
