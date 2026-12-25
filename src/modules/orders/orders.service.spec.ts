import { BadRequestException, ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { canTransitionOrderStatus } from './orders.service';
import { OrderStatus } from '../../DB/model/Order.model';
import { InventoryService } from '../inventory/inventory.service';
import { CouponsService } from '../coupons/coupons.service';
import { CouponDiscountType } from '../../DB/model/Coupon.model';

describe('Orders Transitions, Inventory Atomic Reservation & Coupons', () => {
  it('validates allowed order state transitions strictly', () => {
    expect(
      canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.ACCEPTED),
    ).toBe(true);
    expect(
      canTransitionOrderStatus(OrderStatus.ACCEPTED, OrderStatus.PREPARING),
    ).toBe(true);
    expect(
      canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.DELIVERED),
    ).toBe(false);
    expect(
      canTransitionOrderStatus(OrderStatus.DELIVERED, OrderStatus.CANCELLED),
    ).toBe(false);
  });

  it('InventoryService rolls back earlier reservations if second SKU lacks stock', async () => {
    const mockInventoryRepo = {
      reserveStockAtomic: jest
        .fn()
        .mockResolvedValueOnce({
          _id: new Types.ObjectId(),
          pharmacyId: new Types.ObjectId(),
          medicineId: new Types.ObjectId(),
          quantity: 10,
        })
        .mockResolvedValueOnce(null),
      releaseReservedAtomic: jest.fn().mockResolvedValue({}),
    };
    const mockMovementRepo = { create: jest.fn() };
    const invService = new InventoryService(
      mockInventoryRepo as never,
      mockMovementRepo as never,
      {} as never,
      {} as never,
    );

    const phId = new Types.ObjectId().toString();
    const med1 = new Types.ObjectId().toString();
    const med2 = new Types.ObjectId().toString();

    await expect(
      invService.reserveStockForOrder({
        pharmacyId: phId,
        orderId: new Types.ObjectId().toString(),
        items: [
          { medicineId: med1, quantity: 2 },
          { medicineId: med2, quantity: 5 },
        ],
        actorId: new Types.ObjectId().toString(),
      }),
    ).rejects.toThrow(ConflictException);

    expect(mockInventoryRepo.releaseReservedAtomic).toHaveBeenCalledWith(
      expect.objectContaining({
        pharmacyId: phId,
        medicineId: med1,
        quantity: 2,
      }),
    );
  });

  it('CouponsService enforces percentage cap, minOrderAmount, and perCustomerLimit', async () => {
    const cid = new Types.ObjectId();
    const mockCouponRepo = {
      findOne: jest.fn().mockResolvedValue({
        _id: cid,
        code: 'CARE10',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 20,
        maxDiscountAmount: 50,
        minOrderAmount: 100,
        usageLimit: 100,
        usedCount: 5,
        perCustomerLimit: 1,
        startsAt: new Date(Date.now() - 86_400_000),
        expiresAt: new Date(Date.now() + 86_400_000),
        isActive: true,
      }),
    };
    const mockOrderRepo = {
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    const couponsService = new CouponsService(
      mockCouponRepo as never,
      mockOrderRepo as never,
    );

    const valid = await couponsService.validateAndComputeDiscount({
      code: 'care10',
      customerId: new Types.ObjectId().toString(),
      orderSubtotal: 400,
    });
    expect(valid.discountAmount).toBe(50);

    await expect(
      couponsService.validateAndComputeDiscount({
        code: 'care10',
        customerId: new Types.ObjectId().toString(),
        orderSubtotal: 60,
      }),
    ).rejects.toThrow(BadRequestException);

    mockOrderRepo.countDocuments.mockResolvedValueOnce(1);
    await expect(
      couponsService.validateAndComputeDiscount({
        code: 'care10',
        customerId: new Types.ObjectId().toString(),
        orderSubtotal: 200,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
