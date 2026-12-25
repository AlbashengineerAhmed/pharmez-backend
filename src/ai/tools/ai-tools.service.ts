import { ForbiddenException, Injectable } from '@nestjs/common';
import { FunctionDeclaration, Type } from '@google/genai';
import { Types } from 'mongoose';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { OrderRepositoryService } from '../../DB/repository/Order.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { CartRepositoryService } from '../../DB/repository/Cart.repository.service';
import { ComplaintRepositoryService } from '../../DB/repository/Complaint.repository.service';
import { TicketRepositoryService } from '../../DB/repository/Ticket.repository.service';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiAuditService } from '../audit/ai-audit.service';

@Injectable()
export class AiToolsService {
  constructor(
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly orderRepo: OrderRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly cartRepo: CartRepositoryService,
    private readonly complaintRepo: ComplaintRepositoryService,
    private readonly ticketRepo: TicketRepositoryService,
    private readonly userRepo: UserRepositoryService,
    private readonly auditService: AiAuditService,
  ) {}

  getToolDeclarationsForRole(role: RoleSlug): FunctionDeclaration[] {
    if (role === RoleSlug.ADMIN || role === RoleSlug.SUPER_ADMIN) {
      return [...this.adminToolDeclarations(), ...this.customerToolDeclarations()];
    }
    if (role === RoleSlug.PHARMACY_OWNER || role === RoleSlug.PHARMACIST) {
      return this.pharmacyToolDeclarations();
    }
    return this.customerToolDeclarations();
  }

  async executeTool(
    actor: IAuthenticatedUser,
    toolName: string,
    rawArgs: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const allowed = this.getToolDeclarationsForRole(actor.role).some(
      (d) => d.name === toolName,
    );
    if (!allowed) {
      await this.auditService.log({
        userId: actor._id,
        action: `tool:${toolName}`,
        resourceType: 'ai_tool',
        result: 'denied',
        metadata: { role: actor.role },
      });
      throw new ForbiddenException(
        `Role ${actor.role} is not authorized to execute tool ${toolName}`,
      );
    }

    const args = rawArgs ?? {};
    let result: Record<string, unknown>;

    switch (toolName) {
      // Customer tools
      case 'searchMedicines':
        result = await this.searchMedicines(args);
        break;
      case 'getMedicineInformation':
        result = await this.getMedicineInformation(args);
        break;
      case 'getCustomerOrders':
        result = await this.getCustomerOrders(actor, args);
        break;
      case 'getOrderStatus':
        result = await this.getOrderStatus(actor, args);
        break;
      case 'findNearbyPharmacies':
        result = await this.findNearbyPharmacies(args);
        break;
      case 'getPharmacyWorkingHours':
        result = await this.getPharmacyWorkingHours(args);
        break;
      case 'getCartSummary':
        result = await this.getCartSummary(actor);
        break;
      case 'getCustomerSupportInfo':
        result = this.getCustomerSupportInfo();
        break;

      // Pharmacy tools
      case 'getLowStockMedicines':
        result = await this.getLowStockMedicines(actor, args);
        break;
      case 'getExpiringMedicines':
        result = await this.getExpiringMedicines(actor, args);
        break;
      case 'getPendingOrders':
        result = await this.getPendingOrders(actor);
        break;
      case 'getPharmacySalesSummary':
        result = await this.getPharmacySalesSummary(actor);
        break;
      case 'getInventorySummary':
        result = await this.getInventorySummary(actor);
        break;
      case 'getPharmacyOrderStatus':
        result = await this.getPharmacyOrderStatus(actor, args);
        break;

      // Admin tools
      case 'getPlatformAnalytics':
        result = await this.getPlatformAnalytics(actor);
        break;
      case 'getPharmacyPerformance':
        result = await this.getPharmacyPerformance(actor);
        break;
      case 'getRevenueSummary':
        result = await this.getRevenueSummary(actor);
        break;
      case 'getOrderAnalytics':
        result = await this.getOrderAnalytics(actor);
        break;
      case 'getComplaintSummary':
        result = await this.getComplaintSummary(actor);
        break;
      case 'getSupportTicketSummary':
        result = await this.getSupportTicketSummary(actor);
        break;
      default:
        throw new ForbiddenException(`Unknown or unsupported AI tool: ${toolName}`);
    }

    await this.auditService.log({
      userId: actor._id,
      action: `tool:${toolName}`,
      resourceType: 'ai_tool',
      result: 'completed',
    });

    return result;
  }

  private assertPharmacyTenant(actor: IAuthenticatedUser): Types.ObjectId {
    if (
      actor.role !== RoleSlug.PHARMACY_OWNER &&
      actor.role !== RoleSlug.PHARMACIST &&
      actor.role !== RoleSlug.ADMIN &&
      actor.role !== RoleSlug.SUPER_ADMIN
    ) {
      throw new ForbiddenException('Pharmacy role required');
    }
    if (!actor.pharmacyId) {
      throw new ForbiddenException('Missing assigned pharmacy tenant');
    }
    return new Types.ObjectId(actor.pharmacyId);
  }

  private assertAdmin(actor: IAuthenticatedUser): void {
    if (actor.role !== RoleSlug.ADMIN && actor.role !== RoleSlug.SUPER_ADMIN) {
      throw new ForbiddenException('Admin authorization required');
    }
  }

  private async searchMedicines(args: Record<string, unknown>) {
    const query = String(args.query ?? '').trim().slice(0, 100);
    const limit = Math.min(10, Math.max(1, Number(args.limit ?? 6)));
    const regex = query ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;

    const filter: Record<string, unknown> = {
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (regex) {
      filter.$or = [
        { name: regex },
        { nameAr: regex },
        { genericName: regex },
        { activeIngredients: regex },
      ];
    }

    const meds = await this.medicineRepo.find({ filter, limit });
    return {
      count: meds.length,
      medicines: meds.map((m) => ({
        id: m._id.toString(),
        name: m.name,
        nameAr: m.nameAr,
        genericName: m.genericName,
        dosageForm: m.dosageForm,
        strength: m.strength,
        basePrice: m.basePrice,
        requiresPrescription: m.requiresPrescription,
      })),
    };
  }

  private async getMedicineInformation(args: Record<string, unknown>) {
    const medicineId = String(args.medicineId ?? '').trim();
    const name = String(args.name ?? '').trim();
    const filter: Record<string, unknown> = {
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (Types.ObjectId.isValid(medicineId)) {
      filter._id = new Types.ObjectId(medicineId);
    } else if (name) {
      filter.$or = [
        { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
        { nameAr: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      ];
    } else {
      return { found: false, message: 'medicineId or name is required' };
    }

    const med = await this.medicineRepo.findOne({ filter });
    if (!med) return { found: false };
    return {
      found: true,
      medicine: {
        id: med._id.toString(),
        name: med.name,
        nameAr: med.nameAr,
        genericName: med.genericName,
        activeIngredients: med.activeIngredients,
        dosageForm: med.dosageForm,
        strength: med.strength,
        packSize: med.packSize,
        basePrice: med.basePrice,
        requiresPrescription: med.requiresPrescription,
        description: med.description,
        descriptionAr: med.descriptionAr,
      },
    };
  }

  private async getCustomerOrders(
    actor: IAuthenticatedUser,
    args: Record<string, unknown>,
  ) {
    const limit = Math.min(10, Math.max(1, Number(args.limit ?? 5)));
    const orders = await this.orderRepo.find({
      filter: {
        customerId: new Types.ObjectId(actor._id),
        isDeleted: { $ne: true },
      },
      sort: { createdAt: -1 },
      limit,
    });

    return {
      count: orders.length,
      orders: orders.map((o) => ({
        id: o._id.toString(),
        orderNumber: o.orderNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        totalAmount: o.totalAmount,
        createdAt: (o as unknown as { createdAt?: Date }).createdAt,
      })),
    };
  }

  private async getOrderStatus(
    actor: IAuthenticatedUser,
    args: Record<string, unknown>,
  ) {
    const orderNumber = String(args.orderNumber ?? '').trim();
    const orderId = String(args.orderId ?? '').trim();
    const filter: Record<string, unknown> = {
      customerId: new Types.ObjectId(actor._id),
      isDeleted: { $ne: true },
    };
    if (Types.ObjectId.isValid(orderId)) {
      filter._id = new Types.ObjectId(orderId);
    } else if (orderNumber) {
      filter.orderNumber = orderNumber;
    } else {
      return { found: false, message: 'orderNumber or orderId is required' };
    }

    const order = await this.orderRepo.findOne({ filter });
    if (!order) return { found: false };

    return {
      found: true,
      order: {
        id: order._id.toString(),
        orderNumber: order.orderNumber,
        status: order.status,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        totalAmount: order.totalAmount,
        createdAt: (order as unknown as { createdAt?: Date }).createdAt,
      },
    };
  }

  private async findNearbyPharmacies(args: Record<string, unknown>) {
    const city = String(args.city ?? '').trim();
    const filter: Record<string, unknown> = {
      isApproved: true,
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (city) {
      const rx = new RegExp(city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ city: rx }, { governorate: rx }, { name: rx }];
    }
    const pharmacies = await this.pharmacyRepo.find({ filter, limit: 8 });
    return {
      count: pharmacies.length,
      pharmacies: pharmacies.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        nameAr: p.nameAr,
        city: p.city,
        governorate: p.governorate,
        deliveryFee: p.deliveryFee,
        estimatedDeliveryMinutes: p.deliveryTimeMinutes,
        supportsCod: p.codEnabled,
        ratingAverage: p.rating,
      })),
    };
  }

  private async getPharmacyWorkingHours(args: Record<string, unknown>) {
    const pharmacyId = String(args.pharmacyId ?? '').trim();
    if (!Types.ObjectId.isValid(pharmacyId)) {
      return { found: false, message: 'Valid pharmacyId required' };
    }
    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: new Types.ObjectId(pharmacyId),
        isApproved: true,
        isDeleted: { $ne: true },
      },
    });
    if (!pharmacy) return { found: false };
    return {
      found: true,
      pharmacyName: pharmacy.name,
      workingHours: pharmacy.workingHours ?? [],
    };
  }

  private async getCartSummary(actor: IAuthenticatedUser) {
    const cart = await this.cartRepo.findOne({
      filter: { customerId: new Types.ObjectId(actor._id) },
    });
    if (!cart || !cart.items.length) {
      return { empty: true, itemCount: 0, items: [] };
    }
    return {
      empty: false,
      pharmacyId: cart.pharmacyId?.toString() ?? null,
      itemCount: cart.items.length,
      items: cart.items.map((item) => ({
        medicineId: item.medicineId.toString(),
        quantity: item.quantity,
      })),
    };
  }

  private getCustomerSupportInfo() {
    return {
      supportHours: 'Daily 8:00 AM - 12:00 AM EET',
      channels: ['In-app support tickets', 'Order complaint form', 'care@pharmez.eg'],
      prescriptionPolicy:
        'Rx-required medicines must include an uploaded prescription verified by a licensed pharmacist.',
    };
  }

  private async getLowStockMedicines(
    actor: IAuthenticatedUser,
    args: Record<string, unknown>,
  ) {
    const pid = this.assertPharmacyTenant(actor);
    const customThreshold = args.threshold ? Number(args.threshold) : null;
    const items = await this.inventoryRepo.find({
      filter: { pharmacyId: pid },
      populate: { path: 'medicineId', select: 'name nameAr genericName' },
      limit: 100,
    });

    const low = items.filter((i) => {
      const avail = i.quantity - i.reservedQuantity;
      const threshold = customThreshold ?? i.lowStockThreshold ?? 10;
      return avail <= threshold;
    });

    return {
      count: low.length,
      items: low.slice(0, 15).map((i) => ({
        inventoryId: i._id.toString(),
        medicine: i.medicineId,
        availableQty: Math.max(0, i.quantity - i.reservedQuantity),
        lowStockThreshold: i.lowStockThreshold,
        sellingPrice: i.sellingPrice,
      })),
    };
  }

  private async getExpiringMedicines(
    actor: IAuthenticatedUser,
    args: Record<string, unknown>,
  ) {
    const pid = this.assertPharmacyTenant(actor);
    const days = Math.min(365, Math.max(1, Number(args.days ?? 60)));
    const cutoff = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const items = await this.inventoryRepo.find({
      filter: {
        pharmacyId: pid,
        nearestExpiryDate: { $lte: cutoff },
      },
      populate: { path: 'medicineId', select: 'name nameAr' },
      sort: { nearestExpiryDate: 1 },
      limit: 20,
    });

    return {
      withinDays: days,
      count: items.length,
      items: items.map((i) => ({
        inventoryId: i._id.toString(),
        medicine: i.medicineId,
        batchNumber: i.batches?.[0]?.batchNumber ?? '',
        expiryDate: i.nearestExpiryDate,
        quantity: i.quantity,
      })),
    };
  }

  private async getPendingOrders(actor: IAuthenticatedUser) {
    const pid = this.assertPharmacyTenant(actor);
    const orders = await this.orderRepo.find({
      filter: {
        pharmacyId: pid,
        status: {
          $in: [
            OrderStatus.PENDING,
            OrderStatus.AWAITING_PAYMENT,
            OrderStatus.ACCEPTED,
            OrderStatus.PREPARING,
          ],
        },
        isDeleted: { $ne: true },
      },
      sort: { createdAt: -1 },
      limit: 15,
    });

    return {
      count: orders.length,
      orders: orders.map((o) => ({
        id: o._id.toString(),
        orderNumber: o.orderNumber,
        status: o.status,
        totalAmount: o.totalAmount,
        createdAt: (o as unknown as { createdAt?: Date }).createdAt,
      })),
    };
  }

  private async getPharmacySalesSummary(actor: IAuthenticatedUser) {
    const pid = this.assertPharmacyTenant(actor);
    const orders = await this.orderRepo.find({
      filter: { pharmacyId: pid, isDeleted: { $ne: true } },
    });
    const valid = orders.filter(
      (o) => ![OrderStatus.CANCELLED, OrderStatus.REJECTED].includes(o.status),
    );
    const revenue = Number(
      valid.reduce((sum, o) => sum + o.totalAmount, 0).toFixed(2),
    );
    return {
      totalOrders: orders.length,
      completedOrders: orders.filter((o) => o.status === OrderStatus.DELIVERED).length,
      grossRevenue: revenue,
    };
  }

  private async getInventorySummary(actor: IAuthenticatedUser) {
    const pid = this.assertPharmacyTenant(actor);
    const items = await this.inventoryRepo.find({ filter: { pharmacyId: pid } });
    const totalUnits = items.reduce((s, i) => s + i.quantity, 0);
    const lowStock = items.filter(
      (i) => i.quantity - i.reservedQuantity <= i.lowStockThreshold,
    ).length;

    return {
      totalSkus: items.length,
      totalUnits,
      lowStockCount: lowStock,
    };
  }

  private async getPharmacyOrderStatus(
    actor: IAuthenticatedUser,
    args: Record<string, unknown>,
  ) {
    const pid = this.assertPharmacyTenant(actor);
    const orderNumber = String(args.orderNumber ?? '').trim();
    const order = await this.orderRepo.findOne({
      filter: {
        pharmacyId: pid,
        orderNumber,
        isDeleted: { $ne: true },
      },
    });
    if (!order) return { found: false };
    return {
      found: true,
      orderNumber: order.orderNumber,
      status: order.status,
      totalAmount: order.totalAmount,
      paymentStatus: order.paymentStatus,
    };
  }

  private async getPlatformAnalytics(actor: IAuthenticatedUser) {
    this.assertAdmin(actor);
    const [totalUsers, activePharmacies, orders] = await Promise.all([
      this.userRepo.countDocuments({ isDeleted: { $ne: true } }),
      this.pharmacyRepo.countDocuments({
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      }),
      this.orderRepo.find({ filter: { isDeleted: { $ne: true } } }),
    ]);

    const gmv = Number(
      orders
        .filter((o) => ![OrderStatus.CANCELLED, OrderStatus.REJECTED].includes(o.status))
        .reduce((s, o) => s + o.totalAmount, 0)
        .toFixed(2),
    );

    return {
      totalUsers,
      activePharmacies,
      totalOrders: orders.length,
      gmv,
    };
  }

  private async getPharmacyPerformance(actor: IAuthenticatedUser) {
    this.assertAdmin(actor);
    const pharmacies = await this.pharmacyRepo.find({
      filter: { isApproved: true, isDeleted: { $ne: true } },
      sort: { rating: -1 },
      limit: 10,
    });
    return {
      count: pharmacies.length,
      pharmacies: pharmacies.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        city: p.city,
        ratingAverage: p.rating,
        isActive: p.isActive,
      })),
    };
  }

  private async getRevenueSummary(actor: IAuthenticatedUser) {
    return this.getPlatformAnalytics(actor);
  }

  private async getOrderAnalytics(actor: IAuthenticatedUser) {
    this.assertAdmin(actor);
    const orders = await this.orderRepo.find({
      filter: { isDeleted: { $ne: true } },
    });
    const byStatus: Record<string, number> = {};
    for (const o of orders) {
      byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    }
    return { totalOrders: orders.length, byStatus };
  }

  private async getComplaintSummary(actor: IAuthenticatedUser) {
    this.assertAdmin(actor);
    const complaints = await this.complaintRepo.find({ limit: 100 });
    const byStatus: Record<string, number> = {};
    for (const c of complaints) {
      byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
    }
    return { total: complaints.length, byStatus };
  }

  private async getSupportTicketSummary(actor: IAuthenticatedUser) {
    this.assertAdmin(actor);
    const tickets = await this.ticketRepo.find({ limit: 100 });
    const byStatus: Record<string, number> = {};
    for (const t of tickets) {
      byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
    }
    return { total: tickets.length, byStatus };
  }

  private customerToolDeclarations(): FunctionDeclaration[] {
    return [
      {
        name: 'searchMedicines',
        description: 'Search verified medicine catalog by name, generic name, or active ingredient',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: { type: Type.STRING, description: 'Medicine name or ingredient' },
            limit: { type: Type.NUMBER, description: 'Max results (1-10)' },
          },
          required: ['query'],
        },
      },
      {
        name: 'getMedicineInformation',
        description: 'Get verified details for a specific medicine by ID or name',
        parameters: {
          type: Type.OBJECT,
          properties: {
            medicineId: { type: Type.STRING },
            name: { type: Type.STRING },
          },
        },
      },
      {
        name: 'getCustomerOrders',
        description: 'List recent orders belonging to the authenticated customer',
        parameters: {
          type: Type.OBJECT,
          properties: { limit: { type: Type.NUMBER } },
        },
      },
      {
        name: 'getOrderStatus',
        description: 'Get status of a specific customer order by orderNumber or orderId',
        parameters: {
          type: Type.OBJECT,
          properties: {
            orderNumber: { type: Type.STRING },
            orderId: { type: Type.STRING },
          },
        },
      },
      {
        name: 'findNearbyPharmacies',
        description: 'Discover approved active pharmacies by city or governorate',
        parameters: {
          type: Type.OBJECT,
          properties: { city: { type: Type.STRING } },
        },
      },
      {
        name: 'getPharmacyWorkingHours',
        description: 'Get working hours for a specific pharmacy',
        parameters: {
          type: Type.OBJECT,
          properties: { pharmacyId: { type: Type.STRING } },
          required: ['pharmacyId'],
        },
      },
      {
        name: 'getCartSummary',
        description: 'Get current shopping cart items for the authenticated customer',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getCustomerSupportInfo',
        description: 'Get Pharmez customer support channels and prescription upload policy',
        parameters: { type: Type.OBJECT, properties: {} },
      },
    ];
  }

  private pharmacyToolDeclarations(): FunctionDeclaration[] {
    return [
      {
        name: 'getLowStockMedicines',
        description: 'List low-stock inventory items for the authenticated pharmacy',
        parameters: {
          type: Type.OBJECT,
          properties: { threshold: { type: Type.NUMBER } },
        },
      },
      {
        name: 'getExpiringMedicines',
        description: 'List inventory batches expiring within N days for the pharmacy',
        parameters: {
          type: Type.OBJECT,
          properties: { days: { type: Type.NUMBER } },
        },
      },
      {
        name: 'getPendingOrders',
        description: 'List active/pending orders for the authenticated pharmacy',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getPharmacySalesSummary',
        description: 'Get sales and revenue summary for the authenticated pharmacy',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getInventorySummary',
        description: 'Get inventory SKU count and stock overview for the pharmacy',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getPharmacyOrderStatus',
        description: 'Look up status of an order belonging to the authenticated pharmacy',
        parameters: {
          type: Type.OBJECT,
          properties: { orderNumber: { type: Type.STRING } },
          required: ['orderNumber'],
        },
      },
    ];
  }

  private adminToolDeclarations(): FunctionDeclaration[] {
    return [
      {
        name: 'getPlatformAnalytics',
        description: 'Get total platform users, active pharmacies, orders, and GMV',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getPharmacyPerformance',
        description: 'Compare approved pharmacies by rating and active status',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getRevenueSummary',
        description: 'Get platform revenue summary',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getOrderAnalytics',
        description: 'Get platform order counts grouped by status',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getComplaintSummary',
        description: 'Get platform complaint counts by status',
        parameters: { type: Type.OBJECT, properties: {} },
      },
      {
        name: 'getSupportTicketSummary',
        description: 'Get support ticket counts by status',
        parameters: { type: Type.OBJECT, properties: {} },
      },
    ];
  }
}
