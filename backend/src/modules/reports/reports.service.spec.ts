import { PrismaService } from '../../prisma/prisma.service';
import { ReportsService } from './reports.service';
import { buildChartBuckets, computeChangePercent, resolveReportingPeriod } from './dashboard-period.util';

describe('dashboard-period.util', () => {
  const refNow = new Date('2026-11-30T10:00:00.000Z');

  it('resolves this_month and previous month boundaries', () => {
    const resolved = resolveReportingPeriod('this_month', undefined, undefined, undefined, refNow);
    expect(resolved.key).toBe('this_month');
    expect(resolved.startDate.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(resolved.endDate.toISOString()).toBe('2026-11-30T23:59:59.999Z');
    expect(resolved.previousStartDate.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(resolved.previousEndDate.toISOString()).toBe('2026-10-31T23:59:59.999Z');
    expect(resolved.granularity).toBe('daily');
  });

  it('resolves Indian financial year for this_year', () => {
    const resolved = resolveReportingPeriod('this_year', undefined, undefined, undefined, refNow);
    expect(resolved.startDate.toISOString()).toBe('2026-04-01T00:00:00.000Z');
    expect(resolved.previousStartDate.toISOString()).toBe('2025-04-01T00:00:00.000Z');
    expect(resolved.previousEndDate.toISOString()).toBe('2026-03-31T23:59:59.999Z');
    expect(resolved.granularity).toBe('monthly');
  });

  it('resolves custom date range and builds buckets', () => {
    const resolved = resolveReportingPeriod('custom', '2026-11-10', '2026-11-12', 'daily', refNow);
    expect(resolved.startDate.toISOString()).toBe('2026-11-10T00:00:00.000Z');
    expect(resolved.endDate.toISOString()).toBe('2026-11-12T23:59:59.999Z');
    const buckets = buildChartBuckets(resolved.startDate, resolved.endDate, 'daily');
    expect(buckets).toHaveLength(3);
    expect(buckets[0].key).toBe('2026-11-10');
  });

  it('computes percentage change safely', () => {
    expect(computeChangePercent(150, 100)).toBe(50);
    expect(computeChangePercent(75, 100)).toBe(-25);
    expect(computeChangePercent(100, 0)).toBeNull();
    expect(computeChangePercent(0, 0)).toBe(0);
  });
});

describe('ReportsService', () => {
  it('returns accurate financial KPIs, charts, pending payments, and low-stock alerts', async () => {
    const prisma = {
      salesInvoice: {
        aggregate: jest.fn()
          .mockResolvedValueOnce({
            _sum: { grandTotal: 1100, paidAmount: 600, taxableAmount: 1000 },
            _count: { id: 2 },
          })
          .mockResolvedValueOnce({ _sum: { grandTotal: 420 } })
          .mockResolvedValueOnce({ _sum: { grandTotal: 1100, paidAmount: 600 } }),
        findMany: jest.fn()
          // periodSalesRows (includes a credit note with negative grandTotal)
          .mockResolvedValueOnce([
            {
              invoiceDate: new Date('2026-11-15T00:00:00.000Z'),
              grandTotal: 1200,
              taxableAmount: 1000,
              additionalCharges: 0,
            },
            {
              invoiceDate: new Date('2026-11-16T00:00:00.000Z'),
              grandTotal: -100,
              taxableAmount: -85,
              additionalCharges: 0,
            },
          ])
          // prevPeriodSalesRows
          .mockResolvedValueOnce([
            {
              invoiceDate: new Date('2026-10-15T00:00:00.000Z'),
              grandTotal: 550,
              taxableAmount: 500,
              additionalCharges: 0,
            },
          ])
          // recentInvoicesRaw
          .mockResolvedValueOnce([
            {
              id: 'invoice-id',
              invoiceNumber: 'INV-1001',
              invoiceDate: new Date('2026-11-20T00:00:00.000Z'),
              dueDate: new Date('2026-12-20T00:00:00.000Z'),
              grandTotal: 1200,
              paidAmount: 600,
              status: 'PARTIALLY_PAID',
              invoiceType: 'TAX_INVOICE',
              customer: { name: 'Branch Customer' },
            },
          ])
          // pendingReceivablesRaw
          .mockResolvedValueOnce([
            {
              id: 'invoice-id',
              invoiceNumber: 'INV-1001',
              dueDate: new Date('2026-11-01T00:00:00.000Z'),
              grandTotal: 1200,
              paidAmount: 600,
              customer: { name: 'Branch Customer' },
            },
          ]),
      },
      purchaseInvoice: {
        aggregate: jest.fn()
          .mockResolvedValueOnce({
            _sum: { grandTotal: 500, paidAmount: 200, balanceAmount: 300 },
            _count: { id: 1 },
          })
          .mockResolvedValueOnce({ _sum: { balanceAmount: 300 } }),
        findMany: jest.fn()
          // periodPurchaseRows
          .mockResolvedValueOnce([{ invoiceDate: new Date('2026-11-10T00:00:00.000Z'), grandTotal: 500 }])
          // prevPeriodPurchaseRows
          .mockResolvedValueOnce([])
          // pendingPayablesRaw
          .mockResolvedValueOnce([
            {
              id: 'bill-1',
              invoiceNumber: 'PB-01',
              supplierBillNumber: 'SUP-99',
              dueDate: new Date('2026-12-15T00:00:00.000Z'),
              grandTotal: 500,
              paidAmount: 200,
              balanceAmount: 300,
              supplier: { name: 'Supplier A', companyName: null },
            },
          ])
          // recentPurchasesRaw
          .mockResolvedValueOnce([
            {
              id: 'bill-1',
              invoiceNumber: 'PB-01',
              supplierBillNumber: 'SUP-99',
              invoiceDate: new Date('2026-11-10T00:00:00.000Z'),
              grandTotal: 500,
              status: 'APPROVED',
              supplier: { name: 'Supplier A', companyName: null },
            },
          ]),
      },
      purchaseReturn: {
        findMany: jest.fn()
          .mockResolvedValueOnce([{ returnDate: new Date('2026-11-12T00:00:00.000Z'), grandTotal: 50 }])
          .mockResolvedValueOnce([]),
      },
      customer: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { openingBalance: 50 },
          _count: { id: 1 },
        }),
      },
      supplier: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { openingBalance: 25 },
          _count: { id: 1 },
        }),
      },
      stockBalance: {
        findMany: jest.fn().mockResolvedValue([
          {
            quantity: 3,
            averageCost: 100,
            variantId: 'var-1',
            variant: {
              id: 'var-1',
              name: 'Standard',
              sku: 'SKU-1',
              minStockLevel: 5,
              isActive: true,
              product: { id: 'prod-1', name: 'Widget', minStockLevel: 5, isActive: true },
            },
          },
        ]),
      },
      chartOfAccount: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cash-1',
            code: '1010',
            name: 'Cash in Hand',
            group: 'ASSET',
            subGroup: 'Cash',
            journalLines: [
              { debit: 1000, credit: 200, journalEntry: { date: new Date('2026-11-15T00:00:00.000Z'), isPosted: true } },
            ],
          },
          {
            id: 'bank-1',
            code: '1020',
            name: 'HDFC Bank',
            group: 'ASSET',
            subGroup: 'Bank',
            journalLines: [
              { debit: 2500, credit: 500, journalEntry: { date: new Date('2026-11-15T00:00:00.000Z'), isPosted: true } },
            ],
          },
          {
            id: 'inc-1',
            code: '4010',
            name: 'Sales Revenue',
            group: 'INCOME',
            subGroup: 'Revenue',
            journalLines: [
              { debit: 85, credit: 1000, journalEntry: { date: new Date('2026-11-15T00:00:00.000Z'), isPosted: true } },
            ],
          },
          {
            id: 'exp-1',
            code: '5030',
            name: 'Office Rent',
            group: 'EXPENSE',
            subGroup: 'Operating',
            journalLines: [
              { debit: 200, credit: 0, journalEntry: { date: new Date('2026-11-15T00:00:00.000Z'), isPosted: true } },
            ],
          },
        ]),
      },
      purchaseSettings: { findUnique: jest.fn().mockResolvedValue(null) },
      expense: { findMany: jest.fn().mockResolvedValue([]) },
      salesInvoiceItem: { findMany: jest.fn().mockResolvedValue([]) },
      payment: { findMany: jest.fn().mockResolvedValue([]) },
      purchasePayment: { findMany: jest.fn().mockResolvedValue([]) },
      journalEntry: { findMany: jest.fn().mockResolvedValue([]) },
      stockMovement: {
        findMany: jest.fn().mockResolvedValue([
          { type: 'OUT_SALE', totalCost: 400, createdAt: new Date('2026-11-15T00:00:00.000Z') },
        ]),
      },
    };

    const service = new ReportsService(prisma as unknown as PrismaService);
    const result = await service.getDashboardKpis('business-id', 'branch-id', {
      period: 'custom',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });

    // Period KPIs
    expect(result.kpis.totalSales.value).toBe(1100);
    expect(result.kpis.totalSales.changePercent).toBe(100);
    expect(result.kpis.totalPurchases.value).toBe(450); // 500 - 50 return
    expect(result.kpis.totalRevenue.value).toBe(915); // 1000 - 85
    expect(result.kpis.totalExpenses.value).toBe(200);
    expect(result.kpis.grossProfit.value).toBe(515); // 915 - 400 COGS
    expect(result.kpis.netProfit.value).toBe(715); // 915 - 200
    expect(result.kpis.cashBalance.value).toBe(800);
    expect(result.kpis.bankBalance.value).toBe(2000);
    expect(result.kpis.customerOutstanding.value).toBe(550); // 1100 - 600 + 50
    expect(result.kpis.supplierOutstanding.value).toBe(325); // 300 + 25
    expect(result.kpis.inventoryValue.value).toBe(300); // 3 * 100

    // Low-stock alert detected (qty 3 <= minStockLevel 5)
    expect(result.lowStockAlerts.totalCount).toBe(1);
    expect(result.lowStockAlerts.items[0].status).toBe('LOW_STOCK');

    // Backward-compatible fields
    expect(result.salesMtd).toBe(420);
    expect(result.liquidCashAndBank).toBe(2800);
    expect(result.stockValuation).toBe(300);
  });

  it('scopes report data queries to the authenticated business and branch', async () => {
    const product = {
      id: 'product-id',
      name: 'Shirt',
      sku: 'SHIRT',
      hasVariants: true,
      isActive: true,
      minStockLevel: 2,
      retailPrice: 10,
      category: null,
      unit: { symbol: 'PCS' },
      variants: [
        {
          id: 'active-variant',
          name: 'Red',
          sku: 'SHIRT-RED',
          isActive: true,
          minStockLevel: null,
          retailPrice: 10,
          purchasePrice: 5,
          mrp: 10,
          taxRate: { rate: 0 },
          stockBalances: [{ branchId: 'branch-id', quantity: 0, averageCost: 5 }],
        },
        {
          id: 'inactive-variant',
          name: 'Blue',
          sku: 'SHIRT-BLUE',
          isActive: false,
          minStockLevel: null,
          retailPrice: 10,
          purchasePrice: 5,
          mrp: 10,
          taxRate: { rate: 0 },
          stockBalances: [],
        },
      ],
    };
    const emptyQuery = () => ({ findMany: jest.fn().mockResolvedValue([]) });
    const prisma = {
      branch: emptyQuery(),
      customer: emptyQuery(),
      supplier: emptyQuery(),
      product: { findMany: jest.fn().mockResolvedValue([product]) },
      salesInvoice: emptyQuery(),
      purchaseInvoice: emptyQuery(),
      purchaseReturn: emptyQuery(),
      stockMovement: emptyQuery(),
      expense: emptyQuery(),
      chartOfAccount: emptyQuery(),
      journalEntry: emptyQuery(),
      payment: emptyQuery(),
    };

    const service = new ReportsService(prisma as unknown as PrismaService);
    const result = await service.getReportDataset('business-id', 'branch-id');

    expect(prisma.branch.findMany).toHaveBeenCalledWith({
      where: { id: 'branch-id', businessId: 'business-id' },
      select: { id: true, name: true, code: true, stateCode: true },
    });
    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ businessId: 'business-id', branchId: 'branch-id' }) }),
    );
    expect(prisma.supplier.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ businessId: 'business-id', branchId: 'branch-id' }) }),
    );
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ businessId: 'business-id', isActive: true, branchId: 'branch-id' }) }),
    );
    expect(prisma.salesInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ branchId: 'branch-id' }) }),
    );
    expect(prisma.purchaseInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ branchId: 'branch-id' }) }),
    );
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ branchId: 'branch-id' }) }),
    );
    expect(prisma.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ branchId: 'branch-id' }) }),
    );
    expect(result.salesBills).toEqual([]);
    expect(result.purchaseBills).toEqual([]);
    expect(result.payments).toEqual([]);
    expect(result.products.map(({ id, isActive }) => ({ id, isActive }))).toEqual([
      { id: 'active-variant', isActive: true },
      { id: 'inactive-variant', isActive: false },
    ]);
  });

  it('strictly scopes dashboard KPIs, ledger balances, stock valuation, and charts by branchId vs consolidated', async () => {
    const d = new Date('2026-11-15T00:00:00.000Z');
    const invoices = [
      { branchId: 'branch-A', invoiceDate: d, grandTotal: 1000, paidAmount: 600, taxableAmount: 850, invoiceType: 'TAX_INVOICE', documentStatus: 'POSTED', paymentStatus: 'PARTIALLY_PAID' },
      { branchId: 'branch-B', invoiceDate: d, grandTotal: 2500, paidAmount: 2500, taxableAmount: 2100, invoiceType: 'TAX_INVOICE', documentStatus: 'POSTED', paymentStatus: 'PAID' },
    ];
    const purchases = [
      { branchId: 'branch-A', invoiceDate: d, grandTotal: 400, paidAmount: 400, balanceAmount: 0 },
      { branchId: 'branch-B', invoiceDate: d, grandTotal: 900, paidAmount: 300, balanceAmount: 600 },
    ];
    const customers = [
      { branchId: 'branch-A', openingBalance: 50 },
      { branchId: 'branch-B', openingBalance: 120 },
    ];
    const suppliers = [
      { branchId: 'branch-A', openingBalance: 20 },
      { branchId: 'branch-B', openingBalance: 80 },
    ];
    const stockBalances = [
      { branchId: 'branch-A', variantId: 'v-a', quantity: 4, averageCost: 150, variant: { id: 'v-a', name: 'A', sku: 'SKU-A', isActive: true, minStockLevel: 2, product: { id: 'p-a', name: 'Prod A', isActive: true, minStockLevel: 2 } } },
      { branchId: 'branch-B', variantId: 'v-b', quantity: 10, averageCost: 200, variant: { id: 'v-b', name: 'B', sku: 'SKU-B', isActive: true, minStockLevel: 2, product: { id: 'p-b', name: 'Prod B', isActive: true, minStockLevel: 2 } } },
    ];
    const journalLinesByAccount: Record<string, Array<{ branchId: string; debit: number; credit: number; date: Date }>> = {
      '1010': [
        { branchId: 'branch-A', debit: 500, credit: 100, date: d },
        { branchId: 'branch-B', debit: 0, credit: 5000, date: d },
      ],
      '1000': [
        { branchId: 'branch-A', debit: 1200, credit: 200, date: d },
        { branchId: 'branch-B', debit: 385, credit: 200, date: d },
      ],
      '4010': [
        { branchId: 'branch-A', debit: 0, credit: 850, date: d },
        { branchId: 'branch-B', debit: 0, credit: 2100, date: d },
      ],
      '5030': [
        { branchId: 'branch-A', debit: 100, credit: 0, date: d },
        { branchId: 'branch-B', debit: 300, credit: 0, date: d },
      ],
    };

    const filterBranch = <T extends { branchId: string; invoiceDate?: Date }>(rows: T[], where: any) => {
      let out = where?.branchId ? rows.filter((r) => r.branchId === where.branchId) : rows;
      if (where?.invoiceDate?.gte) {
        out = out.filter((r) => r.invoiceDate && r.invoiceDate >= where.invoiceDate.gte);
      }
      if (where?.invoiceDate?.lte) {
        out = out.filter((r) => r.invoiceDate && r.invoiceDate <= where.invoiceDate.lte);
      }
      return out;
    };

    const prisma = {
      salesInvoice: {
        aggregate: jest.fn().mockImplementation(({ where }) => {
          const rows = filterBranch(invoices, where);
          return Promise.resolve({
            _sum: {
              grandTotal: rows.reduce((s, r) => s + r.grandTotal, 0),
              paidAmount: rows.reduce((s, r) => s + r.paidAmount, 0),
              taxableAmount: rows.reduce((s, r) => s + r.taxableAmount, 0),
            },
            _count: { id: rows.length },
          });
        }),
        findMany: jest.fn().mockImplementation(({ where }) => {
          if (where?.invoiceType?.in?.includes('CREDIT_NOTE') && !where?.invoiceType?.in?.includes('TAX_INVOICE')) {
            return Promise.resolve([]);
          }
          return Promise.resolve(filterBranch(invoices, where));
        }),
      },
      purchaseInvoice: {
        aggregate: jest.fn().mockImplementation(({ where }) => {
          const rows = filterBranch(purchases, where);
          return Promise.resolve({
            _sum: {
              grandTotal: rows.reduce((s, r) => s + r.grandTotal, 0),
              paidAmount: rows.reduce((s, r) => s + r.paidAmount, 0),
              balanceAmount: rows.reduce((s, r) => s + r.balanceAmount, 0),
            },
            _count: { id: rows.length },
          });
        }),
        findMany: jest.fn().mockImplementation(({ where }) => Promise.resolve(filterBranch(purchases, where))),
      },
      purchaseReturn: { findMany: jest.fn().mockResolvedValue([]) },
      customer: {
        aggregate: jest.fn().mockImplementation(({ where }) => {
          const rows = filterBranch(customers, where);
          return Promise.resolve({
            _sum: { openingBalance: rows.reduce((s, r) => s + r.openingBalance, 0) },
            _count: { id: rows.length },
          });
        }),
      },
      supplier: {
        aggregate: jest.fn().mockImplementation(({ where }) => {
          const rows = filterBranch(suppliers, where);
          return Promise.resolve({
            _sum: { openingBalance: rows.reduce((s, r) => s + r.openingBalance, 0) },
            _count: { id: rows.length },
          });
        }),
      },
      stockBalance: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          const bId = where?.branch?.id;
          return Promise.resolve(bId ? stockBalances.filter((s) => s.branchId === bId) : stockBalances);
        }),
      },
      chartOfAccount: {
        findMany: jest.fn().mockImplementation(({ select }) => {
          const bId = select?.journalLines?.where?.journalEntry?.branchId;
          const makeAcc = (id: string, code: string, name: string, group: string, subGroup: string) => ({
            id,
            code,
            name,
            group,
            subGroup,
            journalLines: (journalLinesByAccount[code] || [])
              .filter((l) => !bId || l.branchId === bId)
              .map((l) => ({ debit: l.debit, credit: l.credit, journalEntry: { date: l.date, isPosted: true } })),
          });
          return Promise.resolve([
            makeAcc('cash', '1010', 'Cash on Hand', 'ASSET', 'Cash'),
            makeAcc('bank', '1000', 'HDFC Bank', 'ASSET', 'Bank'),
            makeAcc('inc', '4010', 'Sales Revenue', 'INCOME', 'Revenue'),
            makeAcc('exp', '5030', 'Office Rent', 'EXPENSE', 'Operating'),
          ]);
        }),
      },
      purchaseSettings: { findUnique: jest.fn().mockResolvedValue(null) },
      expense: { findMany: jest.fn().mockResolvedValue([]) },
      salesInvoiceItem: { findMany: jest.fn().mockResolvedValue([]) },
      payment: { findMany: jest.fn().mockResolvedValue([]) },
      purchasePayment: { findMany: jest.fn().mockResolvedValue([]) },
      journalEntry: { findMany: jest.fn().mockResolvedValue([]) },
      stockMovement: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new ReportsService(prisma as unknown as PrismaService);
    const opts = { period: 'custom', startDate: '2026-11-01', endDate: '2026-11-30' };

    const resA = await service.getDashboardKpis('business-id', 'branch-A', opts);
    expect(resA.kpis.totalSales.value).toBe(1000);
    expect(resA.kpis.totalPurchases.value).toBe(400);
    expect(resA.kpis.cashBalance.value).toBe(400);
    expect(resA.kpis.bankBalance.value).toBe(1000);
    expect(resA.kpis.customerOutstanding.value).toBe(450); // (1000 - 600) + 50
    expect(resA.kpis.supplierOutstanding.value).toBe(20);
    expect(resA.kpis.inventoryValue.value).toBe(600); // 4 * 150
    expect(resA.kpis.totalRevenue.value).toBe(850);
    expect(resA.kpis.totalExpenses.value).toBe(100);
    expect(resA.charts.salesTrend.reduce((s, b) => s + b.amount, 0)).toBe(1000);

    const resB = await service.getDashboardKpis('business-id', 'branch-B', opts);
    expect(resB.kpis.totalSales.value).toBe(2500);
    expect(resB.kpis.totalPurchases.value).toBe(900);
    expect(resB.kpis.cashBalance.value).toBe(-5000);
    expect(resB.kpis.bankBalance.value).toBe(185);
    expect(resB.kpis.customerOutstanding.value).toBe(120);
    expect(resB.kpis.supplierOutstanding.value).toBe(680); // 600 + 80
    expect(resB.kpis.inventoryValue.value).toBe(2000); // 10 * 200
    expect(resB.kpis.totalRevenue.value).toBe(2100);
    expect(resB.kpis.totalExpenses.value).toBe(300);

    const resAll = await service.getDashboardKpis('business-id', undefined, opts);
    expect(resAll.kpis.totalSales.value).toBe(3500);
    expect(resAll.kpis.totalPurchases.value).toBe(1300);
    expect(resAll.kpis.cashBalance.value).toBe(-4600);
    expect(resAll.kpis.bankBalance.value).toBe(1185);
    expect(resAll.kpis.inventoryValue.value).toBe(2600);
    expect(resAll.kpis.totalRevenue.value).toBe(2950);
    expect(resAll.kpis.totalExpenses.value).toBe(400);

    expect(prisma.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ branchId: 'branch-A' }),
      }),
    );
  });
});
