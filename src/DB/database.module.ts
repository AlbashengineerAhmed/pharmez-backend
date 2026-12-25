import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './model/User.model';
import { Role, RoleSchema } from './model/Role.model';
import { Privilege, PrivilegeSchema } from './model/Privilege.model';
import { RefreshToken, RefreshTokenSchema } from './model/RefreshToken.model';
import { OtpCode, OtpCodeSchema } from './model/OtpCode.model';
import { Address, AddressSchema } from './model/Address.model';
import { AuditLog, AuditLogSchema } from './model/AuditLog.model';
import { Pharmacy, PharmacySchema } from './model/Pharmacy.model';
import {
  PharmacyRequest,
  PharmacyRequestSchema,
} from './model/PharmacyRequest.model';
import { PharmacyStaff, PharmacyStaffSchema } from './model/PharmacyStaff.model';
import { Category, CategorySchema } from './model/Category.model';
import { Brand, BrandSchema } from './model/Brand.model';
import { Medicine, MedicineSchema } from './model/Medicine.model';
import { Inventory, InventorySchema } from './model/Inventory.model';
import {
  InventoryMovement,
  InventoryMovementSchema,
} from './model/InventoryMovement.model';
import { Cart, CartSchema } from './model/Cart.model';
import { Order, OrderSchema } from './model/Order.model';
import {
  OrderStatusHistory,
  OrderStatusHistorySchema,
} from './model/OrderStatusHistory.model';
import { Payment, PaymentSchema } from './model/Payment.model';
import { Transaction, TransactionSchema } from './model/Transaction.model';
import { Coupon, CouponSchema } from './model/Coupon.model';
import { Offer, OfferSchema } from './model/Offer.model';
import { Prescription, PrescriptionSchema } from './model/Prescription.model';
import {
  ChronicDisease,
  ChronicDiseaseSchema,
} from './model/ChronicDisease.model';
import { MedicalTest, MedicalTestSchema } from './model/MedicalTest.model';
import { TestOrder, TestOrderSchema } from './model/TestOrder.model';
import { Chat, ChatSchema } from './model/Chat.model';
import { Message, MessageSchema } from './model/Message.model';
import { Notification, NotificationSchema } from './model/Notification.model';
import {
  NotificationOutbox,
  NotificationOutboxSchema,
} from './model/NotificationOutbox.model';
import { Review, ReviewSchema } from './model/Review.model';
import { Complaint, ComplaintSchema } from './model/Complaint.model';
import { Ticket, TicketSchema } from './model/Ticket.model';
import { DeliveryAgent, DeliveryAgentSchema } from './model/DeliveryAgent.model';
import { DeliveryTask, DeliveryTaskSchema } from './model/DeliveryTask.model';
import { Setting, SettingSchema } from './model/Setting.model';
import { JobLock, JobLockSchema } from './model/JobLock.model';

import { TransactionService } from './transaction.service';
import { UserRepositoryService } from './repository/User.repository.service';
import { RoleRepositoryService } from './repository/Role.repository.service';
import { PrivilegeRepositoryService } from './repository/Privilege.repository.service';
import { RefreshTokenRepositoryService } from './repository/RefreshToken.repository.service';
import { OtpCodeRepositoryService } from './repository/OtpCode.repository.service';
import { AddressRepositoryService } from './repository/Address.repository.service';
import { AuditLogRepositoryService } from './repository/AuditLog.repository.service';
import { PharmacyRepositoryService } from './repository/Pharmacy.repository.service';
import { PharmacyRequestRepositoryService } from './repository/PharmacyRequest.repository.service';
import { PharmacyStaffRepositoryService } from './repository/PharmacyStaff.repository.service';
import { CategoryRepositoryService } from './repository/Category.repository.service';
import { BrandRepositoryService } from './repository/Brand.repository.service';
import { MedicineRepositoryService } from './repository/Medicine.repository.service';
import { InventoryRepositoryService } from './repository/Inventory.repository.service';
import { InventoryMovementRepositoryService } from './repository/InventoryMovement.repository.service';
import { CartRepositoryService } from './repository/Cart.repository.service';
import { OrderRepositoryService } from './repository/Order.repository.service';
import { OrderStatusHistoryRepositoryService } from './repository/OrderStatusHistory.repository.service';
import { PaymentRepositoryService } from './repository/Payment.repository.service';
import { TransactionRepositoryService } from './repository/Transaction.repository.service';
import { CouponRepositoryService } from './repository/Coupon.repository.service';
import { OfferRepositoryService } from './repository/Offer.repository.service';
import { PrescriptionRepositoryService } from './repository/Prescription.repository.service';
import { ChronicDiseaseRepositoryService } from './repository/ChronicDisease.repository.service';
import { MedicalTestRepositoryService } from './repository/MedicalTest.repository.service';
import { TestOrderRepositoryService } from './repository/TestOrder.repository.service';
import { ChatRepositoryService } from './repository/Chat.repository.service';
import { MessageRepositoryService } from './repository/Message.repository.service';
import { NotificationRepositoryService } from './repository/Notification.repository.service';
import { NotificationOutboxRepositoryService } from './repository/NotificationOutbox.repository.service';
import { ReviewRepositoryService } from './repository/Review.repository.service';
import { ComplaintRepositoryService } from './repository/Complaint.repository.service';
import { TicketRepositoryService } from './repository/Ticket.repository.service';
import { DeliveryAgentRepositoryService } from './repository/DeliveryAgent.repository.service';
import { DeliveryTaskRepositoryService } from './repository/DeliveryTask.repository.service';
import { SettingRepositoryService } from './repository/Setting.repository.service';
import { JobLockRepositoryService } from './repository/JobLock.repository.service';

const REPOSITORIES = [
  TransactionService,
  UserRepositoryService,
  RoleRepositoryService,
  PrivilegeRepositoryService,
  RefreshTokenRepositoryService,
  OtpCodeRepositoryService,
  AddressRepositoryService,
  AuditLogRepositoryService,
  PharmacyRepositoryService,
  PharmacyRequestRepositoryService,
  PharmacyStaffRepositoryService,
  CategoryRepositoryService,
  BrandRepositoryService,
  MedicineRepositoryService,
  InventoryRepositoryService,
  InventoryMovementRepositoryService,
  CartRepositoryService,
  OrderRepositoryService,
  OrderStatusHistoryRepositoryService,
  PaymentRepositoryService,
  TransactionRepositoryService,
  CouponRepositoryService,
  OfferRepositoryService,
  PrescriptionRepositoryService,
  ChronicDiseaseRepositoryService,
  MedicalTestRepositoryService,
  TestOrderRepositoryService,
  ChatRepositoryService,
  MessageRepositoryService,
  NotificationRepositoryService,
  NotificationOutboxRepositoryService,
  ReviewRepositoryService,
  ComplaintRepositoryService,
  TicketRepositoryService,
  DeliveryAgentRepositoryService,
  DeliveryTaskRepositoryService,
  SettingRepositoryService,
  JobLockRepositoryService,
];

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Role.name, schema: RoleSchema },
      { name: Privilege.name, schema: PrivilegeSchema },
      { name: RefreshToken.name, schema: RefreshTokenSchema },
      { name: OtpCode.name, schema: OtpCodeSchema },
      { name: Address.name, schema: AddressSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: Pharmacy.name, schema: PharmacySchema },
      { name: PharmacyRequest.name, schema: PharmacyRequestSchema },
      { name: PharmacyStaff.name, schema: PharmacyStaffSchema },
      { name: Category.name, schema: CategorySchema },
      { name: Brand.name, schema: BrandSchema },
      { name: Medicine.name, schema: MedicineSchema },
      { name: Inventory.name, schema: InventorySchema },
      { name: InventoryMovement.name, schema: InventoryMovementSchema },
      { name: Cart.name, schema: CartSchema },
      { name: Order.name, schema: OrderSchema },
      { name: OrderStatusHistory.name, schema: OrderStatusHistorySchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Transaction.name, schema: TransactionSchema },
      { name: Coupon.name, schema: CouponSchema },
      { name: Offer.name, schema: OfferSchema },
      { name: Prescription.name, schema: PrescriptionSchema },
      { name: ChronicDisease.name, schema: ChronicDiseaseSchema },
      { name: MedicalTest.name, schema: MedicalTestSchema },
      { name: TestOrder.name, schema: TestOrderSchema },
      { name: Chat.name, schema: ChatSchema },
      { name: Message.name, schema: MessageSchema },
      { name: Notification.name, schema: NotificationSchema },
      { name: NotificationOutbox.name, schema: NotificationOutboxSchema },
      { name: Review.name, schema: ReviewSchema },
      { name: Complaint.name, schema: ComplaintSchema },
      { name: Ticket.name, schema: TicketSchema },
      { name: DeliveryAgent.name, schema: DeliveryAgentSchema },
      { name: DeliveryTask.name, schema: DeliveryTaskSchema },
      { name: Setting.name, schema: SettingSchema },
      { name: JobLock.name, schema: JobLockSchema },
    ]),
  ],
  providers: REPOSITORIES,
  exports: [MongooseModule, ...REPOSITORIES],
})
export class DatabaseModule {}
