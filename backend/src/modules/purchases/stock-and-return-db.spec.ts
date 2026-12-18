import { execFileSync } from 'child_process';
import * as path from 'path';
import * as bcrypt from 'bcryptjs';
import { BusinessType, IndustryType } from '@nirvagam/shared';
import { PrismaClient as TenantPrismaClient } from '@prisma/tenant-client';
import { TenantDatabaseService } from '../../tenancy/tenant-database.service';
import { seedTenantData } from '../../tenancy/tenant-seed';
import { safeCreateTestSchema, safeDropTestSchema } from '../../tenancy/tests/test-schema-guard';
import { ProductsService } from '../products/products.service';
import { AccountingService } from '../accounting/accounting.service';
import { PurchaseCoreService } from './services/purchase-core.service';
import { PurchaseAdjustmentsService } from './services/purchase-adjustments.service';

describe('DB-Backed Stock Movements & Purchase Return Valuation (nirvagam_test_db)', () => {
  const SCHEMA = 't_test_stock_e2e';
  let tenantDb: TenantDatabaseService;
  let tenantPrisma: TenantPrismaClient;
  let businessId: string;
  let branchId: string;
  let userId: string;
  let authUser: any;

  beforeAll(async () => {
    tenantDb = new TenantDatabaseService();
    await tenantDb.onModuleInit();
    const pool = tenantDb.getPool();
    await safeDropTestSchema(pool, SCHEMA);
    await safeCreateTestSchema(pool, SCHEMA);

    const url = new URL(process.env.DATABASE_URL!);
    url.searchParams.set('schema', SCHEMA);
    url.searchParams.delete('pgbouncer');
    const backendDir = path.resolve(__dirname, '../../..');
    execFileSync(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['prisma', 'migrate', 'deploy', '--schema', path.join(backendDir, 'prisma/tenant/schema.prisma')],
      {
        cwd: backendDir,
        env: { ...process.env, DATABASE_URL: url.toString() },
        shell: process.platform === 'win32',
        stdio: 'pipe',
      },
    );

    tenantPrisma = new TenantPrismaClient({ datasources: { db: { url: url.toString() } } });
    await tenantPrisma.$connect();

    const hash = await bcrypt.hash('TestPass@123', 4);
    const seeded = await seedTenantData(tenantPrisma, {
      tenantId: '01a28800-0000-7000-8000-000000000001',
      legalName: 'Stock E2E Test Biz',
      tradeName: 'Stock E2E Test',
      businessType: BusinessType.PRIVATE_LIMITED,
      industry: IndustryType.RETAIL,
      addressLine1: '1 Test St',
      city: 'Chennai',
      state: 'Tamil Nadu',
      stateCode: '33',
      pincode: '600001',
      branches: [
        {
          code: 'HQ',
          name: 'Head Office',
          isHeadOffice: true,
          addressLine1: '1 Test St',
          city: 'Chennai',
          state: 'Tamil Nadu',
          stateCode: '33',
          pincode: '600001',
        },
      ],
      ownerEmail: 'stock.e2e@example.com',
      ownerPasswordHash: hash,
      ownerFirstName: 'Stock',
      ownerLastName: 'Tester',
    });

    businessId = seeded.businessId;
    branchId = seeded.defaultBranchId;
    userId = seeded.ownerUserId;
    authUser = {
      id: userId,
      businessId,
      branchId,
      branchIds: [branchId],
      isHeadOffice: true,
      roleKeys: ['BUSINESS_OWNER'],
    };
  }, 30000);

  afterAll(async () => {
    if (tenantPrisma) await tenantPrisma.$disconnect();
    if (tenantDb) {
      await safeDropTestSchema(tenantDb.getPool(), SCHEMA);
      await tenantDb.onModuleDestroy();
    }
  });

  it('persists MANUAL_IN, MANUAL_OUT, and RETURN_OUT_DEBIT_NOTE with positive quantities and accurate stock/journal valuation', async () => {
    const accounting = new AccountingService(tenantPrisma as any);
    const products = new ProductsService(tenantPrisma as any, accounting);
    const core = new PurchaseCoreService(tenantPrisma as any, accounting);
    const adjustments = new PurchaseAdjustmentsService(tenantPrisma as any, core, accounting);

    const unit = await tenantPrisma.unit.findFirstOrThrow({ where: { businessId, symbol: 'PCS' } });
    const taxRate = await tenantPrisma.taxRate.findFirstOrThrow({ where: { businessId, isDefault: true } });

    // 1. Opening stock (10 PCS @ 100)
    const prod = await products.create(
      businessId,
      branchId,
      {
        name: 'DB Test Shirt',
        sku: 'DB-SHIRT-001',
        unitId: unit.id,
        taxRateId: taxRate.id,
        purchasePrice: 100,
        mrp: 200,
        retailPrice: 180,
        openingStock: 10,
        branchIds: [branchId],
      } as any,
      authUser,
    );
    const variantId = prod.variants[0].id;

    // 2. Stock adjustment increase (+5)
    await products.stockOperation(
      businessId,
      userId,
      { variantId, branchId, type: 'IN', quantity: 5, reason: 'Restock' },
      authUser,
    );

    // 3. Stock adjustment decrease (-3)
    await products.stockOperation(
      businessId,
      userId,
      { variantId, branchId, type: 'OUT', quantity: 3, reason: 'Damaged' },
      authUser,
    );

    // 4. Create supplier + posted purchase invoice + physical purchase return (2 PCS @ 100 + 18% GST)
    const supplier = await tenantPrisma.supplier.create({
      data: {
        businessId,
        branchId,
        name: 'DB Test Supplier',
        phone: '9876543210',
        addressStreet: '1 Supplier Rd',
        city: 'Chennai',
        state: 'Tamil Nadu',
        stateCode: '33',
        pincode: '600001',
      },
    });
    const inv = await tenantPrisma.purchaseInvoice.create({
      data: {
        businessId,
        branchId,
        supplierId: supplier.id,
        invoiceNumber: 'PI-DB-001',
        supplierBillNumber: 'SB-DB-001',
        invoiceDate: new Date(),
        dueDate: new Date(),
        status: 'APPROVED',
        taxableAmount: 1000,
        cgstAmount: 90,
        sgstAmount: 90,
        totalTax: 180,
        grandTotal: 1180,
        balanceAmount: 1180,
        createdById: userId,
      },
    });
    const pr = await tenantPrisma.purchaseReturn.create({
      data: {
        businessId,
        branchId,
        supplierId: supplier.id,
        purchaseInvoiceId: inv.id,
        returnNumber: 'PR-DB-001',
        returnDate: new Date(),
        status: 'DRAFT',
        noteType: 'PURCHASE_DEBIT_NOTE',
        physicalReturn: true,
        gstAdjustmentEligible: true,
        taxableAmount: 200,
        cgstAmount: 18,
        sgstAmount: 18,
        totalTax: 36,
        grandTotal: 236,
        createdById: userId,
        items: {
          create: [
            {
              variantId,
              itemName: 'DB Test Shirt',
              unit: 'PCS',
              quantity: 2,
              unitRate: 100,
              taxableValue: 200,
              taxRate: 18,
              cgstAmount: 18,
              sgstAmount: 18,
              totalAmount: 236,
            },
          ],
        },
      },
    });

    await adjustments.postAdjustment(authUser, pr.id);

    // Assert persisted stock_movements
    const movements = await tenantPrisma.stockMovement.findMany({
      where: { branchId, variantId },
      orderBy: { createdAt: 'asc' },
    });
    expect(movements.map((m) => ({ type: m.type, qty: Number(m.quantity) }))).toEqual([
      { type: 'MANUAL_IN', qty: 10 },
      { type: 'MANUAL_IN', qty: 5 },
      { type: 'MANUAL_OUT', qty: 3 },
      { type: 'RETURN_OUT_DEBIT_NOTE', qty: 2 },
    ]);

    // Assert stock_balance: 10 + 5 - 3 - 2 = 10
    const balance = await tenantPrisma.stockBalance.findUniqueOrThrow({
      where: { branchId_variantId: { branchId, variantId } },
    });
    expect(Number(balance.quantity)).toBe(10);
    expect(Number(balance.averageCost)).toBe(100);

    // Assert balanced journal entry for purchase return (236 debit == 236 credit)
    const je = await tenantPrisma.journalEntry.findFirstOrThrow({
      where: { businessId, branchId, sourceType: 'PURCHASE_DEBIT_NOTE', sourceId: pr.id },
      include: { lines: true },
    });
    const debitSum = je.lines.reduce((s, l) => s + Number(l.debit), 0);
    const creditSum = je.lines.reduce((s, l) => s + Number(l.credit), 0);
    expect(debitSum).toBe(236);
    expect(creditSum).toBe(236);
  }, 30000);
});
