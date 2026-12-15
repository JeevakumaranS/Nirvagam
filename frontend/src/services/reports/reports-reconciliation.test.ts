import {
  formatIndianNumber,
  fromPaise,
  getAgingBucket,
  getIstDaysDiff,
  safePercent,
  sumPaise,
  toIstDateKey,
  toPaise,
} from './date-utils';
import { ReportDataset, setReportDataset } from './live-dataset';
import { REPORT_REGISTRY } from './report-registry';
import { ReportsService } from './reports.service';
import { ReportFilterState } from './types';

function makeFilters(overrides: Partial<ReportFilterState> = {}): ReportFilterState {
  return {
    preset: 'CUSTOM',
    from: '2026-12-01',
    to: '2026-12-31',
    branchId: 'ALL',
    period: 'DAILY',
    topBottom: 'TOP_5',
    valuationMethod: 'AVERAGE',
    deadStockDays: 60,
    ...overrides,
  };
}

function buildSeededDataset(): ReportDataset {
  const todayIst = toIstDateKey(new Date());
  const addDays = (dateStr: string, delta: number) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return dt.toISOString().slice(0, 10);
  };

  return {
    branches: [
      { id: 'b1', name: 'Chennai Main', code: 'CHE', stateCode: '33', warehouseName: 'Main WH' },
      { id: 'b2', name: 'Bengaluru Hub', code: 'BLR', stateCode: '29', warehouseName: 'BLR WH' },
    ],
    customers: [
      { id: 'c1', name: 'Acme Traders', phone: '9876543210', gstin: '33AAAAA0000A1Z5', stateCode: '33', openingBalance: 0 },
      { id: 'c2', name: 'Kaveri Retail', phone: '9876500001', gstin: '', stateCode: '29', openingBalance: 0 },
    ],
    suppliers: [
      { id: 's1', name: 'Metro Distributors', phone: '9000011111', gstin: '33BBBBB0000B1Z5', stateCode: '33', openingBalance: 0 },
      { id: 's2', name: 'Deccan Imports', phone: '9000022222', gstin: '29CCCCC0000C1Z5', stateCode: '29', openingBalance: 0 },
    ],
    products: [
      {
        id: 'p1',
        name: 'Engine Oil 1L',
        sku: 'EO-1L',
        isActive: true,
        category: 'Lubricants',
        unit: 'LTR',
        salePrice: 500,
        avgCost: 300,
        latestCost: 320,
        taxRate: 18,
        reorderLevel: 10,
        trackExpiry: true,
        branchStock: { b1: 10, b2: 5 },
        batches: [
          { batchNumber: 'B-EXP', expiryDate: addDays(todayIst, -2), qty: 3, branchId: 'b1' },
          { batchNumber: 'B-TODAY', expiryDate: todayIst, qty: 2, branchId: 'b1' },
          { batchNumber: 'B-30', expiryDate: addDays(todayIst, 20), qty: 4, branchId: 'b1' },
          { batchNumber: 'B-ZERO', expiryDate: addDays(todayIst, 10), qty: 0, branchId: 'b1' },
          { batchNumber: 'B-NULL', expiryDate: '', qty: 5, branchId: 'b1' },
        ],
      },
      {
        id: 'p2',
        name: 'Rice Bag 10kg (Exempt)',
        sku: 'RB-10',
        isActive: true,
        category: 'Groceries',
        unit: 'BAG',
        salePrice: 100,
        avgCost: 80,
        latestCost: 80,
        taxRate: 0,
        reorderLevel: 0, // null/0 reorder level must be skipped in Low Stock
        trackExpiry: false,
        branchStock: { b1: 50, b2: 0 },
        batches: [],
      },
      {
        id: 'p3',
        name: 'Never Sold Widget',
        sku: 'NSW-1',
        isActive: true,
        category: 'Misc',
        unit: 'PCS',
        salePrice: 200,
        avgCost: 120,
        latestCost: 120,
        taxRate: 18,
        reorderLevel: 5,
        trackExpiry: false,
        branchStock: { b1: 8, b2: 0 },
        batches: [],
      },
      {
        id: 'p4',
        name: 'Zero Stock Dead',
        sku: 'ZSD-1',
        isActive: true,
        category: 'Misc',
        unit: 'PCS',
        salePrice: 150,
        avgCost: 90,
        latestCost: 90,
        taxRate: 5,
        reorderLevel: 2,
        trackExpiry: false,
        branchStock: { b1: -2, b2: 0 }, // negative stock case
        batches: [],
      },
    ],
    accounts: [
      { id: 'a-cash', code: '1010', name: 'Cash on Hand', group: 'ASSET', subGroup: 'Cash', isCash: true, isBank: false, openingBalance: 1000 },
      { id: 'a-bank', code: '1000', name: 'HDFC Bank', group: 'ASSET', subGroup: 'Bank', isCash: false, isBank: true, openingBalance: 5000 },
      { id: 'a-ar', code: '1030', name: 'Accounts Receivable', group: 'ASSET', subGroup: 'Receivables', isCash: false, isBank: false, openingBalance: 0 },
      { id: 'a-inv', code: '1020', name: 'Inventory', group: 'ASSET', subGroup: 'Inventory', isCash: false, isBank: false, openingBalance: 10000 },
      { id: 'a-ap', code: '2010', name: 'Accounts Payable', group: 'LIABILITY', subGroup: 'Payables', isCash: false, isBank: false, openingBalance: 0 },
      { id: 'a-gst', code: '2021', name: 'Output GST', group: 'LIABILITY', subGroup: 'Tax', isCash: false, isBank: false, openingBalance: 0 },
      { id: 'a-eq', code: '3010', name: 'Owner Capital', group: 'EQUITY', subGroup: 'Capital', isCash: false, isBank: false, openingBalance: 16000 },
      { id: 'a-sales', code: '4010', name: 'Sales Revenue', group: 'INCOME', subGroup: 'Sales', isCash: false, isBank: false, openingBalance: 0 },
      { id: 'a-cogs', code: '5010', name: 'COGS', group: 'EXPENSE', subGroup: 'Direct', isCash: false, isBank: false, openingBalance: 0 },
      { id: 'a-exp', code: '5050', name: 'Store Expenses', group: 'EXPENSE', subGroup: 'Indirect', isCash: false, isBank: false, openingBalance: 0 },
    ],
    salesBills: [
      // 23:59 IST on Dec 10 (18:29 UTC) -> Dec 10 IST, B2B intra-state, split payment (Cash 600 + UPI 580 = 1180)
      {
        id: 'inv-1',
        billNumber: 'INV-1001',
        date: '2026-12-10T18:29:00.000Z',
        dueDate: '2026-12-20',
        branchId: 'b1',
        cashierName: 'Alice',
        shiftId: 'sh-1',
        customerId: 'c1',
        status: 'POSTED',
        placeOfSupplyCode: '33',
        grandTotal: 1180,
        taxableAmount: 1000,
        discountAmount: 0,
        taxAmount: 180,
        paidAmount: 1180,
        items: [{ productId: 'p1', qty: 2, rate: 500, discount: 0, taxRate: 18, hsnCode: '2710' }],
        payments: [
          { mode: 'CASH', amount: 600 },
          { mode: 'UPI', amount: 580 },
        ],
      },
      // 00:00 IST on Dec 11 (18:30 UTC Dec 10) -> Dec 11 IST, Walk-in, tax-inclusive 118 -> 100 + 18 tax, paid 50 (partial)
      {
        id: 'inv-2',
        billNumber: 'INV-1002',
        date: '2026-12-10T18:30:00.000Z',
        dueDate: '2026-12-11',
        branchId: 'b1',
        cashierName: 'Alice',
        shiftId: 'sh-1',
        customerId: '',
        status: 'POSTED',
        pricesIncludeTax: true,
        placeOfSupplyCode: '33',
        grandTotal: 118,
        taxableAmount: 100,
        discountAmount: 0,
        taxAmount: 18,
        paidAmount: 50,
        items: [{ productId: 'p1', qty: 1, rate: 118, discount: 0, taxRate: 18, hsnCode: '2710' }],
        payments: [{ mode: 'CASH', amount: 50 }],
      },
      // Inter-state sale in b2 (branch state 29, customer c1 state 33 -> IGST), EXEMPT rice + 18% oil
      {
        id: 'inv-3',
        billNumber: 'INV-1003',
        date: '2026-12-12T06:00:00.000Z',
        dueDate: '2026-12-25',
        branchId: 'b2',
        cashierName: 'Bob',
        shiftId: 'sh-2',
        customerId: 'c1',
        status: 'POSTED',
        placeOfSupplyCode: '33',
        grandTotal: 690,
        taxableAmount: 600,
        discountAmount: 0,
        taxAmount: 90,
        paidAmount: 0,
        items: [
          { productId: 'p1', qty: 1, rate: 500, discount: 0, taxRate: 18, hsnCode: '2710' },
          { productId: 'p2', qty: 1, rate: 100, discount: 0, taxRate: 0, taxTreatment: 'EXEMPT', hsnCode: '1006' },
        ],
        payments: [],
      },
      // Sales Return against inv-1 (1 unit returned -> taxable -500, tax -90, total -590)
      {
        id: 'cn-1',
        billNumber: 'CN-1001',
        date: '2026-12-13T05:00:00.000Z',
        dueDate: '2026-12-13',
        branchId: 'b1',
        cashierName: 'Alice',
        shiftId: 'sh-1',
        customerId: 'c1',
        status: 'POSTED',
        placeOfSupplyCode: '33',
        grandTotal: 590,
        taxableAmount: 500,
        discountAmount: 0,
        taxAmount: 90,
        paidAmount: 0,
        isReturn: true,
        originalBillNumber: 'INV-1001',
        items: [{ productId: 'p1', qty: 1, rate: 500, discount: 0, taxRate: 18, hsnCode: '2710' }],
        payments: [{ mode: 'CASH', amount: 590 }],
      },
      // Cancelled bill — MUST be ignored everywhere
      {
        id: 'inv-cancelled',
        billNumber: 'INV-CANC',
        date: '2026-12-14T05:00:00.000Z',
        dueDate: '2026-12-14',
        branchId: 'b1',
        cashierName: 'Alice',
        shiftId: 'sh-1',
        customerId: 'c1',
        status: 'CANCELLED',
        isCancelled: true,
        grandTotal: 9999,
        taxableAmount: 9999,
        discountAmount: 0,
        taxAmount: 0,
        paidAmount: 9999,
        items: [{ productId: 'p1', qty: 20, rate: 500, discount: 0, taxRate: 0 }],
        payments: [{ mode: 'CASH', amount: 9999 }],
      },
    ],
    payments: [],
    purchaseBills: [
      {
        id: 'pb-1',
        billNumber: 'PB-1001',
        date: '2026-12-05T05:00:00.000Z',
        dueDate: '2026-12-30',
        branchId: 'b1',
        supplierId: 's1',
        status: 'POSTED',
        itcEligible: true,
        grandTotal: 1180,
        taxableAmount: 1000,
        taxAmount: 180,
        paidAmount: 500,
        balanceAmount: 680,
        items: [{ productId: 'p1', qty: 5, cost: 200, taxRate: 18 }],
      },
      // Purchase Debit Note (return) reducing s1 payable & ITC by 236 (tax 36)
      {
        id: 'pr-1',
        billNumber: 'PR-1001',
        date: '2026-12-08T05:00:00.000Z',
        dueDate: '2026-12-08',
        branchId: 'b1',
        supplierId: 's1',
        status: 'POSTED',
        itcEligible: true,
        isReturn: true,
        originalBillNumber: 'PB-1001',
        grandTotal: 236,
        taxableAmount: 200,
        taxAmount: 36,
        paidAmount: 0,
        balanceAmount: 0,
        items: [{ productId: 'p1', qty: 1, cost: 200, taxRate: 18 }],
      },
      // Ineligible ITC purchase — must NOT appear in Eligible Input ITC
      {
        id: 'pb-inelig',
        billNumber: 'PB-INELIG',
        date: '2026-12-09T05:00:00.000Z',
        dueDate: '2026-12-20',
        branchId: 'b1',
        supplierId: 's2',
        status: 'POSTED',
        itcEligible: false,
        grandTotal: 590,
        taxableAmount: 500,
        taxAmount: 90,
        paidAmount: 590,
        balanceAmount: 0,
        items: [{ productId: 'p3', qty: 1, cost: 500, taxRate: 18 }],
      },
    ],
    stockMovements: [
      { id: 'sm-0', date: '2026-11-28T10:00:00.000Z', branchId: 'b1', productId: 'p1', type: 'ADJUSTMENT', qtyDelta: 10, sourceDoc: 'OB-1', sourceType: 'ADJUSTMENT' },
      { id: 'sm-1', date: '2026-12-05T10:00:00.000Z', branchId: 'b1', productId: 'p1', type: 'PURCHASE', qtyDelta: 5, sourceDoc: 'PB-1001', sourceType: 'PURCHASE' },
      { id: 'sm-2', date: '2026-12-10T18:29:00.000Z', branchId: 'b1', productId: 'p1', type: 'SALE', qtyDelta: -2, sourceDoc: 'INV-1001', sourceType: 'SALE' },
      // Internal transfer b1 -> b2 (must cancel out when branchId === ALL)
      { id: 'sm-t1', date: '2026-12-11T10:00:00.000Z', branchId: 'b1', productId: 'p1', type: 'TRANSFER_OUT', qtyDelta: -3, sourceDoc: 'TR-1', sourceType: 'TRANSFER' },
      { id: 'sm-t2', date: '2026-12-11T10:00:00.000Z', branchId: 'b2', productId: 'p1', type: 'TRANSFER_IN', qtyDelta: 3, sourceDoc: 'TR-1', sourceType: 'TRANSFER' },
    ],
    expenses: [
      { id: 'exp-1', voucherNo: 'EXP-1', date: '2026-12-10T18:45:00.000Z', branchId: 'b1', category: 'Tea', amount: 40, mode: 'CASH', notes: 'Staff tea' },
    ],
    journalEntries: [
      {
        id: 'je-0',
        voucherNo: 'JV-001',
        date: '2026-11-20',
        branchId: 'b1',
        narration: 'Pre-period cash deposit',
        reference: 'REF-0',
        sourceType: 'MANUAL',
        lines: [
          { accountId: 'a-cash', debit: 500, credit: 0 },
          { accountId: 'a-eq', debit: 0, credit: 500 },
        ],
      },
      {
        id: 'je-1',
        voucherNo: 'JV-002',
        date: '2026-12-10',
        branchId: 'b1',
        narration: 'Invoice INV-1001',
        reference: 'INV-1001',
        sourceType: 'SALE',
        lines: [
          { accountId: 'a-cash', debit: 600, credit: 0 },
          { accountId: 'a-bank', debit: 580, credit: 0 },
          { accountId: 'a-sales', debit: 0, credit: 1000 },
          { accountId: 'a-gst', debit: 0, credit: 180 },
        ],
      },
      {
        id: 'je-2',
        voucherNo: 'JV-003',
        date: '2026-12-10',
        branchId: 'b1',
        narration: 'COGS for INV-1001',
        reference: 'INV-1001',
        sourceType: 'SALE',
        lines: [
          { accountId: 'a-cogs', debit: 600, credit: 0 },
          { accountId: 'a-inv', debit: 0, credit: 600 },
        ],
      },
    ],
    shifts: [
      // Shift crossing midnight IST: opened Dec 10 22:00 IST (16:30 UTC), closed Dec 11 06:00 IST (00:30 UTC)
      // Opening 1000 + Cash Sales (600 + 50) - Cash Refund (590) - Cash Expense (40) = 1020
      {
        id: 'sh-1',
        branchId: 'b1',
        cashierName: 'Alice',
        openedAt: '2026-12-10T16:30:00.000Z',
        closedAt: '2026-12-11T00:30:00.000Z',
        openingCash: 1000,
        countedCash: 1020,
        isOpen: false,
      },
      // Open shift -> variance must be null
      {
        id: 'sh-2',
        branchId: 'b2',
        cashierName: 'Bob',
        openedAt: '2026-12-12T04:00:00.000Z',
        closedAt: '',
        openingCash: 500,
        countedCash: null,
        isOpen: true,
      },
    ],
  };
}

describe('Reports & Analytics Audit — Phases 1 to 4', () => {
  beforeEach(() => {
    setReportDataset(buildSeededDataset());
  });

  it('Phase 1: catalog has unique IDs, cashier-sales in sales, tax-report in financial', () => {
    const ids = REPORT_REGISTRY.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(REPORT_REGISTRY.find((r) => r.id === 'cashier-sales')?.group).toBe('sales');
    expect(REPORT_REGISTRY.find((r) => r.id === 'tax-report')?.group).toBe('financial');
  });

  it('Phase 2: IST date conversion, paise math, safePercent, Indian number formatting, ageing boundaries', () => {
    expect(toIstDateKey('2026-12-10T18:29:00.000Z')).toBe('2026-12-10');
    expect(toIstDateKey('2026-12-10T18:30:00.000Z')).toBe('2026-12-11');
    expect(fromPaise(toPaise(0.1) + toPaise(0.2))).toBe(0.3);
    expect(sumPaise([100.1, 200.2])).toBe(300.3);
    expect(safePercent(50, 0)).toBe(0);
    expect(formatIndianNumber(123456.78)).toBe('1,23,456.78');

    expect(getAgingBucket('2026-12-20', '2026-12-15')).toBe('NOT_YET_DUE');
    expect(getAgingBucket('2026-12-15', '2026-12-15')).toBe('0-30');
    expect(getIstDaysDiff('2026-11-15', '2026-12-15')).toBe(30);
    expect(getAgingBucket('2026-11-15', '2026-12-15')).toBe('0-30');
    expect(getAgingBucket('2026-11-14', '2026-12-15')).toBe('31-60');
    expect(getAgingBucket('2026-10-16', '2026-12-15')).toBe('31-60');
    expect(getAgingBucket('2026-10-15', '2026-12-15')).toBe('61-90');
    expect(getAgingBucket('2026-09-16', '2026-12-15')).toBe('61-90');
    expect(getAgingBucket('2026-09-15', '2026-12-15')).toBe('91+');
  });

  it('Phase 3 (Sales): Walk-in grouping, split payments, inclusive tax, Bottom N, cancelled exclusion', () => {
    const f = makeFilters();
    const cust = ReportsService.getCustomerSales(f);
    expect(cust.rows.find((r: any) => r.name === 'Walk-in')).toBeDefined();

    const pay = ReportsService.getPaymentModeReport(f);
    // Cash: +600 (inv-1) +50 (inv-2) -590 (cn-1) = 60; UPI: 580; cancelled bill ignored
    expect(pay.totalsRow?.cash).toBe(60);
    expect(pay.totalsRow?.upi).toBe(580);

    const bottom = ReportsService.getProductSales(makeFilters({ topBottom: 'BOTTOM_5' }));
    expect(bottom.rows.every((r: any) => r.qtySold > 0)).toBe(true);
  });

  it('Phase 3 (Inventory): Low stock, Expiry, Dead stock, Stock movement transfers', () => {
    const f = makeFilters();
    const low = ReportsService.getLowStock(f);
    // p2 has reorderLevel 0 -> skipped; p4 has stock -2 <= 2
    expect(low.rows.find((r: any) => r.sku === 'RB-10')).toBeUndefined();
    expect(low.rows.every((r: any) => r.suggestedOrder >= 0)).toBe(true);

    const exp = ReportsService.getExpiryStock(f);
    expect(exp.rows.find((r: any) => r.batchNumber === 'B-ZERO')).toBeUndefined();
    expect(exp.rows.find((r: any) => r.batchNumber === 'B-NULL')).toBeUndefined();
    expect(exp.rows.find((r: any) => r.batchNumber === 'B-TODAY')?.bucket).toBe('Expiring in 30 days');
    expect(exp.rows.find((r: any) => r.batchNumber === 'B-EXP')?.bucket).toBe('Expired');

    const dead = ReportsService.getDeadStock(f);
    expect(dead.rows.find((r: any) => r.sku === 'NSW-1')?.lastSoldDate).toBe('Never sold');
    expect(dead.rows.find((r: any) => r.sku === 'ZSD-1')).toBeUndefined();

    const movAll = ReportsService.getStockMovement(makeFilters({ productId: 'p1', branchId: 'ALL' }));
    // Opening = 10, Purchase = +5, Sale = -2 (transfers excluded on ALL), Closing = 13
    expect(movAll.summaryCards[0].value).toBe('10');
    expect(movAll.summaryCards[1].value).toBe('+5');
    expect(movAll.summaryCards[2].value).toBe('-2');
    expect(movAll.summaryCards[3].value).toBe('13');
  });

  it('Phase 3 (Tax & POS): GST slabs, ineligible ITC excluded, shift cash expenses & open shift', () => {
    const f = makeFilters();
    const tax = ReportsService.getTaxReport(f);
    expect(tax.rows.find((r: any) => r.rate === 'Exempt')).toBeDefined();
    // Eligible ITC = 180 (PB-1001) - 36 (PR-1001) = 144 (PB-INELIG excluded)
    expect(tax.totalsRow?.inputTax).toBe(144);
    // Output tax: inv-1 (180) + inv-2 (18) + inv-3 (90) - cn-1 (90) = 198
    expect(tax.totalsRow?.outputTax).toBe(198);

    const shifts = ReportsService.getShiftReport(f);
    const sh1 = shifts.rows.find((r: any) => r.id === 'sh-1');
    const sh2 = shifts.rows.find((r: any) => r.id === 'sh-2');
    expect(sh1?.expectedCash).toBe(1020);
    expect(sh1?.variance).toBe(0);
    expect(sh2?.status).toBe('Open');
    expect(sh2?.variance).toBeNull();
  });

  it('Phase 4: Cross-report reconciliation assertions across Sales, Tax, AR/AP, and Financials', () => {
    const f = makeFilters();

    const salesSum = ReportsService.getSalesSummary(f);
    const branchSales = ReportsService.getBranchSales(f);
    const prodSales = ReportsService.getProductSales(f);
    const custSales = ReportsService.getCustomerSales(f);
    const cashierSales = ReportsService.getCashierSales(f);

    const netFromSummary = salesSum.totalsRow?.net;
    const netFromBranch = branchSales.totalsRow?.net;
    const netFromProd = sumPaise(prodSales.rows.map((r: any) => r.netSales));
    const netFromCust = sumPaise(custSales.rows.map((r: any) => r.totalSales));
    const netFromCashier = sumPaise(cashierSales.rows.map((r: any) => r.net));

    expect(netFromBranch).toBe(netFromSummary);
    expect(netFromProd).toBe(netFromSummary);
    expect(netFromCust).toBe(netFromSummary);
    expect(netFromCashier).toBe(netFromSummary);

    // Tax Report output = Sales Summary tax
    const tax = ReportsService.getTaxReport(f);
    expect(tax.totalsRow?.outputTax).toBe(salesSum.totalsRow?.tax);

    // AP reconciliation: Accounts Payable total === Outstanding Purchases total
    const ap = ReportsService.getAccountsPayable(f);
    const outPurch = ReportsService.getOutstandingPurchases(f);
    expect(ap.totalsRow?.total).toBe(outPurch.totalsRow?.balance);

    // Trial Balance debits === credits
    const tb = ReportsService.getTrialBalance(f);
    expect(tb.totalsRow?.debit).toBe(tb.totalsRow?.credit);

    // Balance Sheet Assets === Liabilities + Equity
    const bs = ReportsService.getBalanceSheet(f);
    const checkCard = bs.summaryCards.find((c: any) => c.label.startsWith('Check'));
    expect(checkCard?.tone).toBe('success');

    // Cash Flow Opening + In - Out === Closing
    const cf = ReportsService.getCashFlow(f);
    const open = cf.rows[0].amount;
    const inflows = cf.rows[1].amount;
    const outflows = Math.abs(cf.rows[2].amount);
    const closing = cf.rows[5].amount;
    expect(fromPaise(toPaise(open) + toPaise(inflows) - toPaise(outflows))).toBe(closing);

    // General Ledger running balance with opening balance before range
    const glCash = ReportsService.getAccountLedger(f, 'a-cash');
    // Opening: 1000 + 500 (JV-001 on Nov 20) = 1500; Closing: 1500 + 600 (JV-002) = 2100
    expect(glCash.totalsRow?.debit).toBe(600);
    expect(glCash.totalsRow?.balance).toBe(2100);
  });
});
