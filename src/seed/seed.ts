import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { AppModule } from '../app.module';
import { PrivilegeRepositoryService } from '../DB/repository/Privilege.repository.service';
import { RoleRepositoryService } from '../DB/repository/Role.repository.service';
import { UserRepositoryService } from '../DB/repository/User.repository.service';
import { CategoryRepositoryService } from '../DB/repository/Category.repository.service';
import { BrandRepositoryService } from '../DB/repository/Brand.repository.service';
import { MedicineRepositoryService } from '../DB/repository/Medicine.repository.service';
import { PharmacyRepositoryService } from '../DB/repository/Pharmacy.repository.service';
import { PharmacyStaffRepositoryService } from '../DB/repository/PharmacyStaff.repository.service';
import { InventoryRepositoryService } from '../DB/repository/Inventory.repository.service';
import { CouponRepositoryService } from '../DB/repository/Coupon.repository.service';
import { DeliveryAgentRepositoryService } from '../DB/repository/DeliveryAgent.repository.service';
import { SettingRepositoryService } from '../DB/repository/Setting.repository.service';
import { OfferRepositoryService } from '../DB/repository/Offer.repository.service';
import { MedicalTestRepositoryService } from '../DB/repository/MedicalTest.repository.service';
import { PharmacyRequestRepositoryService } from '../DB/repository/PharmacyRequest.repository.service';
import { AddressRepositoryService } from '../DB/repository/Address.repository.service';
import { NotificationRepositoryService } from '../DB/repository/Notification.repository.service';
import { HashSecurity } from '../common/security/hash.security';
import { DosageForm } from '../DB/model/Medicine.model';
import {
  PharmacyStaffRole,
  PharmacyStaffStatus,
} from '../DB/model/PharmacyStaff.model';
import { CouponDiscountType } from '../DB/model/Coupon.model';
import { DeliveryAgentStatus } from '../DB/model/DeliveryAgent.model';
import { PharmacyRequestStatus } from '../DB/model/PharmacyRequest.model';
import { NotificationType } from '../DB/model/Notification.model';
import { AccountStatus, RoleSlug } from '../common/types';

async function bootstrapSeed() {
  const logger = new Logger('SeedScript');
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const privRepo = app.get(PrivilegeRepositoryService);
    const roleRepo = app.get(RoleRepositoryService);
    const userRepo = app.get(UserRepositoryService);
    const catRepo = app.get(CategoryRepositoryService);
    const brandRepo = app.get(BrandRepositoryService);
    const medRepo = app.get(MedicineRepositoryService);
    const pharmacyRepo = app.get(PharmacyRepositoryService);
    const staffRepo = app.get(PharmacyStaffRepositoryService);
    const invRepo = app.get(InventoryRepositoryService);
    const couponRepo = app.get(CouponRepositoryService);
    const deliveryRepo = app.get(DeliveryAgentRepositoryService);
    const settingRepo = app.get(SettingRepositoryService);
    const offerRepo = app.get(OfferRepositoryService);
    const testRepo = app.get(MedicalTestRepositoryService);
    const requestRepo = app.get(PharmacyRequestRepositoryService);
    const addressRepo = app.get(AddressRepositoryService);
    const notificationRepo = app.get(NotificationRepositoryService);
    const hashSecurity = app.get(HashSecurity);

    // 1. Seed Privileges
    const privilegeSeeds = [
      { key: 'users:manage', name: 'Manage Users', module: 'users' },
      { key: 'roles:manage', name: 'Manage Roles & Privileges', module: 'rbac' },
      { key: 'pharmacies:approve', name: 'Approve Pharmacy Applications', module: 'pharmacies' },
      { key: 'catalog:write', name: 'Manage Medicines, Categories & Brands', module: 'catalog' },
      { key: 'inventory:write', name: 'Manage Pharmacy Inventory & Batches', module: 'inventory' },
      { key: 'orders:manage', name: 'Manage Order Preparation & Fulfillment', module: 'orders' },
      { key: 'prescriptions:review', name: 'Pharmacist Review Prescriptions', module: 'prescriptions' },
      { key: 'payments:refund', name: 'Issue Refunds', module: 'payments' },
      { key: 'delivery:execute', name: 'Execute Delivery Tasks', module: 'delivery' },
      { key: 'support:manage', name: 'Manage Tickets, Complaints & Moderation', module: 'support' },
      { key: 'reports:read', name: 'View Analytics & Export Reports', module: 'reports' },
    ];

    const privilegeIdsByKey = new Map<string, Types.ObjectId>();
    for (const p of privilegeSeeds) {
      let doc = await privRepo.findOne({ filter: { key: p.key } });
      if (!doc) {
        doc = await privRepo.create({ ...p, description: p.name });
      }
      privilegeIdsByKey.set(p.key, doc._id);
    }

    // 2. Seed Roles
    const roleSpecs: { slug: RoleSlug; name: string; keys: string[] }[] = [
      {
        slug: RoleSlug.SUPER_ADMIN,
        name: 'Super Administrator',
        keys: privilegeSeeds.map((p) => p.key),
      },
      {
        slug: RoleSlug.ADMIN,
        name: 'Platform Administrator',
        keys: privilegeSeeds.map((p) => p.key),
      },
      {
        slug: RoleSlug.PHARMACY_OWNER,
        name: 'Pharmacy Owner',
        keys: ['inventory:write', 'orders:manage', 'prescriptions:review', 'reports:read'],
      },
      {
        slug: RoleSlug.PHARMACIST,
        name: 'Licensed Pharmacist',
        keys: ['inventory:write', 'orders:manage', 'prescriptions:review'],
      },
      {
        slug: RoleSlug.CUSTOMER,
        name: 'Customer',
        keys: [],
      },
      {
        slug: RoleSlug.DELIVERY_AGENT,
        name: 'Delivery Agent',
        keys: ['delivery:execute'],
      },
      {
        slug: RoleSlug.SUPPORT_AGENT,
        name: 'Support & Compliance Agent',
        keys: ['support:manage', 'reports:read'],
      },
    ];

    const roleIds = new Map<RoleSlug, Types.ObjectId>();
    for (const r of roleSpecs) {
      let roleDoc = await roleRepo.findOne({ filter: { slug: r.slug } });
      const privIds = r.keys
        .map((k) => privilegeIdsByKey.get(k))
        .filter((id): id is Types.ObjectId => Boolean(id));
      if (!roleDoc) {
        roleDoc = await roleRepo.create({
          name: r.name,
          slug: r.slug,
          description: `${r.name} system role`,
          privilegeIds: privIds,
          isSystem: true,
        });
      }
      roleIds.set(r.slug, roleDoc._id);
    }

    // 3. Seed Users (idempotent check)
    const defaultPass = process.env.SEED_DEFAULT_PASSWORD || 'PharmezPass123!';
    const passwordHash = await hashSecurity.hashPassword(defaultPass);

    const ensureUser = async (spec: {
      name: string;
      email: string;
      phone: string;
      role: RoleSlug;
    }) => {
      let user = await userRepo.findOne({ filter: { email: spec.email } });
      if (!user) {
        user = await userRepo.create({
          name: spec.name,
          email: spec.email,
          phone: spec.phone,
          passwordHash,
          role: spec.role,
          roleId: roleIds.get(spec.role),
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          phoneVerified: true,
        });
      }
      return user;
    };

    const adminUser = await ensureUser({
      name: 'Pharmez Admin',
      email: 'admin@pharmez.eg',
      phone: '+201000000001',
      role: RoleSlug.SUPER_ADMIN,
    });
    const ownerUser = await ensureUser({
      name: 'Dr. Karim Mansour',
      email: 'pharmacy@pharmez.eg',
      phone: '+201000000002',
      role: RoleSlug.PHARMACY_OWNER,
    });
    const pharmacistUser = await ensureUser({
      name: 'Dr. Nadia Kamal',
      email: 'pharmacist@pharmez.eg',
      phone: '+201000000003',
      role: RoleSlug.PHARMACIST,
    });
    const customerUser = await ensureUser({
      name: 'Salma El-Masry',
      email: 'customer@pharmez.eg',
      phone: '+201000000004',
      role: RoleSlug.CUSTOMER,
    });
    const courierUser = await ensureUser({
      name: 'Tarek Hassan',
      email: 'delivery@pharmez.eg',
      phone: '+201000000005',
      role: RoleSlug.DELIVERY_AGENT,
    });
    await ensureUser({
      name: 'Mona Adel',
      email: 'support@pharmez.eg',
      phone: '+201000000006',
      role: RoleSlug.SUPPORT_AGENT,
    });
    const owner2User = await ensureUser({
      name: 'Dr. Hany Girgis',
      email: 'zamalek.pharmacy@pharmez.eg',
      phone: '+201000000007',
      role: RoleSlug.PHARMACY_OWNER,
    });
    const applicantUser = await ensureUser({
      name: 'Dr. Dina Soliman',
      email: 'applicant@pharmez.eg',
      phone: '+201000000008',
      role: RoleSlug.CUSTOMER,
    });

    // 4. Seed Pharmacy & Staff
    let pharmacy = await pharmacyRepo.findOne({
      filter: { slug: 'maadi-green-care-pharmacy' },
    });
    if (!pharmacy) {
      pharmacy = await pharmacyRepo.create({
        name: 'Maadi Green Care Pharmacy',
        nameAr: 'صيدلية جرين كير المعادي',
        slug: 'maadi-green-care-pharmacy',
        ownerId: ownerUser._id,
        licenseNumber: 'EG-MOH-10421',
        phone: '+20223581010',
        email: 'pharmacy@pharmez.eg',
        address: '14 Road 9, Maadi',
        city: 'Maadi',
        governorate: 'Cairo',
        location: { type: 'Point', coordinates: [31.258, 29.96] },
        workingHours: [
          { day: 'Saturday', openTime: '08:00', closeTime: '23:59', isClosed: false },
          { day: 'Sunday', openTime: '08:00', closeTime: '23:59', isClosed: false },
        ],
        isApproved: true,
        isActive: true,
        isOpen: true,
        codEnabled: true,
        deliveryFee: 25,
        deliveryTimeMinutes: 30,
      });

      await Promise.all([
        userRepo.updateOne({
          filter: { _id: ownerUser._id },
          update: { pharmacyId: pharmacy._id },
        }),
        userRepo.updateOne({
          filter: { _id: pharmacistUser._id },
          update: { pharmacyId: pharmacy._id },
        }),
        staffRepo.create({
          pharmacyId: pharmacy._id,
          userId: ownerUser._id,
          staffRole: PharmacyStaffRole.OWNER,
          permissions: ['inventory:write', 'orders:manage', 'prescriptions:review', 'reports:read'],
          status: PharmacyStaffStatus.ACTIVE,
          invitedBy: adminUser._id,
        }),
        staffRepo.create({
          pharmacyId: pharmacy._id,
          userId: pharmacistUser._id,
          staffRole: PharmacyStaffRole.PHARMACIST,
          permissions: ['inventory:write', 'orders:manage', 'prescriptions:review'],
          status: PharmacyStaffStatus.ACTIVE,
          invitedBy: ownerUser._id,
        }),
      ]);
    }

    // Second approved pharmacy
    let pharmacy2 = await pharmacyRepo.findOne({
      filter: { slug: 'zamalek-medexpress-pharmacy' },
    });
    if (!pharmacy2) {
      pharmacy2 = await pharmacyRepo.create({
        name: 'Zamalek MedExpress Pharmacy',
        nameAr: 'صيدلية ميد إكسبريس الزمالك',
        slug: 'zamalek-medexpress-pharmacy',
        ownerId: owner2User._id,
        licenseNumber: 'EG-MOH-10988',
        phone: '+20227359090',
        email: 'zamalek.pharmacy@pharmez.eg',
        address: '8 Brazil St, Zamalek',
        city: 'Zamalek',
        governorate: 'Cairo',
        location: { type: 'Point', coordinates: [31.221, 30.061] },
        workingHours: [
          { day: 'Saturday', openTime: '09:00', closeTime: '23:59', isClosed: false },
          { day: 'Sunday', openTime: '09:00', closeTime: '23:59', isClosed: false },
        ],
        isApproved: true,
        isActive: true,
        isOpen: true,
        codEnabled: true,
        deliveryFee: 30,
        deliveryTimeMinutes: 35,
      });

      await userRepo.updateOne({
        filter: { _id: owner2User._id },
        update: { pharmacyId: pharmacy2._id },
      });
      await staffRepo.create({
        pharmacyId: pharmacy2._id,
        userId: owner2User._id,
        staffRole: PharmacyStaffRole.OWNER,
        permissions: ['inventory:write', 'orders:manage', 'prescriptions:review', 'reports:read'],
        status: PharmacyStaffStatus.ACTIVE,
        invitedBy: adminUser._id,
      });
    }

    // Seed pending onboarding request for Admin Review workflow
    const existingPendingReq = await requestRepo.findOne({
      filter: { licenseNumber: 'EG-MOH-55102' },
    });
    if (!existingPendingReq) {
      await requestRepo.create({
        applicantId: applicantUser._id,
        pharmacyName: 'Heliopolis Horizon Pharmacy',
        pharmacyNameAr: 'صيدلية هورايزون مصر الجديدة',
        licenseNumber: 'EG-MOH-55102',
        licenseDocumentKey: 'private/licenses/moh-55102.pdf',
        phone: '+20224189012',
        address: '45 Al-Thawra St, Heliopolis',
        city: 'Heliopolis',
        governorate: 'Cairo',
        location: { type: 'Point', coordinates: [31.33, 30.088] },
        status: PharmacyRequestStatus.PENDING,
      });
    }

    // 5. Seed Delivery Agent Profile
    const existingCourier = await deliveryRepo.findOne({
      filter: { userId: courierUser._id },
    });
    if (!existingCourier) {
      await deliveryRepo.create({
        userId: courierUser._id,
        vehicleType: 'motorcycle',
        licensePlate: 'CAI-5520',
        isAvailable: true,
        status: DeliveryAgentStatus.ACTIVE,
      });
    }

    // Seed Customer Saved Address
    const existingAddr = await addressRepo.findOne({
      filter: { userId: customerUser._id, isDeleted: { $ne: true } },
    });
    if (!existingAddr) {
      await addressRepo.create({
        userId: customerUser._id,
        label: 'Home',
        governorate: 'Cairo',
        city: 'Maadi',
        street: 'Road 9, Degla',
        building: '24B',
        floor: '3',
        apartment: '6',
        phone: '+201000000004',
        notes: 'Ring bell twice',
        location: { type: 'Point', coordinates: [31.258, 29.96] },
        isDefault: true,
      });
    }

    // 6. Seed Categories, Brands, Medicines & Inventory
    const ensureCat = async (spec: {
      slug: string;
      name: string;
      nameAr: string;
      description: string;
    }) => {
      let c = await catRepo.findOne({ filter: { slug: spec.slug } });
      if (!c) c = await catRepo.create(spec);
      return c;
    };

    const catVit = await ensureCat({
      name: 'Vitamins & Supplements',
      nameAr: 'الفيتامينات والمكملات الغذائية',
      slug: 'vitamins-supplements',
      description: 'Daily multivitamins, vitamin D3, zinc, and mineral supplements',
    });
    const catCardio = await ensureCat({
      name: 'Cardiology & Blood Pressure',
      nameAr: 'القلب وضغط الدم',
      slug: 'cardiology',
      description: 'Prescription cardiovascular therapies requiring pharmacist verification',
    });
    const catSkin = await ensureCat({
      name: 'Skin Essentials',
      nameAr: 'العناية بالبشرة',
      slug: 'skin-essentials',
      description: 'Dermatologist-tested moisturizers, sunscreens, and gentle cleansers',
    });
    const catCold = await ensureCat({
      name: 'Cold & Flu Care',
      nameAr: 'البرد والإنفلونزا',
      slug: 'cold-flu-care',
      description: 'Rapid relief syrups, analgesics, nasal sprays, and lozenges',
    });

    const ensureBrand = async (spec: {
      slug: string;
      name: string;
      nameAr: string;
      country: string;
    }) => {
      let b = await brandRepo.findOne({ filter: { slug: spec.slug } });
      if (!b) b = await brandRepo.create(spec);
      return b;
    };

    const brand = await ensureBrand({
      name: 'Pharmez Care Labs',
      nameAr: 'مختبرات فارميز كير',
      slug: 'pharmez-labs',
      country: 'Egypt',
    });
    const brandGsk = await ensureBrand({
      name: 'GSK Consumer Health',
      nameAr: 'جي إس كيه للعناية الصحية',
      slug: 'gsk-consumer',
      country: 'United Kingdom',
    });
    const brandSanofi = await ensureBrand({
      name: 'Sanofi Aventis',
      nameAr: 'سانوفي أفينتس',
      slug: 'sanofi-aventis',
      country: 'France',
    });

    const medSpecs = [
      {
        name: 'VitalEase Multivitamins + D3',
        nameAr: 'فيتإيز مالتي فيتامين + د3',
        slug: 'vitalease-multivitamins-d3',
        genericName: 'Multivitamin Complex + Cholecalciferol',
        activeIngredients: ['Vitamin D3 1000IU', 'Vitamin C 250mg', 'Zinc 15mg'],
        categoryId: catVit._id,
        brandId: brand._id,
        dosageForm: DosageForm.CAPSULE,
        strength: '1000 IU',
        packSize: '30 Capsules',
        requiresPrescription: false,
        basePrice: 245,
        qty1: 60,
        price1: 245,
        orig1: 280,
        expiry1: new Date('2028-05-01T00:00:00.000Z'),
        qty2: 35,
        price2: 255,
      },
      {
        name: 'Panadol Extra 500mg',
        nameAr: 'بانادول إكسترا 500 مجم',
        slug: 'panadol-extra-500mg',
        genericName: 'Paracetamol + Caffeine',
        activeIngredients: ['Paracetamol 500mg', 'Caffeine 65mg'],
        categoryId: catCold._id,
        brandId: brandGsk._id,
        dosageForm: DosageForm.TABLET,
        strength: '500mg',
        packSize: '24 Film-Coated Tablets',
        requiresPrescription: false,
        basePrice: 85,
        qty1: 8, // Low stock trigger
        price1: 85,
        orig1: 95,
        expiry1: new Date(Date.now() + 25 * 86400000), // Expiring soon trigger
        qty2: 40,
        price2: 90,
      },
      {
        name: 'BronchoCalm Cough & Chest Syrup',
        nameAr: 'شراب برونكوكالم للسعال',
        slug: 'bronchocalm-cough-syrup',
        genericName: 'Hedera Helix + Thyme Extract',
        activeIngredients: ['Ivy Leaf Extract 70mg', 'Thyme Oil 20mg'],
        categoryId: catCold._id,
        brandId: brand._id,
        dosageForm: DosageForm.SYRUP,
        strength: '120ml',
        packSize: '120ml Bottle',
        requiresPrescription: false,
        basePrice: 130,
        qty1: 30,
        price1: 125,
        orig1: 145,
        expiry1: new Date('2028-03-15T00:00:00.000Z'),
        qty2: 20,
        price2: 135,
      },
      {
        name: 'DermaShield Barrier Repair Cream',
        nameAr: 'كريم ديرماشيلد لترميم البشرة',
        slug: 'dermashield-repair-cream',
        genericName: 'Ceramide + Panthenol Emollient',
        activeIngredients: ['Panthenol 5%', 'Ceramide NP', 'Niacinamide'],
        categoryId: catSkin._id,
        brandId: brandSanofi._id,
        dosageForm: DosageForm.CREAM,
        strength: '50g',
        packSize: '50g Tube',
        requiresPrescription: false,
        basePrice: 310,
        qty1: 22,
        price1: 310,
        orig1: 350,
        expiry1: new Date('2028-09-01T00:00:00.000Z'),
        qty2: 18,
        price2: 315,
      },
      {
        name: 'Concor 5mg CardioCare',
        nameAr: 'كونكور 5 مجم للقلب وضغط الدم',
        slug: 'concor-5mg-cardiocare',
        genericName: 'Bisoprolol Fumarate',
        activeIngredients: ['Bisoprolol Fumarate 5mg'],
        categoryId: catCardio._id,
        brandId: brandSanofi._id,
        dosageForm: DosageForm.TABLET,
        strength: '5mg',
        packSize: '30 Tablets',
        requiresPrescription: true,
        basePrice: 145,
        qty1: 45,
        price1: 145,
        orig1: 160,
        expiry1: new Date('2028-11-01T00:00:00.000Z'),
        qty2: 28,
        price2: 150,
      },
      {
        name: 'SunVita SPF 50+ Dry Touch Gel',
        nameAr: 'صن فيتا واقي شمس جل 50+',
        slug: 'sunvita-spf50-gel',
        genericName: 'Broad-Spectrum UV Filter + Vitamin E',
        activeIngredients: ['Tinosorb S', 'Tocopherol Vitamin E'],
        categoryId: catSkin._id,
        brandId: brand._id,
        dosageForm: DosageForm.CREAM,
        strength: '50+',
        packSize: '50ml Pump',
        requiresPrescription: false,
        basePrice: 390,
        qty1: 19,
        price1: 375,
        orig1: 420,
        expiry1: new Date('2028-07-20T00:00:00.000Z'),
        qty2: 14,
        price2: 395,
      },
    ];

    for (const spec of medSpecs) {
      let med = await medRepo.findOne({ filter: { slug: spec.slug } });
      if (!med) {
        med = await medRepo.create({
          name: spec.name,
          nameAr: spec.nameAr,
          slug: spec.slug,
          genericName: spec.genericName,
          activeIngredients: spec.activeIngredients,
          categoryId: spec.categoryId,
          brandId: spec.brandId,
          dosageForm: spec.dosageForm,
          strength: spec.strength,
          packSize: spec.packSize,
          requiresPrescription: spec.requiresPrescription,
          basePrice: spec.basePrice,
          description: `${spec.name} (${spec.genericName}) clinically sourced from licensed distributors.`,
          descriptionAr: `${spec.nameAr} — دواء معتمد ومفحوص الجودة.`,
          isActive: true,
        });
      }

      const inv1 = await invRepo.findOne({
        filter: { pharmacyId: pharmacy._id, medicineId: med._id },
      });
      if (!inv1) {
        await invRepo.create({
          pharmacyId: pharmacy._id,
          medicineId: med._id,
          sellingPrice: spec.price1,
          originalPrice: spec.orig1,
          quantity: spec.qty1,
          reservedQuantity: 0,
          lowStockThreshold: 12,
          batches: [
            {
              batchNumber: `B-${spec.slug.slice(0, 4).toUpperCase()}-01`,
              quantity: spec.qty1,
              expiryDate: spec.expiry1,
              receivedAt: new Date(),
            },
          ],
          nearestExpiryDate: spec.expiry1,
          isAvailable: true,
        });
      }

      const inv2 = await invRepo.findOne({
        filter: { pharmacyId: pharmacy2._id, medicineId: med._id },
      });
      if (!inv2) {
        await invRepo.create({
          pharmacyId: pharmacy2._id,
          medicineId: med._id,
          sellingPrice: spec.price2,
          quantity: spec.qty2,
          reservedQuantity: 0,
          lowStockThreshold: 10,
          batches: [
            {
              batchNumber: `B-${spec.slug.slice(0, 4).toUpperCase()}-02`,
              quantity: spec.qty2,
              expiryDate: new Date('2028-10-01T00:00:00.000Z'),
              receivedAt: new Date(),
            },
          ],
          nearestExpiryDate: new Date('2028-10-01T00:00:00.000Z'),
          isAvailable: true,
        });
      }
    }

    // Seed Offers
    const offerCount = await offerRepo.countDocuments({});
    if (offerCount === 0) {
      await offerRepo.create({
        title: 'Winter Immunity Bundle — 15% OFF',
        titleAr: 'باقة المناعة الشتوية — خصم 15%',
        description: 'Save 15% on Vitamin D3, Zinc & Cold Care essentials at Maadi Green Care.',
        pharmacyId: pharmacy._id,
        discountPercentage: 15,
        startsAt: new Date('2025-01-01T00:00:00.000Z'),
        expiresAt: new Date('2029-12-31T23:59:59.000Z'),
        isActive: true,
      });
    }

    // Seed Diagnostic Medical Tests
    const testCount = await testRepo.countDocuments({});
    if (testCount === 0) {
      await testRepo.create({
        name: 'Complete Blood Count (CBC)',
        nameAr: 'صورة دم كاملة',
        slug: 'complete-blood-count-cbc',
        category: 'Hematology',
        sampleType: 'Venous Blood',
        preparationNotes: 'No fasting required. Home phlebotomy visit included.',
        price: 260,
        turnaroundHours: 12,
        pharmacyId: pharmacy._id,
        isActive: true,
      });
      await testRepo.create({
        name: 'Vitamin D (25-OH) & Calcium Panel',
        nameAr: 'تحليل فيتامين د والكالسيوم',
        slug: 'vitamin-d-25-oh-panel',
        category: 'Wellness',
        sampleType: 'Venous Blood',
        preparationNotes: 'Morning sample recommended.',
        price: 580,
        turnaroundHours: 24,
        pharmacyId: pharmacy._id,
        isActive: true,
      });
    }

    // Seed Welcome Notification for Customer & Pharmacy
    const notifCount = await notificationRepo.countDocuments({});
    if (notifCount === 0) {
      await notificationRepo.create({
        recipientId: customerUser._id,
        targetRole: RoleSlug.CUSTOMER,
        type: NotificationType.SYSTEM,
        title: 'Welcome to Pharmez Live Storefront',
        titleAr: 'مرحباً بك في صيدليات فارميز',
        body: 'Browse verified neighborhood pharmacies and use code CARE10 at checkout.',
        bodyAr: 'تصفح الصيدليات المعتمدة واستخدم كود CARE10 عند الدفع.',
        href: '/medicines',
        dedupeKey: 'seed-welcome-customer',
      });
    }

    // 7. Seed Coupon & Settings
    const existingCoupon = await couponRepo.findOne({ filter: { code: 'CARE10' } });
    if (!existingCoupon) {
      await couponRepo.create({
        code: 'CARE10',
        description: '10% discount on orders of 100 EGP or more',
        descriptionAr: 'خصم 10% على الطلبات من 100 جنيه',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 10,
        maxDiscountAmount: 100,
        minOrderAmount: 100,
        usageLimit: 1000,
        perCustomerLimit: 5,
        startsAt: new Date('2025-01-01T00:00:00.000Z'),
        expiresAt: new Date('2029-12-31T23:59:59.000Z'),
        isActive: true,
      });
    }

    const settings = await settingRepo.findOne({ filter: { key: 'platform' } });
    if (!settings) {
      await settingRepo.create({
        key: 'platform',
        platformName: 'Pharmez',
        defaultCurrency: 'EGP',
        defaultDeliveryFee: 25,
        codGlobalEnabled: true,
        taxRatePercent: 0,
        reservationTimeoutMinutes: 30,
        banners: [
          {
            id: 'banner-1',
            title: '24/7 Licensed Pharmacies Across Egypt',
            titleAr: 'صيدليات مرخصة على مدار الساعة',
            subtitle: 'Verified medicines & live pharmacist chat.',
            imageUrl: '/assets/images/hero-showcase-1.jpg',
            href: '/medicines',
            isActive: true,
          },
        ],
        serviceAreas: [
          { governorate: 'Cairo', city: 'Maadi', deliveryFee: 25, isActive: true },
          { governorate: 'Cairo', city: 'Zamalek', deliveryFee: 30, isActive: true },
          { governorate: 'Giza', city: 'Dokki', deliveryFee: 25, isActive: true },
        ],
      });
    }

    logger.log(
      'Seed completed successfully (roles, privileges, admin/pharmacy/customer/delivery/support accounts, catalog, inventory, coupon, settings).',
    );
  } finally {
    await app.close();
  }
}

void bootstrapSeed();
