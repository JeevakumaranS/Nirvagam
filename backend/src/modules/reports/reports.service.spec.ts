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
});
