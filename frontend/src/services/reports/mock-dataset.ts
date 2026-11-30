import {
  AccountRecord,
  BranchRecord,
  CustomerRecord,
  ExpenseRecord,
  JournalEntryRecord,
  PaymentMode,
  ProductRecord,
  PurchaseBillRecord,
  SaleBillRecord,
  ShiftSummaryRecord,
  StockMovementRecord,
  SupplierRecord,
} from './types';
import { round2, toIsoDate } from './date-utils';

export const REPORT_BRANCHES: BranchRecord[] = [
  { id: 'br-chn', name: 'Chennai HQ', code: 'CHN-01', warehouseName: 'Chennai Central WH' },
  { id: 'br-blr', name: 'Bengaluru Indiranagar', code: 'BLR-02', warehouseName: 'Bengaluru East WH' },
  { id: 'br-cbe', name: 'Coimbatore RS Puram', code: 'CBE-03', warehouseName: 'Coimbatore West WH' },
];

export const REPORT_CUSTOMERS: CustomerRecord[] = [
  { id: 'cust-walkin', name: 'Walk-in Customer', phone: '', isWalkIn: true },
  { id: 'cust-1', name: 'Ananya Krishnan', phone: '9840123456' },
  { id: 'cust-2', name: 'Karthik Subramanian', phone: '9840234567' },
  { id: 'cust-3', name: 'Meenakshi Sundaram', phone: '9840345678' },
  { id: 'cust-4', name: 'Raghavendra Rao', phone: '9840456789' },
  { id: 'cust-5', name: 'Divya Bharathi', phone: '9840567890' },
  { id: 'cust-6', name: 'Vikramaditya Nair', phone: '9840678901' },
  { id: 'cust-7', name: 'Priya Dharshini', phone: '9840789012' },
];

export const REPORT_SUPPLIERS: SupplierRecord[] = [
  { id: 'sup-1', name: 'Kaveri Agro Mills', phone: '9443112233', gstin: '33AAACK1111A1Z1' },
  { id: 'sup-2', name: 'Nilgiri Tea & Beverages', phone: '9443223344', gstin: '33AAACN2222B1Z2' },
  { id: 'sup-3', name: 'Southern Dairy Co-op', phone: '9443334455', gstin: '33AAACS3333C1Z3' },
  { id: 'sup-4', name: 'Deccan Personal Care', phone: '9845445566', gstin: '29AAACD4444D1Z4' },
  { id: 'sup-5', name: 'Metro Home Supplies', phone: '9845556677', gstin: '29AAACM5555E1Z5' },
  { id: 'sup-6', name: 'Coastal Spice Traders', phone: '9443667788', gstin: '33AAACC6666F1Z6' },
];

function daysFromToday(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toIsoDate(d);
}

export const REPORT_PRODUCTS: ProductRecord[] = [
  {
    id: 'p-101', name: 'Basmati Rice 5kg', sku: 'GR-101', category: 'Groceries', unit: 'BAG',
    salePrice: 540, avgCost: 430, latestCost: 445, taxRate: 5, reorderLevel: 15, trackExpiry: false,
    branchStock: { 'br-chn': 42, 'br-blr': 28, 'br-cbe': 19 },
  },
  {
    id: 'p-102', name: 'Whole Wheat Atta 5kg', sku: 'GR-102', category: 'Groceries', unit: 'BAG',
    salePrice: 245, avgCost: 192, latestCost: 198, taxRate: 0, reorderLevel: 20, trackExpiry: true,
    branchStock: { 'br-chn': 30, 'br-blr': 14, 'br-cbe': 22 },
    batches: [
      { batchNumber: 'BAT-26A', expiryDate: daysFromToday(18), qty: 14, branchId: 'br-chn' },
      { batchNumber: 'BAT-26B', expiryDate: daysFromToday(75), qty: 22, branchId: 'br-cbe' },
    ],
  },
  {
    id: 'p-103', name: 'Toor Dal Premium 1kg', sku: 'GR-103', category: 'Groceries', unit: 'PKT',
    salePrice: 168, avgCost: 132, latestCost: 136, taxRate: 0, reorderLevel: 25, trackExpiry: false,
    branchStock: { 'br-chn': 55, 'br-blr': 32, 'br-cbe': 24 },
  },
  {
    id: 'p-104', name: 'Cold Pressed Groundnut Oil 1L', sku: 'GR-104', category: 'Groceries', unit: 'BTL',
    salePrice: 295, avgCost: 235, latestCost: 242, taxRate: 5, reorderLevel: 18, trackExpiry: true,
    branchStock: { 'br-chn': 8, 'br-blr': 5, 'br-cbe': 3 },
    batches: [
      { batchNumber: 'OIL-09', expiryDate: daysFromToday(45), qty: 8, branchId: 'br-chn' },
      { batchNumber: 'OIL-10', expiryDate: daysFromToday(82), qty: 8, branchId: 'br-blr' },
    ],
  },
  {
    id: 'p-201', name: 'Assam Gold Tea 500g', sku: 'BV-201', category: 'Beverages', unit: 'BOX',
    salePrice: 260, avgCost: 195, latestCost: 202, taxRate: 5, reorderLevel: 12, trackExpiry: false,
    branchStock: { 'br-chn': 34, 'br-blr': 21, 'br-cbe': 17 },
  },
  {
    id: 'p-202', name: 'Filter Coffee Powder 250g', sku: 'BV-202', category: 'Beverages', unit: 'PKT',
    salePrice: 195, avgCost: 145, latestCost: 150, taxRate: 5, reorderLevel: 15, trackExpiry: false,
    branchStock: { 'br-chn': 20, 'br-blr': 11, 'br-cbe': 9 },
  },
  {
    id: 'p-203', name: 'Sparkling Mineral Water 1L', sku: 'BV-203', category: 'Beverages', unit: 'BTL',
    salePrice: 30, avgCost: 18, latestCost: 19, taxRate: 18, reorderLevel: 30, trackExpiry: false,
    branchStock: { 'br-chn': 84, 'br-blr': 60, 'br-cbe': 48 },
  },
  {
    id: 'p-301', name: 'Multigrain Sandwich Bread', sku: 'SN-301', category: 'Snacks & Bakery', unit: 'LOAF',
    salePrice: 55, avgCost: 38, latestCost: 40, taxRate: 5, reorderLevel: 15, trackExpiry: true,
    branchStock: { 'br-chn': 18, 'br-blr': 12, 'br-cbe': 8 },
    batches: [
      { batchNumber: 'BRD-E1', expiryDate: daysFromToday(-3), qty: 6, branchId: 'br-cbe' },
      { batchNumber: 'BRD-F2', expiryDate: daysFromToday(4), qty: 18, branchId: 'br-chn' },
    ],
  },
  {
    id: 'p-302', name: 'Roasted Salted Almonds 200g', sku: 'SN-302', category: 'Snacks & Bakery', unit: 'PKT',
    salePrice: 280, avgCost: 215, latestCost: 220, taxRate: 12, reorderLevel: 10, trackExpiry: false,
    branchStock: { 'br-chn': 16, 'br-blr': 12, 'br-cbe': 7 },
  },
  {
    id: 'p-303', name: 'Classic Potato Chips 90g', sku: 'SN-303', category: 'Snacks & Bakery', unit: 'PKT',
    salePrice: 40, avgCost: 27, latestCost: 28, taxRate: 12, reorderLevel: 25, trackExpiry: false,
    branchStock: { 'br-chn': 64, 'br-blr': 48, 'br-cbe': 36 },
  },
  {
    id: 'p-401', name: 'Farm Fresh Toned Milk 1L', sku: 'DY-401', category: 'Dairy & Fresh', unit: 'PKT',
    salePrice: 64, avgCost: 52, latestCost: 53, taxRate: 0, reorderLevel: 25, trackExpiry: true,
    branchStock: { 'br-chn': 40, 'br-blr': 32, 'br-cbe': 24 },
    batches: [
      { batchNumber: 'MLK-01', expiryDate: daysFromToday(2), qty: 40, branchId: 'br-chn' },
    ],
  },
  {
    id: 'p-402', name: 'Pure Cow Ghee 500ml', sku: 'DY-402', category: 'Dairy & Fresh', unit: 'JAR',
    salePrice: 390, avgCost: 310, latestCost: 320, taxRate: 12, reorderLevel: 10, trackExpiry: true,
    branchStock: { 'br-chn': 4, 'br-blr': 3, 'br-cbe': 2 },
    batches: [
      { batchNumber: 'GHE-22', expiryDate: daysFromToday(54), qty: 9, branchId: 'br-chn' },
    ],
  },
  {
    id: 'p-501', name: 'Herbal Moisturizing Soap 125g', sku: 'PC-501', category: 'Personal Care', unit: 'BAR',
    salePrice: 52, avgCost: 35, latestCost: 36, taxRate: 18, reorderLevel: 20, trackExpiry: false,
    branchStock: { 'br-chn': 50, 'br-blr': 38, 'br-cbe': 27 },
  },
  {
    id: 'p-502', name: 'Anti-Dandruff Shampoo 340ml', sku: 'PC-502', category: 'Personal Care', unit: 'BTL',
    salePrice: 299, avgCost: 215, latestCost: 222, taxRate: 18, reorderLevel: 12, trackExpiry: false,
    branchStock: { 'br-chn': 19, 'br-blr': 14, 'br-cbe': 9 },
  },
  {
    id: 'p-601', name: 'Liquid Laundry Detergent 1L', sku: 'HH-601', category: 'Household', unit: 'BTL',
    salePrice: 240, avgCost: 175, latestCost: 180, taxRate: 18, reorderLevel: 15, trackExpiry: false,
    branchStock: { 'br-chn': 24, 'br-blr': 18, 'br-cbe': 11 },
  },
  {
    id: 'p-602', name: 'Pine Floor Cleaner 1L', sku: 'HH-602', category: 'Household', unit: 'BTL',
    salePrice: 145, avgCost: 98, latestCost: 102, taxRate: 18, reorderLevel: 12, trackExpiry: false,
    branchStock: { 'br-chn': 0, 'br-blr': 4, 'br-cbe': 3 },
  },
  // Dead stock / slow-moving items (no recent sales)
  {
    id: 'p-701', name: 'Ceramic Aroma Diffuser Set', sku: 'HH-701', category: 'Household', unit: 'SET',
    salePrice: 650, avgCost: 420, latestCost: 420, taxRate: 18, reorderLevel: 4, trackExpiry: false,
    branchStock: { 'br-chn': 12, 'br-blr': 8, 'br-cbe': 5 },
  },
  {
    id: 'p-702', name: 'Imported Truffle Oil 100ml', sku: 'GR-702', category: 'Groceries', unit: 'BTL',
    salePrice: 890, avgCost: 640, latestCost: 640, taxRate: 12, reorderLevel: 3, trackExpiry: false,
    branchStock: { 'br-chn': 7, 'br-blr': 4, 'br-cbe': 2 },
  },
];

export const REPORT_ACCOUNTS: AccountRecord[] = [
  { id: 'acc-1000', code: '1000', name: 'Cash in Hand', group: 'ASSET', subGroup: 'Current Assets', isCash: true, openingBalance: 45000 },
  { id: 'acc-1010', code: '1010', name: 'HDFC Bank Current A/c', group: 'ASSET', subGroup: 'Bank Accounts', isBank: true, openingBalance: 320000 },
  { id: 'acc-1015', code: '1015', name: 'ICICI Merchant UPI/Card A/c', group: 'ASSET', subGroup: 'Bank Accounts', isBank: true, openingBalance: 145000 },
  { id: 'acc-1020', code: '1020', name: 'Inventory Asset', group: 'ASSET', subGroup: 'Current Assets', openingBalance: 240000 },
  { id: 'acc-1030', code: '1030', name: 'Accounts Receivable', group: 'ASSET', subGroup: 'Current Assets', openingBalance: 18000 },
  { id: 'acc-1500', code: '1500', name: 'Store Fixtures & POS Equipment', group: 'ASSET', subGroup: 'Fixed Assets', openingBalance: 185000 },
  { id: 'acc-2010', code: '2010', name: 'Accounts Payable', group: 'LIABILITY', subGroup: 'Current Liabilities', openingBalance: 54000 },
  { id: 'acc-2020', code: '2020', name: 'GST Payable (Net)', group: 'LIABILITY', subGroup: 'Tax Liabilities', openingBalance: 14200 },
  { id: 'acc-3000', code: '3000', name: 'Owner Capital & Retained Earnings', group: 'EQUITY', subGroup: 'Equity', openingBalance: 884800 },
  { id: 'acc-4000', code: '4000', name: 'Retail Sales Revenue', group: 'INCOME', subGroup: 'Operating Income', openingBalance: 0 },
  { id: 'acc-5000', code: '5000', name: 'Cost of Goods Sold (COGS)', group: 'EXPENSE', subGroup: 'Direct Cost', openingBalance: 0 },
  { id: 'acc-5100', code: '5100', name: 'Store Rent & Utilities', group: 'EXPENSE', subGroup: 'Operating Expense', openingBalance: 0 },
  { id: 'acc-5200', code: '5200', name: 'Staff Salaries & Wages', group: 'EXPENSE', subGroup: 'Operating Expense', openingBalance: 0 },
  { id: 'acc-5300', code: '5300', name: 'Logistics & Packaging', group: 'EXPENSE', subGroup: 'Operating Expense', openingBalance: 0 },
];

function buildSixMonthDataset() {
  const today = new Date();
  const activeProducts = REPORT_PRODUCTS.filter((p) => !['p-701', 'p-702'].includes(p.id));
  const cashiers = ['Aarav', 'Deepika', 'Suresh'];
  const modes: PaymentMode[] = ['CASH', 'UPI', 'CARD'];

  const salesBills: SaleBillRecord[] = [];
  const purchaseBills: PurchaseBillRecord[] = [];
  const stockMovements: StockMovementRecord[] = [];
  const expenses: ExpenseRecord[] = [];
  const journalEntries: JournalEntryRecord[] = [];
  const shifts: ShiftSummaryRecord[] = [];

  // Deterministic pseudo-random generator for stable numbers
  let seed = 42;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // Generate 180 days (~6 months) of activity
  let saleSeq = 1001;
  let purSeq = 5001;
  let jrnSeq = 1;
  let expSeq = 1;

  for (let daysAgo = 175; daysAgo >= 0; daysAgo -= 2) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo);
    const isoDay = toIsoDate(d);
    const branch = REPORT_BRANCHES[daysAgo % 3];
    const cashier = cashiers[daysAgo % 3];
    const shiftId = `sh-${isoDay}-${branch.code}`;

    // 2 sales bills per sampled day
    for (let b = 0; b < 2; b++) {
      const p1 = activeProducts[Math.floor(nextRand() * activeProducts.length)];
      const p2 = activeProducts[Math.floor(nextRand() * activeProducts.length)];
      const q1 = 1 + Math.floor(nextRand() * 3);
      const q2 = 1 + Math.floor(nextRand() * 2);
      const cust =
        b === 0 && daysAgo % 4 === 0
          ? REPORT_CUSTOMERS[0]
          : REPORT_CUSTOMERS[1 + Math.floor(nextRand() * (REPORT_CUSTOMERS.length - 1))];

      const items = [
        { productId: p1.id, qty: q1, rate: p1.salePrice, discount: b === 1 ? 10 : 0, taxRate: p1.taxRate },
        ...(p2.id !== p1.id
          ? [{ productId: p2.id, qty: q2, rate: p2.salePrice, discount: 0, taxRate: p2.taxRate }]
          : []),
      ];

      const net = items.reduce((s, it) => {
        const sub = it.qty * it.rate - it.discount;
        return s + sub + (sub * it.taxRate) / 100;
      }, 0);
      const grand = Math.round(net);
      const mode = modes[(saleSeq + b) % 3];
      const isPartial = !cust.isWalkIn && daysAgo <= 75 && saleSeq % 13 === 0;
      const paid = isPartial ? Math.round(grand * 0.6) : grand;
      const billNumber = `INV-${saleSeq++}`;

      const payments: Array<{ mode: PaymentMode; amount: number }> =
        saleSeq % 7 === 0 && !isPartial
          ? [
              { mode: 'CASH', amount: Math.floor(paid / 2) },
              { mode: 'UPI', amount: paid - Math.floor(paid / 2) },
            ]
          : [{ mode, amount: paid }];

      salesBills.push({
        id: `sale-${billNumber}`,
        billNumber,
        date: `${isoDay}T${10 + b * 4}:15:00.000Z`,
        branchId: branch.id,
        cashierName: cashier,
        shiftId,
        customerId: cust.id,
        items,
        payments,
      });

      for (const it of items) {
        stockMovements.push({
          id: `mov-s-${billNumber}-${it.productId}`,
          date: `${isoDay}T${10 + b * 4}:15:00.000Z`,
          branchId: branch.id,
          productId: it.productId,
          type: 'SALE',
          qtyDelta: -it.qty,
          sourceDoc: billNumber,
          sourceType: 'SALE',
        });
      }

      const revenue = round2(items.reduce((s, it) => s + (it.qty * it.rate - it.discount), 0));
      const tax = round2(grand - revenue);
      const cogs = round2(
        items.reduce((s, it) => {
          const prod = REPORT_PRODUCTS.find((x) => x.id === it.productId);
          return s + it.qty * (prod?.avgCost || 0);
        }, 0),
      );
      const cashAccId = mode === 'CASH' ? 'acc-1000' : 'acc-1015';

      journalEntries.push({
        id: `jrn-${jrnSeq}`,
        voucherNo: `JV-${1000 + jrnSeq++}`,
        date: isoDay,
        branchId: branch.id,
        narration: `Retail Sale ${billNumber}`,
        lines: [
          ...(paid > 0 ? [{ accountId: cashAccId, debit: paid, credit: 0 }] : []),
          ...(grand - paid > 0 ? [{ accountId: 'acc-1030', debit: round2(grand - paid), credit: 0 }] : []),
          { accountId: 'acc-4000', debit: 0, credit: revenue },
          ...(tax > 0 ? [{ accountId: 'acc-2020', debit: 0, credit: tax }] : []),
          { accountId: 'acc-5000', debit: cogs, credit: 0 },
          { accountId: 'acc-1020', debit: 0, credit: cogs },
        ],
      });
    }

    // Add a shift summary for recent 14 days
    if (daysAgo <= 14) {
      shifts.push({
        id: shiftId,
        branchId: branch.id,
        cashierName: cashier,
        openedAt: `${isoDay}T09:00:00.000Z`,
        closedAt: `${isoDay}T21:00:00.000Z`,
        openingCash: 2000,
        countedCash: 2000 + (daysAgo % 3 === 0 ? -50 : 0),
      });
    }

    // Periodic sales return
    if (daysAgo % 24 === 0 && salesBills.length > 0) {
      const orig = salesBills[salesBills.length - 1];
      const retItem = orig.items[0];
      const retAmt = Math.round(retItem.rate + (retItem.rate * retItem.taxRate) / 100);
      const retNo = `RET-${saleSeq++}`;
      salesBills.push({
        id: `sale-${retNo}`,
        billNumber: retNo,
        date: `${isoDay}T17:30:00.000Z`,
        branchId: orig.branchId,
        cashierName: orig.cashierName,
        shiftId,
        customerId: orig.customerId,
        items: [{ ...retItem, qty: 1, discount: 0 }],
        payments: [{ mode: 'CASH', amount: retAmt }],
        isReturn: true,
        originalBillNumber: orig.billNumber,
        refundReason: 'Damaged packaging',
      });
      stockMovements.push({
        id: `mov-r-${retNo}`,
        date: `${isoDay}T17:30:00.000Z`,
        branchId: orig.branchId,
        productId: retItem.productId,
        type: 'RETURN_IN',
        qtyDelta: 1,
        sourceDoc: retNo,
        sourceType: 'RETURN',
      });
    }

    // Purchase bills every ~10 days
    if (daysAgo % 10 === 0) {
      const sup = REPORT_SUPPLIERS[(purSeq) % REPORT_SUPPLIERS.length];
      const prod = activeProducts[(purSeq * 2) % activeProducts.length];
      const qty = 15 + (purSeq % 20);
      const sub = qty * prod.avgCost;
      const total = Math.round(sub + (sub * prod.taxRate) / 100);
      const due = new Date(d);
      due.setDate(due.getDate() + 30);
      const billNo = `PI-${purSeq++}`;
      const paidAmt = daysAgo > 80 ? total : daysAgo > 35 ? Math.round(total * 0.5) : 0;

      purchaseBills.push({
        id: `pur-${billNo}`,
        billNumber: billNo,
        date: `${isoDay}T11:00:00.000Z`,
        dueDate: toIsoDate(due),
        branchId: branch.id,
        supplierId: sup.id,
        items: [{ productId: prod.id, qty, cost: prod.avgCost, taxRate: prod.taxRate }],
        paidAmount: paidAmt,
      });

      stockMovements.push({
        id: `mov-p-${billNo}`,
        date: `${isoDay}T11:00:00.000Z`,
        branchId: branch.id,
        productId: prod.id,
        type: 'PURCHASE',
        qtyDelta: qty,
        sourceDoc: billNo,
        sourceType: 'PURCHASE',
      });

      journalEntries.push({
        id: `jrn-${jrnSeq}`,
        voucherNo: `JV-${1000 + jrnSeq++}`,
        date: isoDay,
        branchId: branch.id,
        narration: `Purchase ${billNo} from ${sup.name}`,
        lines: [
          { accountId: 'acc-1020', debit: round2(sub), credit: 0 },
          ...(total - sub > 0 ? [{ accountId: 'acc-2020', debit: round2(total - sub), credit: 0 }] : []),
          ...(paidAmt > 0 ? [{ accountId: 'acc-1010', debit: 0, credit: paidAmt }] : []),
          ...(total - paidAmt > 0 ? [{ accountId: 'acc-2010', debit: 0, credit: round2(total - paidAmt) }] : []),
        ],
      });
    }

    // Purchase return every ~40 days
    if (daysAgo % 40 === 0 && purchaseBills.length > 0) {
      const orig = purchaseBills[purchaseBills.length - 1];
      const item = orig.items[0];
      const retNo = `PRN-${purSeq++}`;
      purchaseBills.push({
        id: `pur-${retNo}`,
        billNumber: retNo,
        date: `${isoDay}T15:00:00.000Z`,
        dueDate: isoDay,
        branchId: orig.branchId,
        supplierId: orig.supplierId,
        items: [{ ...item, qty: 2 }],
        paidAmount: 0,
        isReturn: true,
        originalBillNumber: orig.billNumber,
        returnReason: 'Short expiry batch',
      });
      stockMovements.push({
        id: `mov-pr-${retNo}`,
        date: `${isoDay}T15:00:00.000Z`,
        branchId: orig.branchId,
        productId: item.productId,
        type: 'RETURN_OUT',
        qtyDelta: -2,
        sourceDoc: retNo,
        sourceType: 'RETURN',
      });
    }
  }

  // Monthly operating expenses for the last 6 months
  for (let m = 5; m >= 0; m--) {
    const expDate = new Date(today.getFullYear(), today.getMonth() - m, 5);
    const isoExp = toIsoDate(expDate);
    const monthCats = [
      { category: 'Store Rent & Utilities', accountId: 'acc-5100', amount: 32000, mode: 'CARD' as PaymentMode },
      { category: 'Staff Salaries & Wages', accountId: 'acc-5200', amount: 48000, mode: 'UPI' as PaymentMode },
      { category: 'Logistics & Packaging', accountId: 'acc-5300', amount: 6500, mode: 'CASH' as PaymentMode },
    ];
    for (const ec of monthCats) {
      const vNo = `EXP-${100 + expSeq++}`;
      expenses.push({
        id: `exp-${vNo}`,
        voucherNo: vNo,
        date: isoExp,
        branchId: 'br-chn',
        category: ec.category,
        amount: ec.amount,
        mode: ec.mode,
        notes: `${ec.category} for ${isoExp.slice(0, 7)}`,
      });
      journalEntries.push({
        id: `jrn-${jrnSeq}`,
        voucherNo: `JV-${1000 + jrnSeq++}`,
        date: isoExp,
        branchId: 'br-chn',
        narration: `${ec.category} (${vNo})`,
        lines: [
          { accountId: ec.accountId, debit: ec.amount, credit: 0 },
          { accountId: ec.mode === 'CASH' ? 'acc-1000' : 'acc-1010', debit: 0, credit: ec.amount },
        ],
      });
    }
  }

  // Add one stock transfer and one adjustment for Stock Movement coverage
  const recentIso = toIsoDate(today);
  stockMovements.push(
    {
      id: 'mov-trf-1',
      date: `${recentIso}T09:30:00.000Z`,
      branchId: 'br-chn',
      productId: 'p-101',
      type: 'TRANSFER_OUT',
      qtyDelta: -5,
      sourceDoc: 'TRF-2001',
      sourceType: 'TRANSFER',
    },
    {
      id: 'mov-trf-2',
      date: `${recentIso}T09:30:00.000Z`,
      branchId: 'br-blr',
      productId: 'p-101',
      type: 'TRANSFER_IN',
      qtyDelta: 5,
      sourceDoc: 'TRF-2001',
      sourceType: 'TRANSFER',
    },
    {
      id: 'mov-adj-1',
      date: `${recentIso}T12:00:00.000Z`,
      branchId: 'br-cbe',
      productId: 'p-301',
      type: 'ADJUSTMENT',
      qtyDelta: -2,
      sourceDoc: 'ADJ-3001',
      sourceType: 'ADJUSTMENT',
    },
  );

  return {
    branches: REPORT_BRANCHES,
    products: REPORT_PRODUCTS,
    customers: REPORT_CUSTOMERS,
    suppliers: REPORT_SUPPLIERS,
    accounts: REPORT_ACCOUNTS,
    salesBills,
    purchaseBills,
    stockMovements,
    expenses,
    journalEntries,
    shifts,
  };
}

const BASE_DATASET = buildSixMonthDataset();

/**
 * Returns the shared dataset snapshot, automatically merging any live POS bills
 * created in localStorage (`nirvagam_pos_bills_v2`) so new POS transactions appear in Reports.
 */
export function getSharedDataset() {
  if (typeof window === 'undefined') return BASE_DATASET;
  try {
    const rawPosBills = localStorage.getItem('nirvagam_pos_bills_v2');
    if (!rawPosBills) return BASE_DATASET;
    const posBills = JSON.parse(rawPosBills) as any[];
    if (!Array.isArray(posBills) || posBills.length === 0) return BASE_DATASET;

    const convertedSales: SaleBillRecord[] = posBills.map((pb) => ({
      id: pb.id,
      billNumber: pb.billNumber,
      date: pb.createdAt,
      branchId: 'br-chn',
      cashierName: pb.cashierName || 'Cashier',
      shiftId: 'sh-live',
      customerId: pb.customerId || 'cust-walkin',
      items: (pb.items || []).map((it: any) => ({
        productId: it.productId,
        qty: Number(it.qty || 0),
        rate: Number(it.rate || 0),
        discount: Number(it.discountAmount || 0),
        taxRate: Number(it.taxRate || 0),
      })),
      payments: (pb.payments || []).map((p: any) => ({
        mode: p.mode,
        amount: Number(p.amount || 0),
      })),
      isReturn: Boolean(pb.isRefund),
      originalBillNumber: pb.originalBillNumber,
      refundReason: pb.refundReason,
    }));

    return {
      ...BASE_DATASET,
      salesBills: [...convertedSales, ...BASE_DATASET.salesBills],
    };
  } catch {
    return BASE_DATASET;
  }
}
