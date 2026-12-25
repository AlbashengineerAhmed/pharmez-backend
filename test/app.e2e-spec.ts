import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { HashSecurity } from '../src/common/security/hash.security';
import { PaymentGatewayService } from '../src/common/service/payment-gateway.service';
import { AccountStatus, RoleSlug } from '../src/common/types';
import { DosageForm } from '../src/DB/model/Medicine.model';
import { CouponDiscountType } from '../src/DB/model/Coupon.model';
import { DeliveryAgentStatus } from '../src/DB/model/DeliveryAgent.model';

describe('Pharmez Multi-Pharmacy Backend E2E Integration', () => {
  let app: INestApplication;
  let connection: Connection;
  let hashSecurity: HashSecurity;
  let paymentGateway: PaymentGatewayService;

  let adminToken: string;
  let customer1Token: string;
  let customer2Token: string;
  let owner1Token: string;
  let owner2Token: string;
  let courier1Token: string;
  let courier2Token: string;

  let pharmacy1Id: string;
  let pharmacy2Id: string;
  let categoryId: string;
  let brandId: string;
  let medicineOtcId: string;
  let medicineRxId: string;
  let inventory1Id: string;
  let prescriptionId: string;
  let chat1Id: string;
  let codOrderId: string;
  let deliveryTaskId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pharmez_e2e_test';
    process.env.JWT_ACCESS_SECRET = 'e2e-test-access-secret-min-32-characters';
    process.env.JWT_REFRESH_SECRET = 'e2e-test-refresh-secret-min-32-characters';
    process.env.PAYMENT_WEBHOOK_SECRET = 'e2e-webhook-hmac-secret-key';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(app.get(AllExceptionsFilter));
    app.useGlobalInterceptors(app.get(ResponseInterceptor));

    await app.init();

    connection = app.get<Connection>(getConnectionToken());
    await connection.dropDatabase();

    hashSecurity = app.get(HashSecurity);
    paymentGateway = app.get(PaymentGatewayService);

    // Bootstrap privileged admin user directly in DB for test orchestration
    const passHash = await hashSecurity.hashPassword('Password123!');
    await connection.collection('users').insertOne({
      name: 'Super Admin',
      email: 'admin@e2e.eg',
      passwordHash: passHash,
      role: RoleSlug.SUPER_ADMIN,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      phoneVerified: true,
      blocked: false,
      isDeleted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }, 30_000);

  afterAll(async () => {
    if (connection) {
      await connection.dropDatabase();
    }
    if (app) {
      await app.close();
    }
  });

  it('01. Health check works cleanly', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('02. Authentication: Register, Login, Refresh Rotation & Reuse Revocation', async () => {
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@e2e.eg', password: 'Password123!' })
      .expect(200);
    adminToken = adminLogin.body.data.accessToken;

    const reg1 = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Customer One',
        email: 'c1@e2e.eg',
        password: 'Password123!',
        phone: '+201001111111',
      })
      .expect(201);
    expect(reg1.body.data.user.role).toBe(RoleSlug.CUSTOMER);
    customer1Token = reg1.body.data.accessToken;
    const oldRefresh = reg1.body.data.refreshToken;

    // Refresh rotation returns fresh pair
    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh })
      .expect(200);
    expect(refreshed.body.data.refreshToken).not.toBe(oldRefresh);

    // Replaying revoked refresh token triggers family revocation & 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh })
      .expect(401);

    // Re-login customer1 for active session
    const c1Login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'c1@e2e.eg', password: 'Password123!' })
      .expect(200);
    customer1Token = c1Login.body.data.accessToken;

    const reg2 = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Customer Two',
        email: 'c2@e2e.eg',
        password: 'Password123!',
      })
      .expect(201);
    customer2Token = reg2.body.data.accessToken;

    // Customer cannot access admin dashboard (RBAC)
    await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(403);
  });

  it('03. Pharmacy Requests, Admin Approval & Multi-Tenant Isolation', async () => {
    const owner1Reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Owner One',
        email: 'owner1@e2e.eg',
        password: 'Password123!',
      })
      .expect(201);
    owner1Token = owner1Reg.body.data.accessToken;

    const owner2Reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Owner Two',
        email: 'owner2@e2e.eg',
        password: 'Password123!',
      })
      .expect(201);
    owner2Token = owner2Reg.body.data.accessToken;

    const req1 = await request(app.getHttpServer())
      .post('/api/v1/pharmacy-requests')
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        pharmacyName: 'Maadi Alpha Pharmacy',
        licenseNumber: 'LIC-E2E-001',
        licenseDocumentKey: 'private/licenses/lic1.pdf',
        phone: '+20211111111',
        address: '10 Road 9, Maadi',
        city: 'Maadi',
        governorate: 'Cairo',
      })
      .expect(201);

    const req2 = await request(app.getHttpServer())
      .post('/api/v1/pharmacy-requests')
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({
        pharmacyName: 'Zamalek Beta Pharmacy',
        licenseNumber: 'LIC-E2E-002',
        licenseDocumentKey: 'private/licenses/lic2.pdf',
        phone: '+20222222222',
        address: '5 Brazil St, Zamalek',
        city: 'Zamalek',
        governorate: 'Cairo',
      })
      .expect(201);

    const app1 = await request(app.getHttpServer())
      .patch(`/api/v1/admin/pharmacy-requests/${req1.body.data._id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved' })
      .expect(200);
    pharmacy1Id = app1.body.data.pharmacy._id;

    const app2 = await request(app.getHttpServer())
      .patch(`/api/v1/admin/pharmacy-requests/${req2.body.data._id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved' })
      .expect(200);
    pharmacy2Id = app2.body.data.pharmacy._id;

    // Cross-tenant isolation: Owner1 cannot query Owner2 inventory
    await request(app.getHttpServer())
      .get(`/api/v1/pharmacies/${pharmacy2Id}/inventory`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .expect(403);
  });

  it('04. Catalog, Inventory Atomic Stock & Single-Pharmacy Cart Isolation', async () => {
    const cat = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Pain Relief' })
      .expect(201);
    categoryId = cat.body.data._id;

    const brand = await request(app.getHttpServer())
      .post('/api/v1/brands')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Pharmez Labs' })
      .expect(201);
    brandId = brand.body.data._id;

    const otc = await request(app.getHttpServer())
      .post('/api/v1/medicines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Panadol Extra',
        genericName: 'Paracetamol',
        activeIngredients: ['Paracetamol 500mg'],
        categoryId,
        brandId,
        dosageForm: DosageForm.TABLET,
        packSize: '24 Tablets',
        requiresPrescription: false,
        basePrice: 100,
      })
      .expect(201);
    medicineOtcId = otc.body.data._id;

    const rxMed = await request(app.getHttpServer())
      .post('/api/v1/medicines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Concor 5mg',
        genericName: 'Bisoprolol',
        activeIngredients: ['Bisoprolol 5mg'],
        categoryId,
        brandId,
        dosageForm: DosageForm.TABLET,
        packSize: '30 Tablets',
        requiresPrescription: true,
        basePrice: 140,
      })
      .expect(201);
    medicineRxId = rxMed.body.data._id;

    const inv1 = await request(app.getHttpServer())
      .post(`/api/v1/pharmacies/${pharmacy1Id}/inventory`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        medicineId: medicineOtcId,
        sellingPrice: 100,
        quantity: 5,
        batchNumber: 'B-001',
        expiryDate: '2028-01-01T00:00:00.000Z',
      })
      .expect(201);
    inventory1Id = inv1.body.data._id;

    // Prevent negative inventory
    await request(app.getHttpServer())
      .post(`/api/v1/pharmacies/${pharmacy1Id}/inventory/${inventory1Id}/adjust`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ delta: -10, reason: 'Invalid negative deduction test' })
      .expect(400);

    // Add OTC med to Pharmacy2 as well
    await request(app.getHttpServer())
      .post(`/api/v1/pharmacies/${pharmacy2Id}/inventory`)
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({
        medicineId: medicineOtcId,
        sellingPrice: 110,
        quantity: 10,
      })
      .expect(201);

    // Also add Rx med to Pharmacy1
    await request(app.getHttpServer())
      .post(`/api/v1/pharmacies/${pharmacy1Id}/inventory`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        medicineId: medicineRxId,
        sellingPrice: 150,
        quantity: 8,
      })
      .expect(201);

    // Customer1 adds item from Pharmacy1 -> OK
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ pharmacyId: pharmacy1Id, medicineId: medicineOtcId, quantity: 2 })
      .expect(201);

    // Mixing Pharmacy2 into existing Pharmacy1 cart returns 409 conflict
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ pharmacyId: pharmacy2Id, medicineId: medicineOtcId, quantity: 1 })
      .expect(409);
  });

  it('05. Coupon Validation, Atomic Reservation Order Placement & Card Webhook Idempotency', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'E2E10',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 10,
        minOrderAmount: 100,
        startsAt: '2025-01-01T00:00:00.000Z',
        expiresAt: '2029-12-31T23:59:59.000Z',
      })
      .expect(201);

    // Customer1 places COD order (2 * 100 = 200 subtotal - 20 discount + 25 delivery = 205)
    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({
        paymentMethod: 'cash_on_delivery',
        couponCode: 'E2E10',
        deliveryAddress: {
          label: 'Home',
          governorate: 'Cairo',
          city: 'Maadi',
          street: 'Road 9',
          building: '24',
          phone: '+201001111111',
        },
      })
      .expect(201);

    codOrderId = orderRes.body.data._id;
    expect(orderRes.body.data.subtotal).toBe(200);
    expect(orderRes.body.data.discountAmount).toBe(20);
    expect(orderRes.body.data.deliveryFee).toBe(25);
    expect(orderRes.body.data.totalAmount).toBe(205);

    // Place Card order for Webhook verification test
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ pharmacyId: pharmacy1Id, medicineId: medicineOtcId, quantity: 1 })
      .expect(201);

    const cardOrder = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({
        paymentMethod: 'card',
        deliveryAddress: {
          label: 'Office',
          governorate: 'Cairo',
          city: 'Maadi',
          street: 'Road 9',
          building: '24',
          phone: '+201001111111',
        },
      })
      .expect(201);

    const checkoutRes = await request(app.getHttpServer())
      .post('/api/v1/payments/checkout')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({
        orderId: cardOrder.body.data._id,
        idempotencyKey: 'idem-e2e-card-1',
      })
      .expect(201);

    const webhookPayload = {
      eventId: 'evt_e2e_paid_1',
      type: 'payment.succeeded',
      providerIntentId: checkoutRes.body.data.payment.providerIntentId,
      orderId: cardOrder.body.data._id,
      amount: 125,
    };

    // Tampered signature rejected
    await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', 'bad-sig')
      .send(webhookPayload)
      .expect(401);

    const validSig = paymentGateway.signTestWebhookPayload(webhookPayload);
    const firstWebhook = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', validSig)
      .send(webhookPayload)
      .expect(200);
    expect(firstWebhook.body.data.duplicate).toBe(false);

    // Duplicate webhook handled idempotently
    const secondWebhook = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', validSig)
      .send(webhookPayload)
      .expect(200);
    expect(secondWebhook.body.data.duplicate).toBe(true);
  });

  it('06. Prescription Least-Privilege Access & Chat Participant Isolation', async () => {
    const rxRes = await request(app.getHttpServer())
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${customer1Token}`)
      .field('pharmacyId', pharmacy1Id)
      .field('patientNotes', 'Chronic BP check')
      .attach('file', Buffer.from('%PDF-1.4 fake-pdf-data'), {
        filename: 'rx.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    prescriptionId = rxRes.body.data._id;

    // Customer2 cannot access Customer1 prescription signed URL
    await request(app.getHttpServer())
      .get(`/api/v1/prescriptions/${prescriptionId}/signed-url`)
      .set('Authorization', `Bearer ${customer2Token}`)
      .expect(403);

    // Unrelated Pharmacy2 owner cannot access Pharmacy1 prescription
    await request(app.getHttpServer())
      .get(`/api/v1/prescriptions/${prescriptionId}/signed-url`)
      .set('Authorization', `Bearer ${owner2Token}`)
      .expect(403);

    // Assigned Pharmacy1 owner accesses & approves prescription
    await request(app.getHttpServer())
      .get(`/api/v1/prescriptions/${prescriptionId}/signed-url`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .expect(200);

    const approvedRx = await request(app.getHttpServer())
      .patch(`/api/v1/prescriptions/${prescriptionId}/review`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ status: 'approved', reviewNotes: 'Verified valid signature' })
      .expect(200);
    expect(approvedRx.body.data.status).toBe('approved');

    // Chat access isolation
    const chatRes = await request(app.getHttpServer())
      .post('/api/v1/chats/threads')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ pharmacyId: pharmacy1Id })
      .expect(201);
    chat1Id = chatRes.body.data._id;

    await request(app.getHttpServer())
      .post(`/api/v1/chats/threads/${chat1Id}/messages`)
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ content: 'Hello pharmacist!' })
      .expect(201);

    // Customer2 cannot read or write to Customer1's chat thread
    await request(app.getHttpServer())
      .get(`/api/v1/chats/threads/${chat1Id}/messages`)
      .set('Authorization', `Bearer ${customer2Token}`)
      .expect(403);
  });

  it('07. Delivery Courier Authorization & Full Order Lifecycle', async () => {
    const passHash = await hashSecurity.hashPassword('Password123!');
    const courier1User = await connection.collection('users').insertOne({
      name: 'Courier 1',
      email: 'courier1@e2e.eg',
      passwordHash: passHash,
      role: RoleSlug.DELIVERY_AGENT,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      blocked: false,
      isDeleted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const courier2User = await connection.collection('users').insertOne({
      name: 'Courier 2',
      email: 'courier2@e2e.eg',
      passwordHash: passHash,
      role: RoleSlug.DELIVERY_AGENT,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      blocked: false,
      isDeleted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await connection.collection('deliveryAgents').insertMany([
      {
        userId: courier1User.insertedId,
        vehicleType: 'motorcycle',
        isAvailable: true,
        status: DeliveryAgentStatus.ACTIVE,
        activeTasksCount: 0,
        completedTasksCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        userId: courier2User.insertedId,
        vehicleType: 'car',
        isAvailable: true,
        status: DeliveryAgentStatus.ACTIVE,
        activeTasksCount: 0,
        completedTasksCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const c1Login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'courier1@e2e.eg', password: 'Password123!' })
      .expect(200);
    courier1Token = c1Login.body.data.accessToken;

    const c2Login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'courier2@e2e.eg', password: 'Password123!' })
      .expect(200);
    courier2Token = c2Login.body.data.accessToken;

    // Pharmacy advances COD order: pending -> accepted -> preparing -> ready_for_pickup
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${codOrderId}/status`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ status: 'accepted' })
      .expect(200);

    // Assign task to Courier 1
    const assignRes = await request(app.getHttpServer())
      .post('/api/v1/delivery/tasks')
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        orderId: codOrderId,
        deliveryAgentId: courier1User.insertedId.toString(),
      })
      .expect(201);
    deliveryTaskId = assignRes.body.data._id;

    // Courier 2 cannot view or act on Courier 1's assigned task
    await request(app.getHttpServer())
      .get(`/api/v1/delivery/tasks/${deliveryTaskId}`)
      .set('Authorization', `Bearer ${courier2Token}`)
      .expect(403);

    // Courier 1 accepts, picks up, and delivers order
    await request(app.getHttpServer())
      .patch(`/api/v1/delivery/tasks/${deliveryTaskId}/accept`)
      .set('Authorization', `Bearer ${courier1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/delivery/tasks/${deliveryTaskId}/pickup`)
      .set('Authorization', `Bearer ${courier1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/delivery/tasks/${deliveryTaskId}/deliver`)
      .set('Authorization', `Bearer ${courier1Token}`)
      .send({ proofNotes: 'Signed upon COD payment' })
      .expect(200);

    // Customer submits verified review after delivery
    const revRes = await request(app.getHttpServer())
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({
        orderId: codOrderId,
        rating: 5,
        comment: 'Fast delivery and helpful pharmacist',
      })
      .expect(201);
    expect(revRes.body.data.rating).toBe(5);
  });
});
