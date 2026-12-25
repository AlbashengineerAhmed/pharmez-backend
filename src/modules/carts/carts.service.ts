import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { CartRepositoryService } from '../../DB/repository/Cart.repository.service';
import { PharmacyRepositoryService } from '../../DB/repository/Pharmacy.repository.service';
import { MedicineRepositoryService } from '../../DB/repository/Medicine.repository.service';
import { InventoryRepositoryService } from '../../DB/repository/Inventory.repository.service';
import { CouponsService } from '../coupons/coupons.service';
import { AddCartItemDto, UpdateCartItemDto } from './dto/cart.dto';

@Injectable()
export class CartsService {
  constructor(
    private readonly cartRepo: CartRepositoryService,
    private readonly pharmacyRepo: PharmacyRepositoryService,
    private readonly medicineRepo: MedicineRepositoryService,
    private readonly inventoryRepo: InventoryRepositoryService,
    private readonly couponsService: CouponsService,
  ) {}

  async getCart(customerId: string) {
    const cid = new Types.ObjectId(customerId);
    let cart = await this.cartRepo.findOne({ filter: { customerId: cid } });
    if (!cart) {
      cart = await this.cartRepo.create({
        customerId: cid,
        pharmacyId: null,
        items: [],
      });
    }

    if (!cart.pharmacyId || cart.items.length === 0) {
      return {
        cartId: cart._id,
        pharmacyId: null,
        pharmacy: null,
        items: [],
        subtotal: 0,
        discountAmount: 0,
        deliveryFee: 0,
        totalAmount: 0,
        requiresPrescription: false,
      };
    }

    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: cart.pharmacyId,
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      },
      select: 'name nameAr slug deliveryFee codEnabled deliveryTimeMinutes',
    });

    const medicineIds = cart.items.map((i) => i.medicineId);
    const [medicines, inventories] = await Promise.all([
      this.medicineRepo.find({
        filter: { _id: { $in: medicineIds }, isActive: true, isDeleted: { $ne: true } },
      }),
      this.inventoryRepo.find({
        filter: {
          pharmacyId: cart.pharmacyId,
          medicineId: { $in: medicineIds },
        },
      }),
    ]);

    const medMap = new Map(medicines.map((m) => [m._id.toString(), m]));
    const invMap = new Map(inventories.map((inv) => [inv.medicineId.toString(), inv]));

    let subtotal = 0;
    let requiresPrescription = false;
    const enrichedItems = cart.items.map((item) => {
      const med = medMap.get(item.medicineId.toString());
      const inv = invMap.get(item.medicineId.toString());
      const available = inv
        ? Math.max(0, inv.quantity - inv.reservedQuantity)
        : 0;
      const unitPrice = inv ? inv.sellingPrice : med?.basePrice ?? 0;
      const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
      subtotal += lineTotal;
      if (med?.requiresPrescription) requiresPrescription = true;

      return {
        medicineId: item.medicineId,
        name: med?.name ?? 'Unavailable medicine',
        nameAr: med?.nameAr ?? '',
        slug: med?.slug ?? '',
        packSize: med?.packSize ?? '',
        requiresPrescription: Boolean(med?.requiresPrescription),
        unitPrice,
        quantity: item.quantity,
        lineTotal,
        availableStock: available,
        inStock: available >= item.quantity && Boolean(inv?.isAvailable),
      };
    });

    subtotal = Number(subtotal.toFixed(2));
    let discountAmount = 0;
    if (cart.couponCode) {
      try {
        const res = await this.couponsService.validateAndComputeDiscount({
          code: cart.couponCode,
          customerId,
          orderSubtotal: subtotal,
          pharmacyId: cart.pharmacyId.toString(),
        });
        discountAmount = res.discountAmount;
      } catch {
        discountAmount = 0;
      }
    }

    const deliveryFee = pharmacy?.deliveryFee ?? 0;
    const totalAmount = Number(
      Math.max(0, subtotal - discountAmount + deliveryFee).toFixed(2),
    );

    return {
      cartId: cart._id,
      pharmacyId: cart.pharmacyId,
      pharmacy,
      items: enrichedItems,
      couponCode: cart.couponCode,
      subtotal,
      discountAmount,
      deliveryFee,
      totalAmount,
      requiresPrescription,
    };
  }

  async addItem(customerId: string, dto: AddCartItemDto) {
    const pharmacy = await this.pharmacyRepo.findOne({
      filter: {
        _id: new Types.ObjectId(dto.pharmacyId),
        isApproved: true,
        isActive: true,
        isDeleted: { $ne: true },
      },
    });
    if (!pharmacy) {
      throw new NotFoundException('Approved active pharmacy not found');
    }

    const inventory = await this.inventoryRepo.findOne({
      filter: {
        pharmacyId: pharmacy._id,
        medicineId: new Types.ObjectId(dto.medicineId),
        isAvailable: true,
      },
    });
    if (!inventory) {
      throw new NotFoundException('Medicine not stocked at the selected pharmacy');
    }

    const available = inventory.quantity - inventory.reservedQuantity;
    if (available < dto.quantity) {
      throw new BadRequestException(
        `Insufficient stock available (${Math.max(0, available)} left)`,
      );
    }

    const cid = new Types.ObjectId(customerId);
    let cart = await this.cartRepo.findOne({ filter: { customerId: cid } });
    if (!cart) {
      cart = await this.cartRepo.create({
        customerId: cid,
        pharmacyId: pharmacy._id,
        items: [{ medicineId: inventory.medicineId, quantity: dto.quantity }],
      });
      return this.getCart(customerId);
    }

    // MVP single-pharmacy isolation check
    if (
      cart.pharmacyId &&
      cart.items.length > 0 &&
      cart.pharmacyId.toString() !== pharmacy._id.toString()
    ) {
      if (!dto.replacePharmacy) {
        throw new ConflictException({
          code: 'CART_PHARMACY_MISMATCH',
          message:
            'Your cart currently holds items from another pharmacy. Clear cart or pass replacePharmacy=true to switch pharmacies.',
          currentPharmacyId: cart.pharmacyId.toString(),
          incomingPharmacyId: pharmacy._id.toString(),
        });
      }
      cart.pharmacyId = pharmacy._id;
      cart.items = [];
      cart.couponCode = undefined;
    }

    cart.pharmacyId = pharmacy._id;
    const existingIdx = cart.items.findIndex(
      (i) => i.medicineId.toString() === dto.medicineId,
    );

    if (existingIdx >= 0) {
      const nextQty = cart.items[existingIdx].quantity + dto.quantity;
      if (available < nextQty) {
        throw new BadRequestException(
          `Only ${available} units available in stock`,
        );
      }
      cart.items[existingIdx].quantity = nextQty;
    } else {
      cart.items.push({
        medicineId: inventory.medicineId,
        quantity: dto.quantity,
      });
    }

    await cart.save();
    return this.getCart(customerId);
  }

  async updateItemQuantity(
    customerId: string,
    medicineId: string,
    dto: UpdateCartItemDto,
  ) {
    const cart = await this.cartRepo.findOne({
      filter: { customerId: new Types.ObjectId(customerId) },
    });
    if (!cart || !cart.pharmacyId) {
      throw new NotFoundException('Cart is empty');
    }

    const idx = cart.items.findIndex(
      (i) => i.medicineId.toString() === medicineId,
    );
    if (idx < 0) throw new NotFoundException('Medicine not in cart');

    const inventory = await this.inventoryRepo.findOne({
      filter: {
        pharmacyId: cart.pharmacyId,
        medicineId: new Types.ObjectId(medicineId),
        isAvailable: true,
      },
    });
    const available = inventory
      ? inventory.quantity - inventory.reservedQuantity
      : 0;
    if (available < dto.quantity) {
      throw new BadRequestException(
        `Insufficient stock available (${Math.max(0, available)} left)`,
      );
    }

    cart.items[idx].quantity = dto.quantity;
    await cart.save();
    return this.getCart(customerId);
  }

  async removeItem(customerId: string, medicineId: string) {
    const cart = await this.cartRepo.findOne({
      filter: { customerId: new Types.ObjectId(customerId) },
    });
    if (!cart) throw new NotFoundException('Cart not found');

    cart.items = cart.items.filter((i) => i.medicineId.toString() !== medicineId);
    if (cart.items.length === 0) {
      cart.pharmacyId = null;
      cart.couponCode = undefined;
    }
    await cart.save();
    return this.getCart(customerId);
  }

  async clearCart(customerId: string) {
    await this.cartRepo.findOneAndUpdate({
      filter: { customerId: new Types.ObjectId(customerId) },
      update: { pharmacyId: null, items: [], $unset: { couponCode: 1 } },
      upsert: true,
    });
    return this.getCart(customerId);
  }

  async setCoupon(customerId: string, couponCode?: string) {
    const current = await this.getCart(customerId);
    if (!couponCode) {
      await this.cartRepo.updateOne({
        filter: { customerId: new Types.ObjectId(customerId) },
        update: { $unset: { couponCode: 1 } },
      });
      return this.getCart(customerId);
    }

    await this.couponsService.validateAndComputeDiscount({
      code: couponCode,
      customerId,
      orderSubtotal: current.subtotal,
      pharmacyId: current.pharmacyId?.toString(),
    });

    await this.cartRepo.updateOne({
      filter: { customerId: new Types.ObjectId(customerId) },
      update: { couponCode: couponCode.trim().toUpperCase() },
    });
    return this.getCart(customerId);
  }
}
