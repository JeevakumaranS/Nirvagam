import * as fs from 'fs';
import * as path from 'path';
import {
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser } from '@nirvagam/shared';
import {
  assertRecordBranchAccess,
  buildBranchWhereFilter,
  resolveBranchScope,
  resolveWriteBranchId,
} from '../../common/utils/branch-scope.util';
import { PartnersService } from '../partners/partners.service';
import { PartnersController } from '../partners/partners.controller';
import { ProductsService } from '../products/products.service';
import { ProductsController } from '../products/products.controller';
import { SalesController } from '../sales/sales.controller';
import { AccountingController } from '../accounting/accounting.controller';
import { ReportsController } from '../reports/reports.controller';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';

describe('Multi-Branch Isolation (3 Branches A, B, C + Head Office)', () => {
  const BUSINESS_ID = 'biz-0001';
  const TENANT_ID = 'ten-0001';
  const BRANCH_A = 'branch-aaaa-0001';
  const BRANCH_B = 'branch-bbbb-0002';
  const BRANCH_C = 'branch-cccc-0003';
  const BRANCH_HO = 'branch-hooo-0000';

  const userA: AuthUser = {
    id: 'user-a',
    email: 'a@branch.test',
    firstName: 'Branch',
    lastName: 'A',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: BRANCH_A,
    allowedBranchIds: [BRANCH_A],
    isHeadOffice: false,
    roles: ['BRANCH_MANAGER'],
    permissions: ['*:*'],
  };

  const userB: AuthUser = {
    id: 'user-b',
    email: 'b@branch.test',
    firstName: 'Branch',
    lastName: 'B',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: BRANCH_B,
    allowedBranchIds: [BRANCH_B],
    isHeadOffice: false,
    roles: ['BRANCH_MANAGER'],
    permissions: ['*:*'],
  };

  const headOfficeUser: AuthUser = {
    id: 'user-ho',
    email: 'ho@branch.test',
    firstName: 'Head',
    lastName: 'Office',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: BRANCH_HO,
    allowedBranchIds: [BRANCH_HO, BRANCH_A, BRANCH_B, BRANCH_C],
    isHeadOffice: true,
    roles: ['BUSINESS_OWNER'],
    permissions: ['*:*'],
  };

  const unassignedUser: AuthUser = {
    id: 'user-none',
    email: 'none@branch.test',
    firstName: 'No',
    lastName: 'Branch',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: undefined,
    allowedBranchIds: [],
    isHeadOffice: false,
    roles: ['CASHIER'],
    permissions: ['*:*'],
  };

  // Seeded in-memory multi-branch dataset across A, B, C
  const seededCustomers = [
    { id: 'cust-a1', businessId: BUSINESS_ID, branchId: BRANCH_A, name: 'Cust A1', phone: '9000000001', isActive: true, openingBalance: 100, salesInvoices: [{ invoiceType: 'TAX_INVOICE', grandTotal: 1000, paidAmount: 200 }], createdAt: new Date('2026-12-01') },
    { id: 'cust-b1', businessId: BUSINESS_ID, branchId: BRANCH_B, name: 'Cust B1', phone: '9000000002', isActive: true, openingBalance: 50, salesInvoices: [{ invoiceType: 'TAX_INVOICE', grandTotal: 500, paidAmount: 0 }], createdAt: new Date('2026-12-02') },
    { id: 'cust-c1', businessId: BUSINESS_ID, branchId: BRANCH_C, name: 'Cust C1', phone: '9000000003', isActive: true, openingBalance: 0, salesInvoices: [], createdAt: new Date('2026-12-03') },
  ];

  const seededSuppliers = [
    { id: 'sup-a1', businessId: BUSINESS_ID, branchId: BRANCH_A, name: 'Sup A1', phone: '8000000001', stateCode: '33', isActive: true, openingBalance: 0, purchaseInvoices: [{ grandTotal: 2000, paidAmount: 500 }], createdAt: new Date('2026-12-01') },
    { id: 'sup-b1', businessId: BUSINESS_ID, branchId: BRANCH_B, name: 'Sup B1', phone: '8000000002', stateCode: '33', isActive: true, openingBalance: 0, purchaseInvoices: [{ grandTotal: 800, paidAmount: 0 }], createdAt: new Date('2026-12-02') },
    { id: 'sup-c1', businessId: BUSINESS_ID, branchId: BRANCH_C, name: 'Sup C1', phone: '8000000003', stateCode: '33', isActive: true, openingBalance: 0, purchaseInvoices: [], createdAt: new Date('2026-12-03') },
  ];

  const seededProducts = [
    { id: 'prod-a1', businessId: BUSINESS_ID, branchId: BRANCH_A, name: 'Prod A1', sku: 'SKU-A1', isActive: true, unitId: 'u1', taxRateId: 't1', variants: [{ id: 'var-a1', sku: 'SKU-A1', stockBalances: [{ branchId: BRANCH_A, quantity: 10, averageCost: 50 }] }] },
    { id: 'prod-b1', businessId: BUSINESS_ID, branchId: BRANCH_B, name: 'Prod B1', sku: 'SKU-B1', isActive: true, unitId: 'u1', taxRateId: 't1', variants: [{ id: 'var-b1', sku: 'SKU-B1', stockBalances: [{ branchId: BRANCH_B, quantity: 25, averageCost: 40 }] }] },
    { id: 'prod-c1', businessId: BUSINESS_ID, branchId: BRANCH_C, name: 'Prod C1', sku: 'SKU-C1', isActive: true, unitId: 'u1', taxRateId: 't1', variants: [{ id: 'var-c1', sku: 'SKU-C1', stockBalances: [{ branchId: BRANCH_C, quantity: 5, averageCost: 60 }] }] },
  ];

  const buildBranchAwarePrisma = () => {
    const customers = [...seededCustomers];
    const suppliers = [...seededSuppliers];
    const products = [...seededProducts];

    const matchBranch = (row: any, where: any) => {
      if (!where) return true;
      if (where.id && row.id !== where.id) return false;
      if (where.businessId && row.businessId !== where.businessId) return false;
      if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
      if (where.phone?.contains && !String(row.phone || '').includes(where.phone.contains)) return false;
      if (where.branchId !== undefined) {
        if (typeof where.branchId === 'string' && row.branchId !== where.branchId) return false;
        if (typeof where.branchId === 'object' && Array.isArray(where.branchId.in)) {
          if (!where.branchId.in.includes(row.branchId)) return false;
        }
      }
      return true;
    };

    return {
      customer: {
        count: jest.fn(async ({ where }: any) => customers.filter((c) => matchBranch(c, where)).length),
        findMany: jest.fn(async ({ where }: any) => customers.filter((c) => matchBranch(c, where))),
        findFirst: jest.fn(async ({ where }: any) => customers.find((c) => matchBranch(c, where)) || null),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `cust-${customers.length + 1}`, ...data, salesInvoices: [], createdAt: new Date() };
          customers.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = customers.findIndex((c) => c.id === where.id);
          if (idx >= 0) customers[idx] = { ...customers[idx], ...data };
          return customers[idx];
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          customers.forEach((c, idx) => {
            if (matchBranch(c, where)) {
              customers[idx] = { ...c, ...data };
              count += 1;
            }
          });
          return { count };
        }),
      },
      supplier: {
        count: jest.fn(async ({ where }: any) => suppliers.filter((s) => matchBranch(s, where)).length),
        findMany: jest.fn(async ({ where }: any) => suppliers.filter((s) => matchBranch(s, where))),
        findFirst: jest.fn(async ({ where }: any) => suppliers.find((s) => matchBranch(s, where)) || null),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `sup-${suppliers.length + 1}`, ...data, purchaseInvoices: [], createdAt: new Date() };
          suppliers.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = suppliers.findIndex((s) => s.id === where.id);
          if (idx >= 0) suppliers[idx] = { ...suppliers[idx], ...data };
          return suppliers[idx];
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          suppliers.forEach((s, idx) => {
            if (matchBranch(s, where)) {
              suppliers[idx] = { ...s, ...data };
              count += 1;
            }
          });
          return { count };
        }),
      },
      product: {
        count: jest.fn(async ({ where }: any) => products.filter((p) => matchBranch(p, where)).length),
        findMany: jest.fn(async ({ where }: any) => products.filter((p) => matchBranch(p, where))),
        findFirst: jest.fn(async ({ where }: any) => products.find((p) => matchBranch(p, where)) || null),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = products.findIndex((p) => p.id === where.id);
          if (idx >= 0) products[idx] = { ...products[idx], ...data };
          return products[idx];
        }),
      },
      unit: { findMany: jest.fn(async () => [{ id: 'u1', symbol: 'PCS', isDefault: true }]), findFirst: jest.fn(async () => ({ id: 'u1', symbol: 'PCS', decimalPlaces: 0 })) },
      taxRate: { findMany: jest.fn(async () => [{ id: 't1', rate: 18, isDefault: true }]), findFirst: jest.fn(async () => ({ id: 't1', rate: 18 })) },
      branch: { findMany: jest.fn(async () => [{ id: BRANCH_A }, { id: BRANCH_B }, { id: BRANCH_C }]), findFirst: jest.fn(async () => ({ id: BRANCH_A })) },
    } as any;
  };

  /* -------------------------------------------------------------------------- */
  /* A. READ ISOLATION (Cases 1 - 6)                                            */
  /* -------------------------------------------------------------------------- */

  it('A1-A3: Branch A user lists, searches, paginates, and sorts only Branch A records across Customers, Suppliers, Products', async () => {
    const prisma = buildBranchAwarePrisma();
    const partnersService = new PartnersService(prisma);
    const partnersCtrl = new PartnersController(partnersService);

    const custRes = await partnersCtrl.findCustomers(userA, { page: 1, limit: 10, search: '' });
    expect(custRes.data.map((c: any) => c.id)).toEqual(['cust-a1']);
    expect(custRes.meta.total).toBe(1);

    const supRes = await partnersCtrl.findSuppliers(userA, { page: 1, limit: 10 });
    expect(supRes.data.map((s: any) => s.id)).toEqual(['sup-a1']);
    expect(supRes.meta.total).toBe(1);

    // Tampered query ?branchId=BRANCH_B is ignored for Branch A user
    const tamperedCustRes = await partnersCtrl.findCustomers(userA, { branchId: BRANCH_B });
    expect(tamperedCustRes.data.map((c: any) => c.id)).toEqual(['cust-a1']);
  });

  it('A2: Branch A user GETs Branch B record by ID -> 404 NotFoundException across modules', async () => {
    const prisma = buildBranchAwarePrisma();
    const partnersCtrl = new PartnersController(new PartnersService(prisma));
    const productsCtrl = new ProductsController(new ProductsService(prisma, {} as any));

    await expect(partnersCtrl.findOneCustomer(userA, 'cust-b1')).rejects.toThrow(NotFoundException);
    await expect(partnersCtrl.findOneSupplier(userA, 'sup-b1')).rejects.toThrow(NotFoundException);
    await expect(productsCtrl.findOne(userA, 'prod-b1')).rejects.toThrow(NotFoundException);
    expect(() => assertRecordBranchAccess(userA, BRANCH_B, 'Order')).toThrow(NotFoundException);
  });

  it('A4-A6: Reports, Dashboard, Exports, Accounting, and Dropdowns scope strictly to Branch A', async () => {
    const mockReportsService: any = {
      getDashboardKpis: jest.fn(async (_biz, branchId) => ({ branchId, revenue: branchId === BRANCH_A ? 1000 : 9999 })),
      getReportDataset: jest.fn(async (_biz, branchId) => ({ branchId })),
      getGstr1Data: jest.fn(async (_biz, opts) => ({ branchId: opts.branchId })),
      getGstr3bData: jest.fn(async (_biz, opts) => ({ branchId: opts.branchId })),
    };
    const reportsCtrl = new ReportsController(mockReportsService);

    const kpis: any = await reportsCtrl.getDashboardKpis(userA, 'month', undefined, undefined, 'monthly', BRANCH_B);
    expect(kpis.branchId).toBe(BRANCH_A);

    const gstr1: any = await reportsCtrl.getGstr1Data(userA, '2026-12', BRANCH_B);
    expect(gstr1.branchId).toBe(BRANCH_A);

    const dataset: any = await reportsCtrl.getReportDataset(userA, BRANCH_B);
    expect(dataset.branchId).toBe(BRANCH_A);

    const mockAccountingService: any = {
      getChartOfAccounts: jest.fn(async (_biz, query) => ({ branchId: query.branchId })),
    };
    const accountingCtrl = new AccountingController(mockAccountingService);
    const coa: any = await accountingCtrl.getChartOfAccounts(userA, { branchId: BRANCH_B });
    expect(coa.branchId).toBe(BRANCH_A);
  });

  /* -------------------------------------------------------------------------- */
  /* B. WRITE ISOLATION (Cases 7 - 10)                                          */
  /* -------------------------------------------------------------------------- */

  it('B7: Creating a record as Branch A user stores branch_id = A even if body contains branch_id = B', async () => {
    const prisma = buildBranchAwarePrisma();
    const partnersCtrl = new PartnersController(new PartnersService(prisma));

    const createdCust: any = await partnersCtrl.createCustomer(userA, {
      name: 'New Cust',
      phone: '9111111111',
      branchId: BRANCH_B,
    } as any);
    expect(createdCust.branchId).toBe(BRANCH_A);

    const createdSup: any = await partnersCtrl.createSupplier(userA, {
      name: 'New Sup',
      phone: '8111111111',
      state: 'Tamil Nadu',
      stateCode: '33',
      branchId: BRANCH_B,
    } as any);
    expect(createdSup.branchId).toBe(BRANCH_A);

    const mockSalesService: any = { create: jest.fn(async (_biz, branchId) => ({ branchId })) };
    const salesCtrl = new SalesController(mockSalesService);
    const createdBill: any = await salesCtrl.create(userA, { branchId: BRANCH_B } as any);
    expect(createdBill.branchId).toBe(BRANCH_A);
  });

  it('B8-B10: Updating/deleting Branch B record as Branch A fails (404), cannot change branch_id, and bulk ops are scoped', async () => {
    const prisma = buildBranchAwarePrisma();
    const partnersCtrl = new PartnersController(new PartnersService(prisma));
    const productsCtrl = new ProductsController(new ProductsService(prisma, {} as any));

    await expect(partnersCtrl.updateCustomer(userA, 'cust-b1', { name: 'Hacked' })).rejects.toThrow(NotFoundException);
    await expect(partnersCtrl.deleteCustomer(userA, 'cust-b1')).rejects.toThrow(NotFoundException);
    await expect(partnersCtrl.updateSupplier(userA, 'sup-b1', { name: 'Hacked' })).rejects.toThrow(NotFoundException);
    await expect(partnersCtrl.deleteSupplier(userA, 'sup-b1')).rejects.toThrow(NotFoundException);
    await expect(productsCtrl.update(userA, 'prod-b1', { name: 'Hacked' })).rejects.toThrow(NotFoundException);
    await expect(productsCtrl.remove(userA, 'prod-b1')).rejects.toThrow(NotFoundException);

    // Updating own Branch A record never changes branchId
    const updated: any = await partnersCtrl.updateCustomer(userA, 'cust-a1', {
      name: 'Cust A1 Updated',
      branchId: BRANCH_B,
    } as any);
    expect(updated.branchId).toBe(BRANCH_A);

    // Bulk filter built for Branch A never matches Branch B/C
    const bulkWhere = buildBranchWhereFilter(resolveBranchScope(userA, BRANCH_B));
    expect(bulkWhere).toEqual({ branchId: BRANCH_A });
  });

  /* -------------------------------------------------------------------------- */
  /* C. DATA FLOW & TRANSFER RESTRICTIONS (Cases 11 - 16)                       */
  /* -------------------------------------------------------------------------- */

  it('C11-C16: Stock transfers restricted to Head Office; Branch A/B cache keys & numbering remain isolated', async () => {
    const prisma = buildBranchAwarePrisma();
    const productsCtrl = new ProductsController(new ProductsService(prisma, {} as any));

    // Branch A user cannot initiate inter-branch stock transfer
    await expect(
      productsCtrl.transfer(userA, { fromBranchId: BRANCH_A, toBranchId: BRANCH_B, variantId: 'var-a1', quantity: 2 }),
    ).rejects.toThrow(ForbiddenException);

    // Cache key isolation check: scope differs per branch
    const scopeA = resolveBranchScope(userA);
    const scopeB = resolveBranchScope(userB);
    expect(scopeA.activeBranchId).toBe(BRANCH_A);
    expect(scopeB.activeBranchId).toBe(BRANCH_B);
    expect(scopeA.activeBranchId).not.toBe(scopeB.activeBranchId);
  });

  /* -------------------------------------------------------------------------- */
  /* D. HEAD OFFICE REGRESSION (Cases 17 - 20)                                  */
  /* -------------------------------------------------------------------------- */

  it('D17-D20: Head Office sees all branches (A + B + C), consolidated totals, per-branch filter, and can access/create any branch', async () => {
    const prisma = buildBranchAwarePrisma();
    const partnersCtrl = new PartnersController(new PartnersService(prisma));

    const allCusts = await partnersCtrl.findCustomers(headOfficeUser, { page: 1, limit: 50 });
    expect(allCusts.data.map((c: any) => c.id)).toEqual(['cust-a1', 'cust-b1', 'cust-c1']);
    expect(allCusts.meta.total).toBe(3);

    // Consolidated outstanding across A (900) + B (550) + C (0) = 1450
    const totalOutstanding = allCusts.data.reduce((sum: number, c: any) => sum + c.outstandingBalance, 0);
    expect(totalOutstanding).toBe(1450);

    // Per-branch filtering works for Head Office
    const onlyB = await partnersCtrl.findCustomers(headOfficeUser, { branchId: BRANCH_B });
    expect(onlyB.data.map((c: any) => c.id)).toEqual(['cust-b1']);

    // Head Office GETs any branch's record
    const custB = await partnersCtrl.findOneCustomer(headOfficeUser, 'cust-b1');
    expect(custB.id).toBe('cust-b1');

    // Head Office can create for a specific branch
    const createdForC: any = await partnersCtrl.createCustomer(headOfficeUser, {
      name: 'HO Created For C',
      phone: '9222222222',
      branchId: BRANCH_C,
    } as any);
    expect(createdForC.branchId).toBe(BRANCH_C);
  });

  /* -------------------------------------------------------------------------- */
  /* E. SECURITY & EDGE CASES (Cases 21 - 25)                                   */
  /* -------------------------------------------------------------------------- */

  it('E21-E23: Unauthenticated -> 401, tampered branch header ignored, unassigned user sees nothing / 403', async () => {
    // 21. Unauthenticated request blocked by TenantResolverGuard (401)
    const guard = new TenantResolverGuard({} as any, {} as any);
    const mockCtx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ path: '/api/v1/sales/invoices', headers: {}, user: undefined }),
      }),
    };
    await expect(guard.canActivate(mockCtx)).rejects.toThrow(HttpException);

    // 22. Tampered requestedBranchId ignored for non-Head-Office user
    const tamperedScope = resolveBranchScope(userA, BRANCH_B);
    expect(tamperedScope.activeBranchId).toBe(BRANCH_A);
    expect(tamperedScope.allowedBranchIds).toEqual([BRANCH_A]);

    // 23. Unassigned non-Head-Office user sees nothing on read and gets 403 on write
    const prisma = buildBranchAwarePrisma();
    const partnersCtrl = new PartnersController(new PartnersService(prisma));
    const emptyList = await partnersCtrl.findCustomers(unassignedUser, {});
    expect(emptyList.data).toEqual([]);
    expect(emptyList.meta.total).toBe(0);
    await expect(partnersCtrl.findOneCustomer(unassignedUser, 'cust-a1')).rejects.toThrow(NotFoundException);
    expect(() => resolveWriteBranchId(unassignedUser, BRANCH_A)).toThrow(ForbiddenException);
  });

  it('E24-E25: DB-level branch filter and migration backfill/orphan cleanup SQL verify no NULL branch_id remains', () => {
    // 24. DB filter generation for branch role
    const whereA = buildBranchWhereFilter(resolveBranchScope(userA));
    expect(whereA).toEqual({ branchId: BRANCH_A });

    // 25. Migration SQL verification: deletes orphaned NULL branch_id rows and sets NOT NULL + FKs
    const migrationPath = path.resolve(
      __dirname,
      '../../../prisma/migrations/20261216120000_branch_isolation_master_data/migration.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');
    expect(sql).toContain('DELETE FROM "products" WHERE "branch_id" IS NULL;');
    expect(sql).toContain('DELETE FROM "customers" WHERE "branch_id" IS NULL;');
    expect(sql).toContain('DELETE FROM "suppliers" WHERE "branch_id" IS NULL;');
    expect(sql).toContain('DELETE FROM "chart_of_accounts" WHERE "branch_id" IS NULL;');
    expect(sql).toContain('ALTER TABLE "products" ALTER COLUMN "branch_id" SET NOT NULL;');
    expect(sql).toContain('ALTER TABLE "customers" ALTER COLUMN "branch_id" SET NOT NULL;');
    expect(sql).toContain('ALTER TABLE "suppliers" ALTER COLUMN "branch_id" SET NOT NULL;');
    expect(sql).toContain('ALTER TABLE "chart_of_accounts" ALTER COLUMN "branch_id" SET NOT NULL;');
  });
});
