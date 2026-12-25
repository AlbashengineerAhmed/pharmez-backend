import { Injectable } from '@nestjs/common';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { PharmacyRequestRepositoryService } from '../../DB/repository/PharmacyRequest.repository.service';
import { PrescriptionRepositoryService } from '../../DB/repository/Prescription.repository.service';
import { ComplaintRepositoryService } from '../../DB/repository/Complaint.repository.service';
import { TicketRepositoryService } from '../../DB/repository/Ticket.repository.service';
import { ChatRepositoryService } from '../../DB/repository/Chat.repository.service';
import { PharmacyRequestStatus } from '../../DB/model/PharmacyRequest.model';
import { ComplaintStatus } from '../../DB/model/Complaint.model';
import { TicketStatus } from '../../DB/model/Ticket.model';
import { ReportsService } from '../reports/reports.service';
import { PharmacyRequestsService } from '../pharmacy-requests/pharmacy-requests.service';
import { PrescriptionsService } from '../prescriptions/prescriptions.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { IAuthenticatedUser } from '../../common/types';
import { ReviewPharmacyRequestDto } from '../pharmacy-requests/dto/pharmacy-request.dto';

@Injectable()
export class AdminService {
  constructor(
    private readonly userRepo: UserRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly requestRepo: PharmacyRequestRepositoryService,
    private readonly prescriptionRepo: PrescriptionRepositoryService,
    private readonly complaintRepo: ComplaintRepositoryService,
    private readonly ticketRepo: TicketRepositoryService,
    private readonly chatRepo: ChatRepositoryService,
    private readonly reportsService: ReportsService,
    private readonly pharmacyRequestsService: PharmacyRequestsService,
    private readonly prescriptionsService: PrescriptionsService,
  ) {}

  async getDashboardOverview() {
    const [
      platformReport,
      totalPharmacies,
      pendingPharmacyRequests,
      totalPrescriptions,
      openComplaints,
      openTickets,
      flaggedChats,
    ] = await Promise.all([
      this.reportsService.getPlatformReport(),
      this.pharmacyRepo.countDocuments({ isDeleted: { $ne: true } }),
      this.requestRepo.countDocuments({
        status: PharmacyRequestStatus.PENDING,
      }),
      this.prescriptionRepo.countDocuments({}),
      this.complaintRepo.countDocuments({
        status: { $in: [ComplaintStatus.OPEN, ComplaintStatus.ASSIGNED] },
      }),
      this.ticketRepo.countDocuments({
        status: { $in: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS] },
      }),
      this.chatRepo.countDocuments({ isFlagged: true }),
    ]);

    return {
      ...platformReport,
      totalPharmacies,
      pendingPharmacyRequests,
      totalPrescriptions,
      openComplaints,
      openTickets,
      flaggedChats,
    };
  }

  listPharmacyRequests(
    actor: IAuthenticatedUser,
    query: PaginationQueryDto & { status?: PharmacyRequestStatus },
  ) {
    return this.pharmacyRequestsService.adminList(query, actor);
  }

  reviewPharmacyRequest(
    actor: IAuthenticatedUser,
    requestId: string,
    dto: ReviewPharmacyRequestDto,
  ) {
    return this.pharmacyRequestsService.adminReview(actor, requestId, dto);
  }

  listPrescriptions(actor: IAuthenticatedUser, query: PaginationQueryDto) {
    return this.prescriptionsService.list(actor, query);
  }
}
