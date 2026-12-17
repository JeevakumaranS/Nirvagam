import {
  formatCurrency,
  formatPeriodKey,
  fromPaise,
  getAgingBucket,
  getIstDaysDiff,
  isDateInRange,
  round2,
  safePercent,
  sumPaise,
  toIstDateKey,
  toPaise,
} from './date-utils';
import { getSharedDataset } from './live-dataset';
import {
  PurchaseBillRecord,
  ReportFilterState,
  ReportResult,
  SaleBillRecord,
  SourceDocumentDetail,
} from './types';

/**
 * REPORTS SERVICE LAYER
 *
 * All report aggregations, ageing buckets, ledger running balances, and stock valuations
 * live here, reading the tenant-scoped snapshot loaded from `/reports/dataset`.
 *
 * GST rounding rule: half-up to nearest paisa (2 decimal places) per line item.
 */

const EXCLUDED_DOC_STATUSES = new Set(['CANCELLED', 'VOID', 'DRAFT', 'DELETED']);

export function isValidSaleBill(bill: SaleBillRecord): boolean {
  if (bill.isCancelled || bill.isDraft || bill.isDeleted) return false;
  if (bill.status && EXCLUDED_DOC_STATUSES.has(bill.status.toUpperCase())) return false;
  return true;
}

export function isValidPurchaseBill(bill: PurchaseBillRecord): boolean {
  if (bill.isCancelled || bill.isDraft || bill.isDeleted) return false;
  if (bill.status && EXCLUDED_DOC_STATUSES.has(bill.status.toUpperCase())) return false;
  return true;
}

function isBranchAllowed(branchId: string, filters: ReportFilterState): boolean {
  if (filters.allowedBranchIds && filters.allowedBranchIds.length > 0) {
    if (!filters.allowedBranchIds.includes(branchId)) return false;
  }
  return filters.branchId === 'ALL' || branchId === filters.branchId;
}

function computeLineAmounts(
  qty: number,
  rate: number,
  discount: number,
  taxRate: number,
  pricesIncludeTax?: boolean,
) {
  const grossPaise = toPaise(qty * rate);
  const discountPaise = toPaise(discount);
  const netAfterDiscountPaise = Math.max(0, grossPaise - discountPaise);

  if (pricesIncludeTax && taxRate > 0) {
    const taxablePaise = Math.round(netAfterDiscountPaise / (1 + taxRate / 100));
    const taxPaise = netAfterDiscountPaise - taxablePaise;
    return {
      gross: fromPaise(grossPaise),
      discount: fromPaise(discountPaise),
      taxable: fromPaise(taxablePaise),
      tax: fromPaise(taxPaise),
      total: fromPaise(netAfterDiscountPaise),
    };
  }

  const taxPaise = Math.round((netAfterDiscountPaise * taxRate) / 100);
  return {
    gross: fromPaise(grossPaise),
    discount: fromPaise(discountPaise),
    taxable: fromPaise(netAfterDiscountPaise),
    tax: fromPaise(taxPaise),
    total: fromPaise(netAfterDiscountPaise + taxPaise),
  };
}

function summarizeSaleBill(bill: SaleBillRecord) {
  let grossPaise = 0;
  let discountsPaise = 0;
  let taxPaise = 0;
  let totalPaise = 0;

  for (const it of bill.items) {
    const line = computeLineAmounts(
      it.qty,
      it.rate,
      it.discount,
      it.taxRate,
      bill.pricesIncludeTax,
    );
    grossPaise += toPaise(line.gross);
    discountsPaise += toPaise(line.discount);
    taxPaise += toPaise(line.tax);
    totalPaise += toPaise(line.total);
  }

  const net = round2(
    bill.grandTotal !== undefined ? Math.abs(bill.grandTotal) : fromPaise(totalPaise),
  );
  const paid = round2(
    bill.paidAmount !== undefined
      ? Math.abs(bill.paidAmount)
      : sumPaise(bill.payments.map((p) => p.amount)),
  );
  const balance = round2(Math.max(0, fromPaise(toPaise(net) - toPaise(paid))));
  const taxableVal =
    bill.taxableAmount !== undefined
      ? Math.abs(bill.taxableAmount)
      : fromPaise(Math.max(0, grossPaise - discountsPaise));
  const discVal =
    bill.discountAmount !== undefined
      ? Math.abs(bill.discountAmount)
      : fromPaise(discountsPaise);

  return {
    gross: round2(taxableVal + discVal),
    discounts: round2(discVal),
    tax: round2(bill.taxAmount !== undefined ? Math.abs(bill.taxAmount) : fromPaise(taxPaise)),
    net,
    paid,
    balance,
  };
}

function summarizePurchaseBill(bill: PurchaseBillRecord) {
  let grossPaise = 0;
  let taxPaise = 0;
  for (const it of bill.items) {
    const lineGrossPaise = toPaise(it.qty * it.cost);
    grossPaise += lineGrossPaise;
    taxPaise += Math.round((lineGrossPaise * it.taxRate) / 100);
  }
  const net = round2(
    bill.grandTotal !== undefined
      ? Math.abs(bill.grandTotal)
      : fromPaise(grossPaise + taxPaise),
  );
  const balance = round2(
    bill.balanceAmount !== undefined
      ? Math.max(0, bill.balanceAmount)
      : Math.max(0, fromPaise(toPaise(net) - toPaise(bill.paidAmount))),
  );
  return {
    gross: round2(bill.taxableAmount !== undefined ? Math.abs(bill.taxableAmount) : fromPaise(grossPaise)),
    tax: round2(bill.taxAmount !== undefined ? Math.abs(bill.taxAmount) : fromPaise(taxPaise)),
    net,
    balance,
  };
}

function filterByBranchAndDate<T extends { branchId: string; date: string }>(
  rows: T[],
  filters: ReportFilterState,
): T[] {
  return rows.filter(
    (r) =>
      isBranchAllowed(r.branchId, filters) &&
      isDateInRange(r.date, filters.from, filters.to),
  );
}

function isProductAssignedToBranch(
  p: { isActive?: boolean; branchStock: Record<string, number> },
  filters: ReportFilterState,
): boolean {
  if (p.isActive === false) return false;
  if (filters.branchId === 'ALL') return true;
  return Object.prototype.hasOwnProperty.call(p.branchStock, filters.branchId);
}

export const ReportsService = {
  getMeta() {
    const ds = getSharedDataset();
    return {
      branches: ds.branches,
      accounts: ds.accounts,
      bankAccounts: ds.accounts.filter((a) => a.isBank),
      products: ds.products,
    };
  },

  getSourceDocument(docNumber: string): SourceDocumentDetail | null {
    const ds = getSharedDataset();
    const sale = ds.salesBills.find((b) => b.billNumber === docNumber);
    if (sale) {
      const s = summarizeSaleBill(sale);
      const cust = ds.customers.find((c) => c.id === sale.customerId);
      const branch = ds.branches.find((b) => b.id === sale.branchId);
      return {
        title: sale.isReturn ? 'Sales Return / Credit Note' : 'Sales Invoice',
        docNumber: sale.billNumber,
        date: sale.date.slice(0, 10),
        subtitle: `${branch?.name || ''} • Cashier: ${sale.cashierName}`,
        rows: [
          { label: 'Customer', value: cust?.name || 'Walk-in Customer' },
          { label: 'Gross', value: formatCurrency(s.gross) },
          { label: 'Discount', value: formatCurrency(s.discounts) },
          { label: 'Tax (GST)', value: formatCurrency(s.tax) },
          { label: 'Net Total', value: formatCurrency(s.net) },
          { label: 'Paid', value: formatCurrency(s.paid) },
        ],
        items: sale.items.map((it) => {
          const prod = ds.products.find((p) => p.id === it.productId);
          const amt = it.qty * it.rate - it.discount;
          return {
            name: prod?.name || it.productId,
            qty: it.qty,
            rate: formatCurrency(it.rate),
            total: formatCurrency(amt),
          };
        }),
      };
    }

    const pur = ds.purchaseBills.find((b) => b.billNumber === docNumber);
    if (pur) {
      const p = summarizePurchaseBill(pur);
      const sup = ds.suppliers.find((x) => x.id === pur.supplierId);
      const branch = ds.branches.find((b) => b.id === pur.branchId);
      return {
        title: pur.isReturn ? 'Purchase Return (Debit Note)' : 'Purchase Invoice',
        docNumber: pur.billNumber,
        date: pur.date.slice(0, 10),
        subtitle: `${branch?.name || ''} • Due: ${pur.dueDate}`,
        rows: [
          { label: 'Supplier', value: sup?.name || 'Supplier' },
          { label: 'Gross', value: formatCurrency(p.gross) },
          { label: 'Tax', value: formatCurrency(p.tax) },
          { label: 'Net Total', value: formatCurrency(p.net) },
          { label: 'Paid', value: formatCurrency(pur.paidAmount) },
          { label: 'Balance', value: formatCurrency(p.balance) },
        ],
        items: pur.items.map((it) => {
          const prod = ds.products.find((x) => x.id === it.productId);
          return {
            name: prod?.name || it.productId,
            qty: it.qty,
            rate: formatCurrency(it.cost),
            total: formatCurrency(it.qty * it.cost),
          };
        }),
      };
    }

    const jrn = ds.journalEntries.find((j) => j.voucherNo === docNumber);
    if (jrn) {
      return {
        title: 'Journal Voucher',
        docNumber: jrn.voucherNo,
        date: jrn.date,
        subtitle: jrn.narration,
        rows: jrn.lines.map((l) => {
          const acc = ds.accounts.find((a) => a.id === l.accountId);
          return {
            label: `${l.account?.code || acc?.code || ''} ${l.account?.name || acc?.name || ''}`.trim(),
            value: l.debit > 0 ? `Dr ${formatCurrency(l.debit)}` : `Cr ${formatCurrency(l.credit)}`,
          };
        }),
      };
    }

    return null;
  },

  /* ======================================================================== */
  /* A. SALES REPORTS                                                         */
  /* ======================================================================== */

  getSalesSummary(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const period = filters.period || 'DAILY';
    const bills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const map = new Map<string, { period: string; bills: number; gross: number; discounts: number; tax: number; returns: number; net: number }>();

    for (const b of bills) {
      const key = formatPeriodKey(b.date, period);
      const s = summarizeSaleBill(b);
      const cur = map.get(key) || { period: key, bills: 0, gross: 0, discounts: 0, tax: 0, returns: 0, net: 0 };
      if (b.isReturn) {
        cur.returns = round2(cur.returns + s.net);
        cur.tax = round2(cur.tax - s.tax);
        cur.net = round2(cur.net - s.net);
      } else {
        cur.bills += 1;
        cur.gross = round2(cur.gross + s.gross);
        cur.discounts = round2(cur.discounts + s.discounts);
        cur.tax = round2(cur.tax + s.tax);
        cur.net = round2(cur.net + s.net);
      }
      map.set(key, cur);
    }

    const rows = Array.from(map.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((r) => ({ ...r, avgBill: r.bills > 0 ? round2(r.net / r.bills) : 0 }));

    const totalBills = rows.reduce((s, r) => s + r.bills, 0);
    const totalGross = round2(rows.reduce((s, r) => s + r.gross, 0));
    const totalDisc = round2(rows.reduce((s, r) => s + r.discounts, 0));
    const totalTax = round2(rows.reduce((s, r) => s + r.tax, 0));
    const totalRet = round2(rows.reduce((s, r) => s + r.returns, 0));
    const totalNet = round2(rows.reduce((s, r) => s + r.net, 0));

    return {
      title: `Sales Summary (${period})`,
      summaryCards: [
        { label: 'Total Bills', value: String(totalBills) },
        { label: 'Gross Sales', value: formatCurrency(totalGross) },
        { label: 'Returns', value: formatCurrency(totalRet), tone: 'danger' },
        { label: 'Net Sales', value: formatCurrency(totalNet), tone: 'success' },
      ],
      chart: {
        title: `Net Sales Trend (${period})`,
        type: 'line',
        primaryLabel: 'Net Sales',
        data: rows.slice(-16).map((r) => ({ label: r.period, value: r.net })),
      },
      columns: [
        { key: 'period', label: 'Period', sortable: true },
        { key: 'bills', label: 'Bills', align: 'right', sortable: true },
        { key: 'gross', label: 'Gross Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'discounts', label: 'Discounts', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'tax', label: 'Tax (GST)', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'returns', label: 'Returns', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'net', label: 'Net Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'avgBill', label: 'Avg Bill', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: {
        period: 'TOTAL',
        bills: totalBills,
        gross: totalGross,
        discounts: totalDisc,
        tax: totalTax,
        returns: totalRet,
        net: totalNet,
        avgBill: totalBills > 0 ? round2(totalNet / totalBills) : 0,
      },
    };
  },

  getProductSales(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const bills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const map = new Map<string, any>();

    for (const p of ds.products) {
      map.set(p.id, {
        id: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category,
        qtySold: 0,
        salesAmount: 0,
        discount: 0,
        tax: 0,
        returns: 0,
        netSales: 0,
        costTotal: 0,
      });
    }

    for (const b of bills) {
      for (const it of b.items) {
        const cur = map.get(it.productId);
        if (!cur) continue;
        const prod = ds.products.find((p) => p.id === it.productId);
        const line = computeLineAmounts(
          it.qty,
          it.rate,
          it.discount,
          it.taxRate,
          b.pricesIncludeTax,
        );

        if (b.isReturn) {
          cur.qtySold -= it.qty;
          cur.returns = round2(cur.returns + line.total);
          cur.tax = round2(cur.tax - line.tax);
          cur.netSales = round2(cur.netSales - line.total);
          cur.costTotal = round2(cur.costTotal - it.qty * (prod?.avgCost || 0));
        } else {
          cur.qtySold += it.qty;
          cur.salesAmount = round2(cur.salesAmount + line.gross);
          cur.discount = round2(cur.discount + line.discount);
          cur.tax = round2(cur.tax + line.tax);
          cur.netSales = round2(cur.netSales + line.total);
          cur.costTotal = round2(cur.costTotal + it.qty * (prod?.avgCost || 0));
        }
      }
    }

    let rows = Array.from(map.values())
      .filter((r) => r.qtySold !== 0 || r.salesAmount > 0 || r.returns > 0)
      .map((r) => {
        const netExTax = round2(r.netSales - r.tax);
        const marginPct = safePercent(netExTax - r.costTotal, netExTax);
        return { ...r, marginPct };
      })
      .sort((a, b) => b.netSales - a.netSales || String(a.id).localeCompare(String(b.id)));

    if (filters.topBottom === 'TOP_5') rows = rows.slice(0, 5);
    if (filters.topBottom === 'TOP_10') rows = rows.slice(0, 10);
    if (filters.topBottom === 'BOTTOM_5') {
      rows = [...rows]
        .filter((r) => r.salesAmount > 0 && r.qtySold > 0)
        .sort((a, b) => a.netSales - b.netSales || String(a.id).localeCompare(String(b.id)))
        .slice(0, 5);
    }

    const totalQty = rows.reduce((s, r) => s + r.qtySold, 0);
    const totalSales = round2(rows.reduce((s, r) => s + r.salesAmount, 0));
    const totalNet = round2(rows.reduce((s, r) => s + r.netSales, 0));
    const totalTax = round2(rows.reduce((s, r) => s + r.tax, 0));

    return {
      title: 'Product-wise Sales',
      summaryCards: [
        { label: 'Products Sold', value: String(rows.length) },
        { label: 'Units Sold', value: String(totalQty) },
        { label: 'Tax Collected', value: formatCurrency(totalTax) },
        { label: 'Net Sales', value: formatCurrency(totalNet), tone: 'success' },
      ],
      chart: {
        title: 'Top Products by Net Sales',
        type: 'bar',
        primaryLabel: 'Net Sales',
        data: rows.slice(0, 8).map((r) => ({ label: r.sku, value: r.netSales })),
      },
      columns: [
        { key: 'name', label: 'Product', sortable: true },
        { key: 'sku', label: 'SKU', sortable: true },
        { key: 'category', label: 'Category', sortable: true },
        { key: 'qtySold', label: 'Qty Sold', align: 'right', sortable: true },
        { key: 'salesAmount', label: 'Sales Amt', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'discount', label: 'Discount', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'tax', label: 'Tax', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'returns', label: 'Returns', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'netSales', label: 'Net Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'marginPct', label: 'Margin %', align: 'right', sortable: true, format: (v) => `${v}%` },
      ],
      rows,
      totalsRow: {
        name: 'TOTAL',
        sku: '',
        category: '',
        qtySold: totalQty,
        salesAmount: totalSales,
        discount: round2(rows.reduce((s, r) => s + r.discount, 0)),
        tax: totalTax,
        returns: round2(rows.reduce((s, r) => s + r.returns, 0)),
        netSales: totalNet,
        marginPct: '',
      },
    };
  },

  getCustomerSales(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const bills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const map = new Map<string, any>();

    for (const c of ds.customers) {
      map.set(c.id, {
        id: c.id,
        name: c.isWalkIn ? 'Walk-in' : c.name,
        isWalkIn: Boolean(c.isWalkIn),
        bills: 0,
        totalSales: 0,
        totalPaid: 0,
        outstanding: 0,
        lastPurchaseDate: '—',
      });
    }

    for (const b of bills) {
      const custRecord = b.customerId
        ? ds.customers.find((c) => c.id === b.customerId)
        : undefined;
      const isWalkIn = !b.customerId || Boolean(custRecord?.isWalkIn);
      const key = isWalkIn ? 'WALK_IN' : String(b.customerId);
      const cur = map.get(key) || {
        id: key,
        name: isWalkIn ? 'Walk-in' : custRecord?.name || 'Walk-in',
        isWalkIn,
        bills: 0,
        totalSales: 0,
        totalPaid: 0,
        outstanding: 0,
        lastPurchaseDate: '—',
      };
      const s = summarizeSaleBill(b);
      if (b.isReturn) {
        cur.totalSales = round2(cur.totalSales - s.net);
        cur.totalPaid = round2(cur.totalPaid - s.paid);
        cur.outstanding = round2(Math.max(0, cur.outstanding - (s.net - s.paid)));
      } else {
        cur.bills += 1;
        cur.totalSales = round2(cur.totalSales + s.net);
        cur.totalPaid = round2(cur.totalPaid + s.paid);
        cur.outstanding = round2(cur.outstanding + s.balance);
        const day = toIstDateKey(b.date);
        if (cur.lastPurchaseDate === '—' || day > cur.lastPurchaseDate) {
          cur.lastPurchaseDate = day;
        }
      }
      map.set(key, cur);
    }

    const rows = Array.from(map.values())
      .filter((r) => r.bills > 0 || r.totalSales !== 0)
      .sort((a, b) => b.totalSales - a.totalSales || String(a.id).localeCompare(String(b.id)));

    const walkInRow = rows.find((r) => r.isWalkIn);
    const totalSales = round2(rows.reduce((s, r) => s + r.totalSales, 0));
    const totalPaid = round2(rows.reduce((s, r) => s + r.totalPaid, 0));
    const totalOut = round2(rows.reduce((s, r) => s + r.outstanding, 0));

    return {
      title: 'Customer-wise Sales',
      summaryCards: [
        { label: 'Active Customers', value: String(rows.length) },
        { label: 'Walk-in Sales', value: formatCurrency(walkInRow?.totalSales || 0) },
        { label: 'Total Collected', value: formatCurrency(totalPaid), tone: 'success' },
        { label: 'Outstanding Due', value: formatCurrency(totalOut), tone: 'warning' },
      ],
      columns: [
        { key: 'name', label: 'Customer', sortable: true },
        { key: 'bills', label: 'Bills', align: 'right', sortable: true },
        { key: 'totalSales', label: 'Total Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'totalPaid', label: 'Total Paid', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'outstanding', label: 'Outstanding', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'lastPurchaseDate', label: 'Last Purchase', sortable: true },
      ],
      rows,
      totalsRow: {
        name: `TOTAL (Walk-in: ${formatCurrency(walkInRow?.totalSales || 0)})`,
        bills: rows.reduce((s, r) => s + r.bills, 0),
        totalSales,
        totalPaid,
        outstanding: totalOut,
        lastPurchaseDate: '',
      },
    };
  },

  getBranchSales(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const bills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const map = new Map<string, any>();

    for (const br of ds.branches) {
      if (!isBranchAllowed(br.id, filters)) continue;
      map.set(br.id, { id: br.id, branch: br.name, bills: 0, gross: 0, returns: 0, net: 0, sharePct: 0 });
    }

    for (const b of bills) {
      const cur = map.get(b.branchId);
      if (!cur) continue;
      const s = summarizeSaleBill(b);
      if (b.isReturn) {
        cur.returns = round2(cur.returns + s.net);
        cur.net = round2(cur.net - s.net);
      } else {
        cur.bills += 1;
        cur.gross = round2(cur.gross + s.gross);
        cur.net = round2(cur.net + s.net);
      }
    }

    const totalNet = round2(Array.from(map.values()).reduce((s, r) => s + r.net, 0));
    const rows = Array.from(map.values())
      .map((r) => ({
        ...r,
        sharePct: safePercent(r.net, totalNet),
      }))
      .sort((a, b) => b.net - a.net || String(a.id).localeCompare(String(b.id)));

    return {
      title: 'Branch-wise Sales',
      summaryCards: [
        { label: 'Branches', value: String(rows.length) },
        { label: 'Total Bills', value: String(rows.reduce((s, r) => s + r.bills, 0)) },
        { label: 'Total Returns', value: formatCurrency(rows.reduce((s, r) => s + r.returns, 0)), tone: 'danger' },
        { label: 'Net Sales', value: formatCurrency(totalNet), tone: 'success' },
      ],
      chart: {
        title: 'Branch Net Sales Comparison',
        type: 'bar',
        primaryLabel: 'Net Sales',
        data: rows.map((r) => ({ label: r.branch, value: r.net })),
      },
      columns: [
        { key: 'branch', label: 'Branch', sortable: true },
        { key: 'bills', label: 'Bills', align: 'right', sortable: true },
        { key: 'gross', label: 'Gross Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'returns', label: 'Returns', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'net', label: 'Net Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'sharePct', label: 'Share %', align: 'right', sortable: true, format: (v) => `${v}%` },
      ],
      rows,
      totalsRow: {
        branch: 'TOTAL',
        bills: rows.reduce((s, r) => s + r.bills, 0),
        gross: round2(rows.reduce((s, r) => s + r.gross, 0)),
        returns: round2(rows.reduce((s, r) => s + r.returns, 0)),
        net: totalNet,
        sharePct: 100,
      },
    };
  },

  getPaymentModeReport(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const allBills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const bills = allBills.filter((bill) => !bill.isReturn);
    const hasEmbeddedPayments = allBills.some((b) => (b.payments || []).length > 0);
    const receipts = filterByBranchAndDate(ds.payments, filters).filter(
      (payment) => payment.type === 'CUSTOMER_RECEIPT' || payment.type === 'CUSTOMER_REFUND',
    );
    let cash = 0;
    let upi = 0;
    let card = 0;
    let other = 0;
    let balanceDue = 0;

    const dayMap = new Map<string, {
      date: string;
      cash: number;
      upi: number;
      card: number;
      other: number;
      balanceDue: number;
    }>();

    const rowForDate = (date: string) => {
      const day = toIstDateKey(date);
      const current = dayMap.get(day) || {
        date: day,
        cash: 0,
        upi: 0,
        card: 0,
        other: 0,
        balanceDue: 0,
      };
      dayMap.set(day, current);
      return current;
    };

    const addPayment = (date: string, mode: string, amount: number) => {
      const row = rowForDate(date);
      if (mode === 'CASH') {
        cash = round2(cash + amount);
        row.cash = round2(row.cash + amount);
      } else if (mode === 'UPI') {
        upi = round2(upi + amount);
        row.upi = round2(row.upi + amount);
      } else if (mode === 'CARD') {
        card = round2(card + amount);
        row.card = round2(row.card + amount);
      } else if (mode !== 'CREDIT') {
        other = round2(other + amount);
        row.other = round2(row.other + amount);
      }
    };

    if (hasEmbeddedPayments) {
      for (const b of allBills) {
        const sign = b.isReturn ? -1 : 1;
        for (const p of b.payments || []) {
          addPayment(b.date, p.mode, p.amount * sign);
        }
      }
    } else {
      for (const payment of receipts) {
        const sign = payment.type === 'CUSTOMER_REFUND' ? -1 : 1;
        addPayment(payment.date, payment.mode, payment.amount * sign);
      }
    }

    for (const bill of bills) {
      const outstanding = summarizeSaleBill(bill).balance;
      if (outstanding <= 0) continue;
      const row = rowForDate(bill.date);
      balanceDue = round2(balanceDue + outstanding);
      row.balanceDue = round2(row.balanceDue + outstanding);
    }

    const rows = Array.from(dayMap.values()).sort((a, b) => b.date.localeCompare(a.date));

    return {
      title: 'Payment-Mode Report',
      subtitle: 'Customer receipts are sourced from payments; balance due is derived from sales invoices.',
      summaryCards: [
        { label: 'Cash Collected', value: formatCurrency(cash), tone: 'success' },
        { label: 'UPI Collected', value: formatCurrency(upi), tone: 'accent' },
        { label: 'Card Collected', value: formatCurrency(card) },
        { label: 'Other Modes', value: formatCurrency(other) },
        { label: 'Balance Due', value: formatCurrency(balanceDue), tone: 'warning' },
      ],
      chart: {
        title: 'Collection Share by Payment Mode',
        type: 'pie',
        data: [
          { label: 'Cash', value: cash, color: '#34c759' },
          { label: 'UPI', value: upi, color: '#007aff' },
          { label: 'Card', value: card, color: '#ff9f0a' },
          ...(other > 0 ? [{ label: 'Other Modes', value: other, color: '#8e8e93' }] : []),
          ...(balanceDue > 0 ? [{ label: 'Balance Due', value: balanceDue, color: '#ff3b30' }] : []),
        ],
      },
      columns: [
        { key: 'date', label: 'Date', sortable: true },
        { key: 'cash', label: 'Cash', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'upi', label: 'UPI', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'card', label: 'Card', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'other', label: 'Other Modes', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'balanceDue', label: 'Balance Due', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: {
        date: 'TOTAL',
        cash,
        upi,
        card,
        other,
        balanceDue,
      },
    };
  },

  /* ======================================================================== */
  /* B. PURCHASE REPORTS                                                      */
  /* ======================================================================== */

  getPurchaseSummary(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const period = filters.period || 'MONTHLY';
    const bills = filterByBranchAndDate(ds.purchaseBills, filters).filter(isValidPurchaseBill);
    const map = new Map<string, any>();

    for (const b of bills) {
      const key = formatPeriodKey(b.date, period);
      const s = summarizePurchaseBill(b);
      const cur = map.get(key) || { period: key, bills: 0, gross: 0, tax: 0, returns: 0, net: 0 };
      if (b.isReturn) {
        cur.returns = round2(cur.returns + s.net);
        cur.tax = round2(cur.tax - s.tax);
        cur.net = round2(cur.net - s.net);
      } else {
        cur.bills += 1;
        cur.gross = round2(cur.gross + s.gross);
        cur.tax = round2(cur.tax + s.tax);
        cur.net = round2(cur.net + s.net);
      }
      map.set(key, cur);
    }

    const rows = Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
    const totalNet = round2(rows.reduce((s, r) => s + r.net, 0));

    return {
      title: `Purchase Summary (${period})`,
      summaryCards: [
        { label: 'Purchase Bills', value: String(rows.reduce((s, r) => s + r.bills, 0)) },
        { label: 'Gross Purchase', value: formatCurrency(rows.reduce((s, r) => s + r.gross, 0)) },
        { label: 'Input Tax', value: formatCurrency(rows.reduce((s, r) => s + r.tax, 0)) },
        { label: 'Net Purchase', value: formatCurrency(totalNet), tone: 'accent' },
      ],
      chart: {
        title: `Purchase Spend Trend (${period})`,
        type: 'bar',
        primaryLabel: 'Net Purchase',
        data: rows.map((r) => ({ label: r.period, value: r.net })),
      },
      columns: [
        { key: 'period', label: 'Period', sortable: true },
        { key: 'bills', label: 'Bills', align: 'right', sortable: true },
        { key: 'gross', label: 'Gross Purchase', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'tax', label: 'Tax', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'returns', label: 'Returns', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'net', label: 'Net Purchase', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: {
        period: 'TOTAL',
        bills: rows.reduce((s, r) => s + r.bills, 0),
        gross: round2(rows.reduce((s, r) => s + r.gross, 0)),
        tax: round2(rows.reduce((s, r) => s + r.tax, 0)),
        returns: round2(rows.reduce((s, r) => s + r.returns, 0)),
        net: totalNet,
      },
    };
  },

  getSupplierPurchases(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const bills = filterByBranchAndDate(ds.purchaseBills, filters).filter(isValidPurchaseBill);
    const map = new Map<string, any>();

    for (const sup of ds.suppliers) {
      map.set(sup.id, { id: sup.id, supplier: sup.name, bills: 0, total: 0, paid: 0, returns: 0, outstanding: 0, lastDate: '—' });
    }

    for (const b of bills) {
      const cur = map.get(b.supplierId);
      if (!cur) continue;
      const s = summarizePurchaseBill(b);
      if (b.isReturn) {
        cur.returns = round2(cur.returns + s.net);
        cur.total = round2(cur.total - s.net);
        cur.outstanding = round2(Math.max(0, cur.outstanding - s.net));
      } else {
        cur.bills += 1;
        cur.total = round2(cur.total + s.net);
        cur.paid = round2(cur.paid + b.paidAmount);
        cur.outstanding = round2(Math.max(0, cur.outstanding + s.balance));
        const day = toIstDateKey(b.date);
        if (cur.lastDate === '—' || day > cur.lastDate) cur.lastDate = day;
      }
    }

    const rows = Array.from(map.values())
      .filter((r) => r.bills > 0 || r.returns > 0)
      .sort((a, b) => b.total - a.total || String(a.id).localeCompare(String(b.id)));
    return {
      title: 'Supplier-wise Purchases',
      summaryCards: [
        { label: 'Active Suppliers', value: String(rows.length) },
        { label: 'Total Purchased', value: formatCurrency(rows.reduce((s, r) => s + r.total, 0)) },
        { label: 'Paid', value: formatCurrency(rows.reduce((s, r) => s + r.paid, 0)), tone: 'success' },
        { label: 'Outstanding', value: formatCurrency(rows.reduce((s, r) => s + r.outstanding, 0)), tone: 'warning' },
      ],
      columns: [
        { key: 'supplier', label: 'Supplier', sortable: true },
        { key: 'bills', label: 'Bills', align: 'right', sortable: true },
        { key: 'total', label: 'Total Purchase', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'paid', label: 'Paid', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'outstanding', label: 'Outstanding', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'lastDate', label: 'Last Purchase Date', sortable: true },
      ],
      rows,
      totalsRow: {
        supplier: 'TOTAL',
        bills: rows.reduce((s, r) => s + r.bills, 0),
        total: round2(rows.reduce((s, r) => s + r.total, 0)),
        paid: round2(rows.reduce((s, r) => s + r.paid, 0)),
        outstanding: round2(rows.reduce((s, r) => s + r.outstanding, 0)),
        lastDate: '',
      },
    };
  },

  getProductPurchases(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const bills = filterByBranchAndDate(ds.purchaseBills, filters).filter((b) => !b.isReturn);
    const map = new Map<string, any>();

    for (const b of bills) {
      for (const it of b.items) {
        const prod = ds.products.find((p) => p.id === it.productId);
        if (!prod) continue;
        const cur = map.get(prod.id) || {
          id: prod.id,
          product: prod.name,
          qty: 0,
          totalCost: 0,
          avgCost: prod.avgCost,
          latestCost: prod.latestCost,
        };
        cur.qty += it.qty;
        cur.totalCost = round2(cur.totalCost + it.qty * it.cost);
        cur.avgCost = cur.qty > 0 ? round2(cur.totalCost / cur.qty) : prod.avgCost;
        map.set(prod.id, cur);
      }
    }

    const rows = Array.from(map.values()).sort((a, b) => b.totalCost - a.totalCost);
    return {
      title: 'Product-wise Purchases',
      summaryCards: [
        { label: 'Items Purchased', value: String(rows.length) },
        { label: 'Total Quantity', value: String(rows.reduce((s, r) => s + r.qty, 0)) },
        { label: 'Total Cost', value: formatCurrency(rows.reduce((s, r) => s + r.totalCost, 0)), tone: 'accent' },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'qty', label: 'Qty Purchased', align: 'right', sortable: true },
        { key: 'avgCost', label: 'Avg Cost', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'totalCost', label: 'Total Cost', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'latestCost', label: 'Latest Cost', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: {
        product: 'TOTAL',
        qty: rows.reduce((s, r) => s + r.qty, 0),
        avgCost: '',
        totalCost: round2(rows.reduce((s, r) => s + r.totalCost, 0)),
        latestCost: '',
      },
    };
  },

  getPurchaseReturns(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const returns = filterByBranchAndDate(ds.purchaseBills, filters).filter((b) => b.isReturn);
    const rows = returns.map((r) => {
      const s = summarizePurchaseBill(r);
      const sup = ds.suppliers.find((x) => x.id === r.supplierId);
      const qty = r.items.reduce((sum, i) => sum + i.qty, 0);
      return {
        id: r.id,
        sourceDoc: r.billNumber,
        returnNumber: r.billNumber,
        date: r.date.slice(0, 10),
        supplier: sup?.name || 'Supplier',
        originalBill: r.originalBillNumber || '—',
        items: r.items.length,
        qty,
        amount: s.net,
        reason: r.returnReason || '—',
      };
    });

    return {
      title: 'Purchase Returns',
      summaryCards: [
        { label: 'Debit Notes', value: String(rows.length) },
        { label: 'Returned Qty', value: String(rows.reduce((s, r) => s + r.qty, 0)) },
        { label: 'Return Amount', value: formatCurrency(rows.reduce((s, r) => s + r.amount, 0)), tone: 'danger' },
      ],
      columns: [
        { key: 'returnNumber', label: 'Return #', sortable: true },
        { key: 'date', label: 'Date', sortable: true },
        { key: 'supplier', label: 'Supplier', sortable: true },
        { key: 'originalBill', label: 'Original Bill', sortable: true },
        { key: 'items', label: 'Items', align: 'right', sortable: true },
        { key: 'qty', label: 'Qty', align: 'right', sortable: true },
        { key: 'amount', label: 'Amount', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'reason', label: 'Reason' },
      ],
      rows,
      totalsRow: {
        returnNumber: 'TOTAL',
        date: '',
        supplier: '',
        originalBill: '',
        items: rows.reduce((s, r) => s + r.items, 0),
        qty: rows.reduce((s, r) => s + r.qty, 0),
        amount: round2(rows.reduce((s, r) => s + r.amount, 0)),
        reason: '',
      },
    };
  },

  getOutstandingPurchases(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const todayStr = filters.to || toIstDateKey(new Date());
    const allBills = filterByBranchAndDate(ds.purchaseBills, filters).filter(isValidPurchaseBill);
    const bills = allBills.filter((b) => !b.isReturn);
    const returnsByOrig = new Map<string, number>();
    for (const r of allBills.filter((b) => b.isReturn && b.originalBillNumber)) {
      const key = r.originalBillNumber!;
      returnsByOrig.set(key, round2((returnsByOrig.get(key) || 0) + summarizePurchaseBill(r).net));
    }

    const rows = bills
      .map((b) => {
        const s = summarizePurchaseBill(b);
        const returnCredit = returnsByOrig.get(b.billNumber) || 0;
        const effectiveBalance = round2(Math.max(0, s.net - b.paidAmount - returnCredit));
        if (effectiveBalance <= 0) return null;
        const sup = ds.suppliers.find((x) => x.id === b.supplierId);
        const bucket = getAgingBucket(b.dueDate, todayStr);
        return {
          id: b.id,
          sourceDoc: b.billNumber,
          billNumber: b.billNumber,
          supplier: sup?.name || 'Supplier',
          billDate: toIstDateKey(b.date),
          dueDate: toIstDateKey(b.dueDate),
          amount: s.net,
          paid: b.paidAmount,
          balance: effectiveBalance,
          ageing: bucket === 'NOT_YET_DUE' ? 'Not yet due' : `${bucket} days`,
        };
      })
      .filter(Boolean) as any[];

    return {
      title: 'Outstanding Purchases (Bill-wise)',
      summaryCards: [
        { label: 'Unpaid Bills', value: String(rows.length) },
        { label: 'Bill Total', value: formatCurrency(rows.reduce((s, r) => s + r.amount, 0)) },
        { label: 'Total Paid', value: formatCurrency(rows.reduce((s, r) => s + r.paid, 0)), tone: 'success' },
        { label: 'Total Balance', value: formatCurrency(rows.reduce((s, r) => s + r.balance, 0)), tone: 'warning' },
      ],
      columns: [
        { key: 'billNumber', label: 'Bill #', sortable: true },
        { key: 'supplier', label: 'Supplier', sortable: true },
        { key: 'billDate', label: 'Bill Date', sortable: true },
        { key: 'dueDate', label: 'Due Date', sortable: true },
        { key: 'amount', label: 'Amount', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'paid', label: 'Paid', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'balance', label: 'Balance', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'ageing', label: 'Ageing Bucket', sortable: true },
      ],
      rows,
      totalsRow: {
        billNumber: 'TOTAL',
        supplier: '',
        billDate: '',
        dueDate: '',
        amount: round2(rows.reduce((s, r) => s + r.amount, 0)),
        paid: round2(rows.reduce((s, r) => s + r.paid, 0)),
        balance: round2(rows.reduce((s, r) => s + r.balance, 0)),
        ageing: '',
      },
    };
  },

  /* ======================================================================== */
  /* C. FINANCIAL REPORTS                                                     */
  /* ======================================================================== */

  getProfitAndLoss(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const entries = filterByBranchAndDate(ds.journalEntries, filters);
    const bal = new Map<string, number>();
    const accountById = new Map(ds.accounts.map((account) => [account.id, account]));
    const trendByMonth = new Map<
      string,
      { income: number; expenses: number }
    >();

    for (const j of entries) {
      const month = formatPeriodKey(j.date, 'MONTHLY');
      const trend = trendByMonth.get(month) || { income: 0, expenses: 0 };
      for (const l of j.lines) {
        bal.set(l.accountId, round2((bal.get(l.accountId) || 0) + (l.credit - l.debit)));
        const account = accountById.get(l.accountId);
        if (account?.group === 'INCOME') {
          trend.income += l.credit - l.debit;
        } else if (account?.group === 'EXPENSE') {
          trend.expenses += l.debit - l.credit;
        }
      }
      trendByMonth.set(month, trend);
    }

    const incomeAccounts = ds.accounts.filter((account) => account.group === 'INCOME');
    const expenseAccounts = ds.accounts.filter((account) => account.group === 'EXPENSE');
    const cogsAccounts = expenseAccounts.filter((account) =>
      `${account.subGroup} ${account.name}`.toLowerCase().includes('cogs') ||
      `${account.subGroup} ${account.name}`.toLowerCase().includes('cost of goods'),
    );
    const income = round2(incomeAccounts.reduce((sum, account) => sum + (bal.get(account.id) || 0), 0));
    const cogs = round2(cogsAccounts.reduce((sum, account) => sum - (bal.get(account.id) || 0), 0));
    const grossProfit = round2(income - cogs);
    const operatingExpenseRows = expenseAccounts
      .filter((account) => !cogsAccounts.includes(account))
      .map((account) => ({
        section: 'Operating Expense',
        account: `${account.code} - ${account.name}`,
        amount: round2(-(bal.get(account.id) || 0)),
      }));
    const totalOperatingExpenses = round2(
      operatingExpenseRows.reduce((sum, expense) => sum + expense.amount, 0),
    );
    const netProfit = round2(grossProfit - totalOperatingExpenses);

    // Period-over-period comparison (safe 0 denominator handling)
    let prevNetProfit = 0;
    if (filters.from && filters.to) {
      const spanDays = Math.max(1, getIstDaysDiff(filters.from, filters.to) + 1);
      const prevToDate = new Date(Date.parse(`${filters.from}T00:00:00Z`) - 86_400_000);
      const prevFromDate = new Date(prevToDate.getTime() - (spanDays - 1) * 86_400_000);
      const prevFrom = prevFromDate.toISOString().slice(0, 10);
      const prevTo = prevToDate.toISOString().slice(0, 10);
      const prevEntries = ds.journalEntries.filter(
        (j) =>
          isBranchAllowed(j.branchId, filters) &&
          isDateInRange(j.date, prevFrom, prevTo),
      );
      for (const j of prevEntries) {
        for (const l of j.lines) {
          const acc = accountById.get(l.accountId);
          if (acc?.group === 'INCOME') prevNetProfit = round2(prevNetProfit + (l.credit - l.debit));
          else if (acc?.group === 'EXPENSE') prevNetProfit = round2(prevNetProfit - (l.debit - l.credit));
        }
      }
    }
    const netProfitChangePct = safePercent(netProfit - prevNetProfit, Math.abs(prevNetProfit));
    const trendMonths = new Set(trendByMonth.keys());
    const fromMonth = filters.from.slice(0, 7);
    const toMonth = filters.to.slice(0, 7);
    const monthIndex = (month: string) => {
      const match = /^(\d{4})-(\d{2})$/.exec(month);
      if (!match) return null;
      const year = Number(match[1]);
      const monthNumber = Number(match[2]);
      return monthNumber >= 1 && monthNumber <= 12
        ? year * 12 + monthNumber - 1
        : null;
    };
    const firstMonthIndex = monthIndex(fromMonth);
    const lastMonthIndex = monthIndex(toMonth);
    if (
      firstMonthIndex !== null &&
      lastMonthIndex !== null &&
      lastMonthIndex >= firstMonthIndex
    ) {
      for (let index = firstMonthIndex; index <= lastMonthIndex; index++) {
        const year = Math.floor(index / 12);
        const month = String((index % 12) + 1).padStart(2, '0');
        trendMonths.add(`${year}-${month}`);
      }
    }

    const incomeExpenseTrend = Array.from(trendMonths)
      .sort((a, b) => a.localeCompare(b))
      .map((month) => {
        const [year, monthNumber] = month.split('-').map(Number);
        const label = new Date(year, monthNumber - 1, 1).toLocaleDateString(
          'en-IN',
          { month: 'short', year: 'numeric' },
        );
        const trend = trendByMonth.get(month) || { income: 0, expenses: 0 };
        return {
          label,
          value: round2(trend.income),
          secondaryValue: round2(trend.expenses),
        };
      });

    const rows = [
      ...incomeAccounts.map((account) => ({
        section: 'Income',
        account: `${account.code} - ${account.name}`,
        amount: round2(bal.get(account.id) || 0),
      })),
      ...cogsAccounts.map((account) => ({
        section: 'Direct Cost',
        account: `${account.code} - ${account.name}`,
        amount: round2(bal.get(account.id) || 0),
      })),
      { section: 'Summary', account: 'GROSS PROFIT', amount: grossProfit },
      ...operatingExpenseRows.map((e) => ({ ...e, amount: -e.amount })),
      { section: 'Summary', account: 'NET OPERATING PROFIT', amount: netProfit },
    ];

    return {
      title: 'Profit & Loss Statement',
      subtitle: 'Reused from Accounting ledger calculations',
      summaryCards: [
        { label: 'Revenue', value: formatCurrency(income), tone: 'accent' },
        { label: 'COGS', value: formatCurrency(cogs) },
        {
          label: 'Gross Profit',
          value: formatCurrency(grossProfit),
          hint: `Revenue ${formatCurrency(income)} − COGS ${formatCurrency(cogs)}`,
          tone: 'success',
        },
        {
          label: 'Net Profit',
          value: formatCurrency(netProfit),
          hint: `Prev period: ${formatCurrency(prevNetProfit)} (${prevNetProfit === 0 ? '—' : `${netProfitChangePct >= 0 ? '+' : ''}${netProfitChangePct}%`})`,
          tone: netProfit >= 0 ? 'success' : 'danger',
        },
      ],
      chart: {
        title: 'Income vs Expenses Trend (Monthly)',
        type: 'line',
        primaryLabel: 'Income',
        secondaryLabel: 'Expenses',
        data: incomeExpenseTrend,
      },
      columns: [
        { key: 'section', label: 'Section', sortable: true },
        { key: 'account', label: 'Account / Particulars', sortable: true },
        { key: 'amount', label: 'Amount (₹)', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
    };
  },

  getTrialBalance(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const entries = ds.journalEntries.filter(
      (j) =>
        isBranchAllowed(j.branchId, filters) &&
        (!filters.to || toIstDateKey(j.date) <= filters.to),
    );
    const netPaiseMap = new Map<string, number>();
    for (const acc of ds.accounts) {
      const sign = acc.group === 'ASSET' || acc.group === 'EXPENSE' ? 1 : -1;
      netPaiseMap.set(acc.id, toPaise(acc.openingBalance * sign));
    }
    for (const j of entries) {
      for (const l of j.lines) {
        netPaiseMap.set(
          l.accountId,
          (netPaiseMap.get(l.accountId) || 0) + toPaise(l.debit) - toPaise(l.credit),
        );
      }
    }

    const rows = ds.accounts.map((acc) => {
      const netPaise = netPaiseMap.get(acc.id) || 0;
      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        group: acc.group,
        debit: netPaise > 0 ? fromPaise(netPaise) : 0,
        credit: netPaise < 0 ? fromPaise(-netPaise) : 0,
      };
    });

    const totalDr = sumPaise(rows.map((r) => r.debit));
    const totalCr = sumPaise(rows.map((r) => r.credit));
    const diff = round2(Math.abs(totalDr - totalCr));

    return {
      title: 'Trial Balance',
      subtitle: diff < 0.01 ? 'Balanced (Debits = Credits)' : 'Out of Balance',
      summaryCards: [
        { label: 'Accounts', value: String(rows.length) },
        { label: 'Total Debit', value: formatCurrency(totalDr), tone: 'accent' },
        { label: 'Total Credit', value: formatCurrency(totalCr), tone: 'accent' },
        {
          label: 'Difference',
          value: formatCurrency(diff),
          tone: diff < 0.01 ? 'success' : 'danger',
        },
      ],
      columns: [
        { key: 'code', label: 'Code', sortable: true },
        { key: 'name', label: 'Account Title', sortable: true },
        { key: 'group', label: 'Group', sortable: true },
        { key: 'debit', label: 'Debit (₹)', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'credit', label: 'Credit (₹)', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: { code: 'TOTAL', name: '', group: '', debit: totalDr, credit: totalCr },
    };
  },

  getBalanceSheet(filters: ReportFilterState): ReportResult {
    const tb = this.getTrialBalance(filters);
    const ds = getSharedDataset();
    const rowByCode = new Map(tb.rows.map((r: any) => [r.code, r]));

    let assetsPaise = 0;
    let liabilitiesPaise = 0;
    let equityPaise = 0;
    let netProfitPaise = 0;

    const rows: any[] = [];
    for (const acc of ds.accounts) {
      const tbRow: any = rowByCode.get(acc.code);
      const valPaise = tbRow ? toPaise(tbRow.debit) - toPaise(tbRow.credit) : 0;
      if (acc.group === 'ASSET') {
        assetsPaise += valPaise;
        rows.push({ id: acc.id, group: 'Assets', account: `${acc.code} - ${acc.name}`, amount: fromPaise(valPaise) });
      } else if (acc.group === 'LIABILITY') {
        const liabPaise = -valPaise;
        liabilitiesPaise += liabPaise;
        rows.push({ id: acc.id, group: 'Liabilities', account: `${acc.code} - ${acc.name}`, amount: fromPaise(liabPaise) });
      } else if (acc.group === 'EQUITY') {
        const eqPaise = -valPaise;
        equityPaise += eqPaise;
        rows.push({ id: acc.id, group: 'Equity', account: `${acc.code} - ${acc.name}`, amount: fromPaise(eqPaise) });
      } else if (acc.group === 'INCOME') {
        netProfitPaise += -valPaise;
      } else if (acc.group === 'EXPENSE') {
        netProfitPaise -= valPaise;
      }
    }

    equityPaise += netProfitPaise;
    const assets = fromPaise(assetsPaise);
    const liabilities = fromPaise(liabilitiesPaise);
    const equity = fromPaise(equityPaise);
    const netProfit = fromPaise(netProfitPaise);
    rows.push({ id: 'current-year-profit', group: 'Equity', account: 'Current Period Net Profit / (Loss)', amount: netProfit });

    const totalLiabEq = fromPaise(liabilitiesPaise + equityPaise);
    const matched = Math.abs(assets - totalLiabEq) < 0.01;

    return {
      title: 'Balance Sheet',
      subtitle: matched ? `As on ${filters.to} • Totals Match` : `As on ${filters.to}`,
      summaryCards: [
        { label: 'Total Assets', value: formatCurrency(assets), tone: 'accent' },
        { label: 'Total Liabilities', value: formatCurrency(liabilities) },
        { label: 'Total Equity', value: formatCurrency(equity) },
        { label: 'Check (A − L − E)', value: formatCurrency(round2(assets - totalLiabEq)), tone: matched ? 'success' : 'danger' },
      ],
      columns: [
        { key: 'group', label: 'Classification', sortable: true },
        { key: 'account', label: 'Account', sortable: true },
        { key: 'amount', label: 'Balance (₹)', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
    };
  },

  getCashFlow(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const cashIds = new Set(ds.accounts.filter((a) => a.isCash || a.isBank).map((a) => a.id));
    let openingPaise = ds.accounts
      .filter((account) => cashIds.has(account.id))
      .reduce((sum, account) => sum + toPaise(account.openingBalance), 0);

    for (const entry of ds.journalEntries) {
      if (!isBranchAllowed(entry.branchId, filters)) continue;
      if (filters.from && toIstDateKey(entry.date) >= filters.from) continue;
      for (const line of entry.lines) {
        if (cashIds.has(line.accountId)) {
          openingPaise += toPaise(line.debit) - toPaise(line.credit);
        }
      }
    }
    const opening = fromPaise(openingPaise);
    let opInPaise = 0;
    let opOutPaise = 0;
    const entries = filterByBranchAndDate(ds.journalEntries, filters);
    for (const j of entries) {
      for (const l of j.lines) {
        if (!cashIds.has(l.accountId)) continue;
        opInPaise += toPaise(l.debit);
        opOutPaise += toPaise(l.credit);
      }
    }
    const opIn = fromPaise(opInPaise);
    const opOut = fromPaise(opOutPaise);
    const netOperatingPaise = opInPaise - opOutPaise;
    const investing = 0;
    const financing = 0;
    const closing = fromPaise(openingPaise + netOperatingPaise);

    const rows = [
      { activity: 'Opening Balance', particulars: 'Opening Cash & Bank Balances', amount: opening },
      { activity: 'Operating Activities', particulars: 'Cash Receipts from Sales & Customers', amount: opIn },
      { activity: 'Operating Activities', particulars: 'Cash Paid to Suppliers & Expenses', amount: -opOut },
      { activity: 'Investing Activities', particulars: 'Equipment & Fixed Asset Additions', amount: investing },
      { activity: 'Financing Activities', particulars: 'Capital / Loan Movements', amount: financing },
      { activity: 'Closing Balance', particulars: 'Closing Cash & Bank Balances', amount: closing },
    ];

    return {
      title: 'Cash Flow Statement',
      summaryCards: [
        { label: 'Opening Cash & Bank', value: formatCurrency(opening) },
        { label: 'Operating Inflows', value: formatCurrency(opIn), tone: 'success' },
        { label: 'Operating Outflows', value: formatCurrency(opOut), tone: 'danger' },
        { label: 'Closing Balance', value: formatCurrency(closing), tone: 'accent' },
      ],
      columns: [
        { key: 'activity', label: 'Activity', sortable: true },
        { key: 'particulars', label: 'Particulars' },
        { key: 'amount', label: 'Amount (₹)', align: 'right', format: (v) => formatCurrency(v) },
      ],
      rows,
    };
  },

  getAccountLedger(filters: ReportFilterState, accountId: string, titleOverride?: string): ReportResult {
    const ds = getSharedDataset();
    const account = ds.accounts.find((a) => a.id === accountId);
    if (!account) {
      return {
        title: titleOverride || 'General Ledger',
        emptyMessage: 'No matching account is available.',
        summaryCards: [],
        columns: [],
        rows: [],
      };
    }
    const sign = account.group === 'ASSET' || account.group === 'EXPENSE' ? 1 : -1;
    let runningPaise = toPaise(account.openingBalance * sign);

    const sorted = ds.journalEntries
      .filter((j) => isBranchAllowed(j.branchId, filters))
      .sort(
        (a, b) =>
          toIstDateKey(a.date).localeCompare(toIstDateKey(b.date)) ||
          a.voucherNo.localeCompare(b.voucherNo) ||
          a.id.localeCompare(b.id),
      );

    const rows: any[] = [];
    for (const j of sorted) {
      const entryDateKey = toIstDateKey(j.date);
      for (const l of j.lines) {
        if (l.accountId !== account.id) continue;
        const deltaPaise = toPaise(l.debit) - toPaise(l.credit);
        if (filters.from && entryDateKey < filters.from) {
          runningPaise += deltaPaise;
        } else if (isDateInRange(j.date, filters.from, filters.to)) {
          runningPaise += deltaPaise;
          rows.push({
            id: `${j.id}-${l.accountId}`,
            sourceDoc: j.voucherNo,
            date: entryDateKey,
            voucher: j.voucherNo,
            narration: j.narration,
            debit: l.debit,
            credit: l.credit,
            balance: fromPaise(runningPaise),
          });
        }
      }
    }

    const opening =
      rows.length > 0
        ? fromPaise(toPaise(rows[0].balance) - toPaise(rows[0].debit) + toPaise(rows[0].credit))
        : fromPaise(runningPaise);
    const running = fromPaise(runningPaise);
    const totalDr = sumPaise(rows.map((r) => r.debit));
    const totalCr = sumPaise(rows.map((r) => r.credit));

    return {
      title: titleOverride || `General Ledger — ${account.code} ${account.name}`,
      summaryCards: [
        { label: 'Opening Balance', value: formatCurrency(opening) },
        { label: 'Total Debits', value: formatCurrency(totalDr), tone: 'accent' },
        { label: 'Total Credits', value: formatCurrency(totalCr) },
        { label: 'Closing Balance', value: formatCurrency(running), tone: 'success' },
      ],
      columns: [
        { key: 'date', label: 'Date', sortable: true },
        { key: 'voucher', label: 'Voucher #', sortable: true },
        { key: 'narration', label: 'Narration' },
        { key: 'debit', label: 'Debit', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'credit', label: 'Credit', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'balance', label: 'Running Balance', align: 'right', format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: { date: 'TOTAL', voucher: '', narration: '', debit: totalDr, credit: totalCr, balance: running },
    };
  },

  getGeneralLedger(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const accountId =
      filters.accountId || ds.accounts.find((account) => account.group === 'INCOME')?.id || '';
    return this.getAccountLedger(filters, accountId);
  },

  getCashBook(filters: ReportFilterState): ReportResult {
    const account = getSharedDataset().accounts.find((item) => item.isCash);
    return this.getAccountLedger(filters, account?.id || '', 'Cash Book');
  },

  getBankBook(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const accountId = filters.bankAccountId || ds.accounts.find((item) => item.isBank)?.id || '';
    return this.getAccountLedger(filters, accountId, 'Bank Book');
  },

  getAccountsPayable(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const refDate = filters.to || toIstDateKey(new Date());
    const bills = filterByBranchAndDate(ds.purchaseBills, filters).filter(isValidPurchaseBill);
    const map = new Map<
      string,
      { id: string; name: string; notYetDue: number; total: number; current: number; d31_60: number; d61_90: number; d90Plus: number }
    >();

    for (const sup of ds.suppliers) {
      const openingBalance = round2(Number(sup.openingBalance || 0));
      map.set(sup.id, {
        id: sup.id,
        name: sup.name,
        notYetDue: 0,
        total: openingBalance,
        current: openingBalance,
        d31_60: 0,
        d61_90: 0,
        d90Plus: 0,
      });
    }

    for (const b of bills) {
      const s = summarizePurchaseBill(b);
      const cur = map.get(b.supplierId);
      if (!cur) continue;
      if (b.isReturn) {
        const creditAmt = s.net;
        if (creditAmt <= 0) continue;
        cur.total = fromPaise(toPaise(cur.total) - toPaise(creditAmt));
        cur.current = fromPaise(toPaise(cur.current) - toPaise(creditAmt));
        continue;
      }
      if (s.balance <= 0) continue;
      const bucket = getAgingBucket(b.dueDate || b.date, refDate);
      cur.total = fromPaise(toPaise(cur.total) + toPaise(s.balance));
      if (bucket === 'NOT_YET_DUE') cur.notYetDue = fromPaise(toPaise(cur.notYetDue) + toPaise(s.balance));
      if (bucket === '0-30') cur.current = fromPaise(toPaise(cur.current) + toPaise(s.balance));
      if (bucket === '31-60') cur.d31_60 = fromPaise(toPaise(cur.d31_60) + toPaise(s.balance));
      if (bucket === '61-90') cur.d61_90 = fromPaise(toPaise(cur.d61_90) + toPaise(s.balance));
      if (bucket === '91+') cur.d90Plus = fromPaise(toPaise(cur.d90Plus) + toPaise(s.balance));
    }

    const ageingRows = Array.from(map.values()).filter((r) => r.total > 0);
    const total = sumPaise(ageingRows.map((r) => r.total));

    return {
      title: 'Accounts Payable (Supplier Ageing)',
      summaryCards: [
        { label: 'Suppliers with Dues', value: String(ageingRows.length) },
        { label: 'Not Yet Due', value: formatCurrency(sumPaise(ageingRows.map((r) => r.notYetDue))) },
        { label: '0–30 Days', value: formatCurrency(sumPaise(ageingRows.map((r) => r.current))) },
        { label: '31–90+ Days', value: formatCurrency(sumPaise(ageingRows.map((r) => r.d31_60 + r.d61_90 + r.d90Plus))), tone: 'warning' },
        { label: 'Total Payable', value: formatCurrency(total), tone: 'danger' },
      ],
      columns: [
        { key: 'name', label: 'Supplier', sortable: true },
        { key: 'notYetDue', label: 'Not Yet Due', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'current', label: '0–30 Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'd31_60', label: '31–60 Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'd61_90', label: '61–90 Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'd90Plus', label: '91+ Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'total', label: 'Total Payable', align: 'right', format: (v) => formatCurrency(v) },
      ],
      rows: ageingRows,
      ageingRows,
      totalsRow: {
        name: 'TOTAL',
        notYetDue: sumPaise(ageingRows.map((r) => r.notYetDue)),
        current: sumPaise(ageingRows.map((r) => r.current)),
        d31_60: sumPaise(ageingRows.map((r) => r.d31_60)),
        d61_90: sumPaise(ageingRows.map((r) => r.d61_90)),
        d90Plus: sumPaise(ageingRows.map((r) => r.d90Plus)),
        total,
      },
    };
  },

  getAccountsReceivable(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const refDate = filters.to || toIstDateKey(new Date());
    const bills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const map = new Map<
      string,
      { id: string; name: string; notYetDue: number; total: number; current: number; d31_60: number; d61_90: number; d90Plus: number }
    >();

    for (const c of ds.customers) {
      const openingBalance = round2(Number(c.openingBalance || 0));
      map.set(c.id, {
        id: c.id,
        name: c.name,
        notYetDue: 0,
        total: openingBalance,
        current: openingBalance,
        d31_60: 0,
        d61_90: 0,
        d90Plus: 0,
      });
    }

    for (const b of bills) {
      const s = summarizeSaleBill(b);
      const custKey = b.customerId || 'WALK_IN';
      if (!map.has(custKey)) {
        map.set(custKey, {
          id: custKey,
          name: b.customerId ? 'Unknown Customer' : 'Walk-in',
          notYetDue: 0,
          total: 0,
          current: 0,
          d31_60: 0,
          d61_90: 0,
          d90Plus: 0,
        });
      }
      const cur = map.get(custKey)!;
      if (b.isReturn) {
        const creditAmt = s.net;
        if (creditAmt <= 0) continue;
        cur.total = fromPaise(toPaise(cur.total) - toPaise(creditAmt));
        cur.current = fromPaise(toPaise(cur.current) - toPaise(creditAmt));
        continue;
      }
      if (s.balance <= 0) continue;
      const bucket = getAgingBucket(b.dueDate || b.date, refDate);
      cur.total = fromPaise(toPaise(cur.total) + toPaise(s.balance));
      if (bucket === 'NOT_YET_DUE') cur.notYetDue = fromPaise(toPaise(cur.notYetDue) + toPaise(s.balance));
      if (bucket === '0-30') cur.current = fromPaise(toPaise(cur.current) + toPaise(s.balance));
      if (bucket === '31-60') cur.d31_60 = fromPaise(toPaise(cur.d31_60) + toPaise(s.balance));
      if (bucket === '61-90') cur.d61_90 = fromPaise(toPaise(cur.d61_90) + toPaise(s.balance));
      if (bucket === '91+') cur.d90Plus = fromPaise(toPaise(cur.d90Plus) + toPaise(s.balance));
    }

    const ageingRows = Array.from(map.values()).filter((r) => r.total > 0);
    const total = sumPaise(ageingRows.map((r) => r.total));

    return {
      title: 'Accounts Receivable (Customer Ageing)',
      summaryCards: [
        { label: 'Customers with Dues', value: String(ageingRows.length) },
        { label: 'Not Yet Due', value: formatCurrency(sumPaise(ageingRows.map((r) => r.notYetDue))) },
        { label: '0–30 Days', value: formatCurrency(sumPaise(ageingRows.map((r) => r.current))) },
        { label: '31–90+ Days', value: formatCurrency(sumPaise(ageingRows.map((r) => r.d31_60 + r.d61_90 + r.d90Plus))), tone: 'warning' },
        { label: 'Total Receivable', value: formatCurrency(total), tone: 'accent' },
      ],
      columns: [
        { key: 'name', label: 'Customer', sortable: true },
        { key: 'notYetDue', label: 'Not Yet Due', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'current', label: '0–30 Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'd31_60', label: '31–60 Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'd61_90', label: '61–90 Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'd90Plus', label: '91+ Days', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'total', label: 'Total Receivable', align: 'right', format: (v) => formatCurrency(v) },
      ],
      rows: ageingRows,
      ageingRows,
      totalsRow: {
        name: 'TOTAL',
        notYetDue: sumPaise(ageingRows.map((r) => r.notYetDue)),
        current: sumPaise(ageingRows.map((r) => r.current)),
        d31_60: sumPaise(ageingRows.map((r) => r.d31_60)),
        d61_90: sumPaise(ageingRows.map((r) => r.d61_90)),
        d90Plus: sumPaise(ageingRows.map((r) => r.d90Plus)),
        total,
      },
    };
  },

  getExpenseSummary(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const journalExpenseRows = filterByBranchAndDate(ds.journalEntries, filters)
      .flatMap((entry) => {
        const expenseLines = entry.lines.filter((line) => {
          const account =
            line.account || ds.accounts.find((item) => item.id === line.accountId);
          return account?.group === 'EXPENSE' && line.debit > 0;
        });
        if (expenseLines.length === 0) return [];

        const paymentMethod = entry.narration.match(
          /Payment method:\s*(UPI|CHEQUE)/i,
        )?.[1]?.toUpperCase();
        const settlementAccounts = entry.lines
          .filter((line) => line.credit > 0)
          .map(
            (line) =>
              line.account ||
              ds.accounts.find((account) => account.id === line.accountId),
          )
          .filter((account) => account?.group === 'ASSET');
        const mode = paymentMethod
          ? paymentMethod
          : settlementAccounts.some((account) =>
                `${account?.subGroup || ''} ${account?.name || ''}`
                  .toLowerCase()
                  .includes('cash'),
              )
            ? 'CASH'
            : settlementAccounts.some((account) =>
                  `${account?.subGroup || ''} ${account?.name || ''}`
                    .toLowerCase()
                    .includes('bank'),
                )
              ? 'BANK_TRANSFER'
              : 'CREDIT';

        return expenseLines.map((line) => {
          const account =
            line.account ||
            ds.accounts.find((item) => item.id === line.accountId);
          return {
            id: `${entry.id}-${line.accountId}`,
            voucherNo: entry.voucherNo,
            date: entry.date,
            branchId: entry.branchId,
            category: account?.name || line.accountId,
            amount: round2(line.debit),
            mode,
            notes:
              [entry.narration, entry.reference && `Reference: ${entry.reference}`]
                .filter(Boolean)
                .join(' • ') ||
              line.notes ||
              '',
          };
        });
      });
    const rows = [
      ...filterByBranchAndDate(ds.expenses, filters),
      ...journalExpenseRows,
    ];
    const catMap = new Map<string, number>();
    let cash = 0;
    let upi = 0;
    let card = 0;
    let other = 0;

    for (const e of rows) {
      catMap.set(e.category, round2((catMap.get(e.category) || 0) + e.amount));
      if (e.mode === 'CASH') cash += e.amount;
      if (e.mode === 'UPI') upi += e.amount;
      if (e.mode === 'CARD') card += e.amount;
      if (!['CASH', 'UPI', 'CARD'].includes(e.mode)) other += e.amount;
    }

    const total = round2(rows.reduce((s, r) => s + r.amount, 0));
    const voucherCount = new Set(rows.map((row) => row.voucherNo)).size;
    return {
      title: 'Expense Summary',
      subtitle: `Payment Modes — Cash: ${formatCurrency(cash)} • UPI: ${formatCurrency(upi)} • Card: ${formatCurrency(card)} • Other: ${formatCurrency(other)}`,
      summaryCards: [
        { label: 'Expense Vouchers', value: String(voucherCount) },
        { label: 'Total Expenses', value: formatCurrency(total), tone: 'danger' },
        { label: 'Cash Paid', value: formatCurrency(cash) },
        { label: 'Non-cash', value: formatCurrency(upi + card + other) },
      ],
      chart: {
        title: 'Expenses by Category',
        type: 'bar',
        primaryLabel: 'Amount',
        data: Array.from(catMap.entries()).map(([label, value]) => ({ label, value })),
      },
      columns: [
        { key: 'date', label: 'Date', sortable: true },
        { key: 'voucherNo', label: 'Voucher #', sortable: true },
        { key: 'category', label: 'Category', sortable: true },
        { key: 'mode', label: 'Mode', sortable: true },
        { key: 'amount', label: 'Amount', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'notes', label: 'Notes' },
      ],
      rows,
      totalsRow: { date: 'TOTAL', voucherNo: '', category: '', mode: '', amount: total, notes: '' },
      emptyMessage: 'No expenses found for the selected filters.',
      emptyHint: 'Posted expenses from Expense & Income and recorded expense entries appear here.',
    };
  },

  /* ======================================================================== */
  /* D. INVENTORY REPORTS                                                     */
  /* ======================================================================== */

  getStockSummary(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const activeSkus = ds.products.filter((p) => isProductAssignedToBranch(p, filters));
    const roundQty3 = (val: number) => Math.round((Number(val) || 0) * 1000) / 1000;
    const rows = activeSkus.map((p) => {
      const qty = roundQty3(
        filters.branchId === 'ALL'
          ? p.totalStock ?? Object.values(p.branchStock).reduce((s, q) => s + q, 0)
          : p.branchStock[filters.branchId] || 0,
      );
      const status =
        qty <= 0
          ? 'Out of stock'
          : p.reorderLevel > 0 && qty <= p.reorderLevel
            ? 'Low'
            : 'In stock';
      const category = (p.category || '').trim() || 'Uncategorized';
      return {
        id: p.id,
        product: p.name,
        sku: p.sku,
        category,
        unit: p.unit,
        qty,
        reorderLevel: p.reorderLevel,
        status,
      };
    });

    return {
      title: 'Stock Summary',
      summaryCards: [
        { label: 'Total SKUs', value: String(rows.length) },
        { label: 'In Stock SKUs', value: String(rows.filter((r) => r.status === 'In stock').length), tone: 'success' },
        { label: 'Low Stock SKUs', value: String(rows.filter((r) => r.status === 'Low').length), tone: 'warning' },
        { label: 'Out of Stock SKUs', value: String(rows.filter((r) => r.status === 'Out of stock').length), tone: 'danger' },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'sku', label: 'SKU', sortable: true },
        { key: 'category', label: 'Category', sortable: true },
        { key: 'unit', label: 'Unit', sortable: true },
        { key: 'qty', label: 'Current Qty', align: 'right', sortable: true },
        { key: 'reorderLevel', label: 'Reorder Level', align: 'right', sortable: true },
        { key: 'status', label: 'Status', sortable: true },
      ],
      rows,
      totalsRow: {
        product: 'TOTAL',
        sku: '',
        category: '',
        unit: '',
        qty: rows.reduce((s, r) => s + r.qty, 0),
        reorderLevel: '',
        status: '',
      },
    };
  },

  getStockValuation(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const method = filters.valuationMethod || 'AVERAGE';

    const rows = ds.products
      .filter((p) => isProductAssignedToBranch(p, filters))
      .map((p) => {
      const qty =
        filters.branchId === 'ALL'
          ? Object.entries(p.branchStock)
              .filter(([bId]) => isBranchAllowed(bId, filters))
              .reduce((s, [, q]) => s + q, 0)
          : p.branchStock[filters.branchId] || 0;
      const cost = method === 'LATEST' ? p.latestCost : p.avgCost;
      const value = fromPaise(Math.round(qty * toPaise(cost)));
      const category = (p.category || '').trim() || 'Uncategorized';
      return {
        id: p.id,
        product: p.name,
        category,
        unit: p.unit || 'PCS',
        qty,
        cost,
        value,
      };
    });

    rows.sort((a, b) => b.value - a.value || b.qty - a.qty || a.id.localeCompare(b.id));

    const negativeCount = rows.filter((r) => r.qty < 0).length;
    const grandTotal = sumPaise(rows.map((r) => r.value));
    return {
      title: `Stock Valuation (${method === 'LATEST' ? 'Latest Cost' : 'Average Cost'})`,
      subtitle: negativeCount > 0 ? `${negativeCount} SKU(s) have negative stock` : undefined,
      summaryCards: [
        { label: 'Products Valued', value: String(rows.length) },
        { label: 'Total Units', value: String(round2(rows.reduce((s, r) => s + r.qty, 0))) },
        { label: 'Valuation Method', value: method === 'LATEST' ? 'Latest Cost' : 'Average Cost' },
        { label: 'Grand Total Value', value: formatCurrency(grandTotal), tone: 'accent' },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'category', label: 'Category', sortable: true },
        { key: 'unit', label: 'Unit', sortable: true },
        { key: 'qty', label: 'Quantity', align: 'right', sortable: true },
        { key: 'cost', label: 'Unit Cost', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'value', label: 'Stock Value', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: {
        product: 'GRAND TOTAL',
        category: '',
        unit: '',
        qty: round2(rows.reduce((s, r) => s + r.qty, 0)),
        cost: '',
        value: grandTotal,
      },
    };
  },

  getStockMovement(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const byProductAndBranch = ds.stockMovements.filter(
      (m) =>
        isBranchAllowed(m.branchId, filters) &&
        (!filters.productId || filters.productId === 'ALL' || m.productId === filters.productId),
    );

    const openingQty = byProductAndBranch
      .filter((m) => filters.from && toIstDateKey(m.date) < filters.from)
      .reduce((s, m) => s + m.qtyDelta, 0);

    const periodMovements = byProductAndBranch.filter((m) =>
      isDateInRange(m.date, filters.from, filters.to),
    );

    // When viewing ALL branches, internal transfers cancel out and must not inflate In/Out
    const effectiveMovements =
      filters.branchId === 'ALL'
        ? periodMovements.filter((m) => m.type !== 'TRANSFER_IN' && m.type !== 'TRANSFER_OUT')
        : periodMovements;

    const rows = effectiveMovements
      .slice()
      .sort(
        (a, b) =>
          toIstDateKey(b.date).localeCompare(toIstDateKey(a.date)) || b.id.localeCompare(a.id),
      )
      .map((m) => {
        const prod = ds.products.find((p) => p.id === m.productId);
        const br = ds.branches.find((b) => b.id === m.branchId);
        return {
          id: m.id,
          sourceDoc: m.sourceDoc,
          date: toIstDateKey(m.date),
          product: prod?.name || m.productId,
          branch: br?.name || '',
          type: m.type,
          qtyDelta: m.qtyDelta,
        };
      });

    const inQty = effectiveMovements
      .filter((m) => m.qtyDelta > 0)
      .reduce((s, m) => s + m.qtyDelta, 0);
    const outQty = effectiveMovements
      .filter((m) => m.qtyDelta < 0)
      .reduce((s, m) => s + Math.abs(m.qtyDelta), 0);
    const closingQty = round2(openingQty + inQty - outQty);

    return {
      title: 'Stock Movement Ledger',
      summaryCards: [
        { label: 'Opening Qty', value: String(round2(openingQty)) },
        { label: 'Stock In', value: `+${round2(inQty)}`, tone: 'success' },
        { label: 'Stock Out', value: `-${round2(outQty)}`, tone: 'danger' },
        { label: 'Closing Qty', value: String(closingQty), tone: 'accent' },
      ],
      columns: [
        { key: 'date', label: 'Date', sortable: true },
        { key: 'product', label: 'Product', sortable: true },
        { key: 'branch', label: 'Branch', sortable: true },
        { key: 'type', label: 'Movement Type', sortable: true },
        { key: 'qtyDelta', label: 'Qty Change', align: 'right', sortable: true },
        { key: 'sourceDoc', label: 'Source Document', sortable: true },
      ],
      rows,
    };
  },

  getLowStock(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const rows = ds.products
      .filter((p) => isProductAssignedToBranch(p, filters))
      .map((p) => {
        if (p.reorderLevel == null || p.reorderLevel <= 0) return null;
        const qty =
          filters.branchId === 'ALL'
            ? Object.entries(p.branchStock)
                .filter(([bId]) => isBranchAllowed(bId, filters))
                .reduce((s, [, q]) => s + q, 0)
            : p.branchStock[filters.branchId] || 0;
        if (qty > p.reorderLevel) return null;
        const suggestedOrder = Math.max(0, round2(p.reorderLevel * 2 - qty));
        return {
          id: p.id,
          product: p.name,
          sku: p.sku,
          qty,
          reorderLevel: p.reorderLevel,
          suggestedOrder,
          estCost: fromPaise(Math.round(suggestedOrder * toPaise(p.latestCost))),
        };
      })
      .filter(Boolean) as any[];

    return {
      title: 'Low Stock & Reorder Report',
      subtitle: 'Reused from Inventory stock thresholds',
      summaryCards: [
        { label: 'Items Below Reorder', value: String(rows.length), tone: 'warning' },
        { label: 'Out of Stock', value: String(rows.filter((r) => r.qty <= 0).length), tone: 'danger' },
        { label: 'Suggested Reorder Units', value: String(round2(rows.reduce((s, r) => s + r.suggestedOrder, 0))) },
        { label: 'Est. Reorder Cost', value: formatCurrency(sumPaise(rows.map((r) => r.estCost))), tone: 'accent' },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'sku', label: 'SKU', sortable: true },
        { key: 'qty', label: 'Current Qty', align: 'right', sortable: true },
        { key: 'reorderLevel', label: 'Reorder Level', align: 'right', sortable: true },
        { key: 'suggestedOrder', label: 'Suggested PO Qty', align: 'right', sortable: true },
        { key: 'estCost', label: 'Est. Cost', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
    };
  },

  getExpiryStock(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const tracked = ds.products.filter((p) => p.trackExpiry && (p.batches || []).length > 0);
    const todayIst = toIstDateKey(new Date());
    const rows: any[] = [];

    for (const p of tracked) {
      for (const batch of p.batches || []) {
        if (!isBranchAllowed(batch.branchId, filters)) continue;
        if (batch.qty <= 0) continue;
        if (!batch.expiryDate) continue;
        const daysLeft = getIstDaysDiff(todayIst, batch.expiryDate);
        if (Number.isNaN(daysLeft)) continue;
        const bucket =
          daysLeft < 0
            ? 'Expired'
            : daysLeft <= 30
            ? 'Expiring in 30 days'
            : daysLeft <= 60
            ? 'Expiring in 60 days'
            : 'Expiring in 90 days';
        if (daysLeft <= 90) {
          rows.push({
            id: `${p.id}-${batch.batchNumber}-${batch.branchId}`,
            product: p.name,
            batchNumber: batch.batchNumber,
            expiryDate: toIstDateKey(batch.expiryDate),
            daysLeft,
            qty: batch.qty,
            bucket,
          });
        }
      }
    }

    return {
      title: 'Expiry Stock Report',
      emptyMessage: tracked.length === 0 ? 'No batch expiry data is available.' : 'No batches expiring within 90 days',
      emptyHint: tracked.length === 0 ? 'Expiry dates are not currently stored in the inventory data source.' : undefined,
      summaryCards: [
        { label: 'Expired Batches', value: String(rows.filter((r) => r.daysLeft < 0).length), tone: 'danger' },
        { label: 'Expiring ≤ 30d', value: String(rows.filter((r) => r.daysLeft >= 0 && r.daysLeft <= 30).length), tone: 'warning' },
        { label: 'Expiring 31–60d', value: String(rows.filter((r) => r.daysLeft > 30 && r.daysLeft <= 60).length) },
        { label: 'Expiring 61–90d', value: String(rows.filter((r) => r.daysLeft > 60 && r.daysLeft <= 90).length) },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'batchNumber', label: 'Batch #', sortable: true },
        { key: 'expiryDate', label: 'Expiry Date', sortable: true },
        { key: 'daysLeft', label: 'Days Left', align: 'right', sortable: true },
        { key: 'qty', label: 'Qty', align: 'right', sortable: true },
        { key: 'bucket', label: 'Status Bucket', sortable: true },
      ],
      rows: rows.sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id)),
    };
  },

  getLocationStock(filters?: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const scopedBranches = ds.branches.filter((branch) => {
      if (filters?.allowedBranchIds?.length && !filters.allowedBranchIds.includes(branch.id)) {
        return false;
      }
      if (filters?.branchId && filters.branchId !== 'ALL' && branch.id !== filters.branchId) {
        return false;
      }
      return true;
    });
    const locations = scopedBranches.map((branch, index) => ({
      id: branch.id,
      name: branch.name,
      key: `location_${index}`,
    }));
    const branchFilteredProducts =
      filters?.branchId && filters.branchId !== 'ALL'
        ? ds.products.filter((product) => isProductAssignedToBranch(product, filters))
        : ds.products.filter((product) => product.isActive !== false);
    const rows: Array<Record<string, string | number> & { total: number }> = branchFilteredProducts.map((product) => {
      const stockByLocation = Object.fromEntries(
        locations.map((location) => [location.key, product.branchStock[location.id] || 0]),
      );
      const total = locations.reduce((sum, location) => sum + (product.branchStock[location.id] || 0), 0);
      return { id: product.id, product: product.name, sku: product.sku, ...stockByLocation, total };
    });

    return {
      title: 'Branch Stock Matrix',
      summaryCards: [
        ...locations.map((location) => ({
          label: location.name,
          value: String(rows.reduce((sum, row) => sum + (Number(row[location.key]) || 0), 0)),
        })),
        { label: 'Total Across Locations', value: String(rows.reduce((s, r) => s + r.total, 0)), tone: 'accent' },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'sku', label: 'SKU', sortable: true },
        ...locations.map((location) => ({
          key: location.key,
          label: location.name,
          align: 'right' as const,
          sortable: true,
        })),
        { key: 'total', label: 'Total Qty', align: 'right', sortable: true },
      ],
      rows,
      totalsRow: {
        product: 'TOTAL',
        sku: '',
        ...Object.fromEntries(
          locations.map((location) => [
            location.key,
            rows.reduce((sum, row) => sum + (Number(row[location.key]) || 0), 0),
          ]),
        ),
        total: rows.reduce((s, r) => s + r.total, 0),
      },
    };
  },

  getDeadStock(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const daysThreshold = filters.deadStockDays || 60;
    const todayIst = toIstDateKey(new Date());

    const lastSoldMap = new Map<string, string>();
    for (const b of ds.salesBills) {
      if (!isValidSaleBill(b) || b.isReturn) continue;
      if (!isBranchAllowed(b.branchId, filters)) continue;
      const day = toIstDateKey(b.date);
      for (const it of b.items) {
        const cur = lastSoldMap.get(it.productId);
        if (!cur || day > cur) lastSoldMap.set(it.productId, day);
      }
    }

    const rows = ds.products
      .filter((p) => isProductAssignedToBranch(p, filters))
      .map((p) => {
        const qty =
          filters.branchId === 'ALL'
            ? Object.entries(p.branchStock)
                .filter(([bId]) => isBranchAllowed(bId, filters))
                .reduce((s, [, q]) => s + q, 0)
            : p.branchStock[filters.branchId] || 0;
        const lastSold = lastSoldMap.get(p.id);
        if (qty <= 0) return null;
        if (lastSold && getIstDaysDiff(lastSold, todayIst) <= daysThreshold) return null;
        return {
          id: p.id,
          product: p.name,
          sku: p.sku,
          qty,
          stockValue: fromPaise(Math.round(qty * toPaise(p.avgCost))),
          lastSoldDate: lastSold || 'Never sold',
        };
      })
      .filter(Boolean) as any[];

    const totalVal = sumPaise(rows.map((r) => r.stockValue));
    return {
      title: `Dead Stock (No Sales in ${daysThreshold}+ Days)`,
      summaryCards: [
        { label: 'Dead Stock SKUs', value: String(rows.length), tone: 'warning' },
        { label: 'Unsold Units', value: String(round2(rows.reduce((s, r) => s + r.qty, 0))) },
        { label: 'Locked Capital', value: formatCurrency(totalVal), tone: 'danger' },
      ],
      columns: [
        { key: 'product', label: 'Product', sortable: true },
        { key: 'sku', label: 'SKU', sortable: true },
        { key: 'qty', label: 'Qty in Stock', align: 'right', sortable: true },
        { key: 'stockValue', label: 'Stock Value', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'lastSoldDate', label: 'Last Sold Date', sortable: true },
      ],
      rows,
      totalsRow: {
        product: 'TOTAL',
        sku: '',
        qty: round2(rows.reduce((s, r) => s + r.qty, 0)),
        stockValue: totalVal,
        lastSoldDate: '',
      },
    };
  },

  /* ======================================================================== */
  /* E. OTHER REPORTS (GST, CASHIER, SHIFT)                                   */
  /* ======================================================================== */

  getTaxReport(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const sales = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const purchases = filterByBranchAndDate(ds.purchaseBills, filters).filter(isValidPurchaseBill);
    const branchStateById = new Map(ds.branches.map((br) => [br.id, br.stateCode]));
    const customerMap = new Map(ds.customers.map((c) => [c.id, c]));
    const supplierMap = new Map(ds.suppliers.map((s) => [s.id, s]));

    type SlabAcc = {
      id: string;
      rate: string;
      taxableOutPaise: number;
      cgstOutPaise: number;
      sgstOutPaise: number;
      igstOutPaise: number;
      outputTaxPaise: number;
      inputTaxPaise: number;
    };
    const slabMap = new Map<string, SlabAcc>();
    const getSlabKeyAndLabel = (taxRate: number, treatment?: string) => {
      if (treatment === 'NIL' || treatment === 'EXEMPT' || treatment === 'NON_GST') {
        return { key: treatment, label: treatment === 'NON_GST' ? 'Non-GST' : treatment === 'EXEMPT' ? 'Exempt' : 'Nil Rated' };
      }
      return { key: `RATE_${taxRate}`, label: `${taxRate}% GST` };
    };

    let b2bOutPaise = 0;
    let b2cOutPaise = 0;
    const hsnSet = new Set<string>();

    for (const b of sales) {
      const sign = b.isReturn ? -1 : 1;
      const cust = b.customerId ? customerMap.get(b.customerId) : undefined;
      const branchState = branchStateById.get(b.branchId);
      const posState = b.placeOfSupplyCode || cust?.stateCode || branchState;
      const isInterState = Boolean(branchState && posState && branchState !== posState);
      const isB2B = Boolean(cust?.gstin && cust.gstin.trim().length >= 15);

      for (const it of b.items) {
        if (it.hsnCode) hsnSet.add(it.hsnCode);
        const line = computeLineAmounts(it.qty, it.rate, it.discount, it.taxRate, b.pricesIncludeTax);
        const taxPaise = toPaise(line.tax);
        const taxablePaise = toPaise(line.taxable);
        const { key, label } = getSlabKeyAndLabel(it.taxRate, it.taxTreatment);
        const cur = slabMap.get(key) || {
          id: key,
          rate: label,
          taxableOutPaise: 0,
          cgstOutPaise: 0,
          sgstOutPaise: 0,
          igstOutPaise: 0,
          outputTaxPaise: 0,
          inputTaxPaise: 0,
        };
        cur.taxableOutPaise += sign * taxablePaise;
        cur.outputTaxPaise += sign * taxPaise;
        if (isInterState) {
          cur.igstOutPaise += sign * taxPaise;
        } else {
          const half = Math.round(taxPaise / 2);
          cur.cgstOutPaise += sign * half;
          cur.sgstOutPaise += sign * (taxPaise - half);
        }
        if (isB2B) b2bOutPaise += sign * taxPaise;
        else b2cOutPaise += sign * taxPaise;
        slabMap.set(key, cur);
      }
    }

    for (const b of purchases) {
      if (b.itcEligible === false) continue;
      const sign = b.isReturn ? -1 : 1;
      const sup = supplierMap.get(b.supplierId);
      const branchState = branchStateById.get(b.branchId);
      const posState = b.placeOfSupplyCode || sup?.stateCode || branchState;
      void posState;

      for (const it of b.items) {
        if (it.itcEligible === false) continue;
        const line = computeLineAmounts(it.qty, it.cost, 0, it.taxRate, false);
        const taxPaise = toPaise(line.tax);
        const { key, label } = getSlabKeyAndLabel(it.taxRate, undefined);
        const cur = slabMap.get(key) || {
          id: key,
          rate: label,
          taxableOutPaise: 0,
          cgstOutPaise: 0,
          sgstOutPaise: 0,
          igstOutPaise: 0,
          outputTaxPaise: 0,
          inputTaxPaise: 0,
        };
        cur.inputTaxPaise += sign * taxPaise;
        slabMap.set(key, cur);
      }
    }

    const rows = Array.from(slabMap.values()).map((r) => ({
      id: r.id,
      rate: r.rate,
      taxableOut: fromPaise(r.taxableOutPaise),
      cgstOut: fromPaise(r.cgstOutPaise),
      sgstOut: fromPaise(r.sgstOutPaise),
      igstOut: fromPaise(r.igstOutPaise),
      outputTax: fromPaise(r.outputTaxPaise),
      inputTax: fromPaise(r.inputTaxPaise),
      netPayable: fromPaise(r.outputTaxPaise - r.inputTaxPaise),
    }));
    const outTotal = sumPaise(rows.map((r) => r.outputTax));
    const inTotal = sumPaise(rows.map((r) => r.inputTax));
    const netTotal = fromPaise(toPaise(outTotal) - toPaise(inTotal));

    return {
      title: 'Tax Report (GSTR-1 & GSTR-3B)',
      subtitle: `B2B Output Tax: ${formatCurrency(fromPaise(b2bOutPaise))} • B2C Output Tax: ${formatCurrency(fromPaise(b2cOutPaise))} • HSN Codes: ${hsnSet.size}`,
      summaryCards: [
        { label: 'Output GST (Sales)', value: formatCurrency(outTotal), tone: 'accent' },
        { label: 'Eligible Input ITC', value: formatCurrency(inTotal), tone: 'success' },
        { label: 'Net GST Liability', value: formatCurrency(netTotal), tone: netTotal >= 0 ? 'warning' : 'success' },
      ],
      columns: [
        { key: 'rate', label: 'GST Slab', sortable: true },
        { key: 'taxableOut', label: 'Taxable Out', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'cgstOut', label: 'Output CGST', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'sgstOut', label: 'Output SGST', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'igstOut', label: 'Output IGST', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'outputTax', label: 'Output GST', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'inputTax', label: 'Input ITC', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'netPayable', label: 'Net Payable', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
      totalsRow: {
        rate: 'TOTAL',
        taxableOut: sumPaise(rows.map((r) => r.taxableOut)),
        cgstOut: sumPaise(rows.map((r) => r.cgstOut)),
        sgstOut: sumPaise(rows.map((r) => r.sgstOut)),
        igstOut: sumPaise(rows.map((r) => r.igstOut)),
        outputTax: outTotal,
        inputTax: inTotal,
        netPayable: netTotal,
      },
    };
  },

  getCashierSales(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const bills = filterByBranchAndDate(ds.salesBills, filters).filter(isValidSaleBill);
    const map = new Map<string, any>();

    for (const b of bills) {
      const s = summarizeSaleBill(b);
      const cashierName = b.cashierName || 'Unassigned';
      const cur = map.get(cashierName) || { id: cashierName, cashier: cashierName, bills: 0, gross: 0, returns: 0, net: 0 };
      if (b.isReturn) {
        cur.returns = fromPaise(toPaise(cur.returns) + toPaise(s.net));
        cur.net = fromPaise(toPaise(cur.net) - toPaise(s.net));
      } else {
        cur.bills += 1;
        cur.gross = fromPaise(toPaise(cur.gross) + toPaise(s.gross));
        cur.net = fromPaise(toPaise(cur.net) + toPaise(s.net));
      }
      map.set(cashierName, cur);
    }

    const rows = Array.from(map.values()).map((r) => ({
      ...r,
      avgBill: r.bills > 0 ? round2(r.net / r.bills) : 0,
    }));

    return {
      title: 'Cashier-wise Sales',
      subtitle: 'Net of returns, grouped by billed cashier',
      summaryCards: [
        { label: 'Cashiers', value: String(rows.length) },
        { label: 'Total Bills', value: String(rows.reduce((s, r) => s + r.bills, 0)) },
        { label: 'Net Sales', value: formatCurrency(sumPaise(rows.map((r) => r.net))), tone: 'success' },
      ],
      emptyMessage: 'No sales data is available for this period.',
      chart: {
        title: 'Net Sales by Cashier',
        type: 'bar',
        primaryLabel: 'Net Sales',
        data: rows.map((r) => ({ label: r.cashier, value: r.net })),
      },
      columns: [
        { key: 'cashier', label: 'Cashier', sortable: true },
        { key: 'bills', label: 'Bills', align: 'right', sortable: true },
        { key: 'gross', label: 'Gross Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'returns', label: 'Returns', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'net', label: 'Net Sales', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
        { key: 'avgBill', label: 'Avg Bill', align: 'right', sortable: true, format: (v) => formatCurrency(v) },
      ],
      rows,
    };
  },

  getShiftReport(filters: ReportFilterState): ReportResult {
    const ds = getSharedDataset();
    const rows = ds.shifts
      .filter(
        (sh) =>
          isBranchAllowed(sh.branchId, filters) &&
          isDateInRange(sh.openedAt, filters.from, filters.to),
      )
      .map((sh) => {
        const branch = ds.branches.find((b) => b.id === sh.branchId);
        const shiftBills = ds.salesBills.filter(
          (b) => isValidSaleBill(b) && b.shiftId === sh.id,
        );
        let cashSalesPaise = 0;
        let cashRefundsPaise = 0;
        let digitalPaise = 0;
        for (const b of shiftBills) {
          for (const p of b.payments) {
            const pPaise = toPaise(p.amount);
            if (p.mode === 'CASH') {
              if (b.isReturn) cashRefundsPaise += pPaise;
              else cashSalesPaise += pPaise;
            } else {
              digitalPaise += b.isReturn ? -pPaise : pPaise;
            }
          }
        }
        const openMs = new Date(sh.openedAt).getTime();
        const closeMs = sh.closedAt ? new Date(sh.closedAt).getTime() : Date.now();
        let cashExpensesPaise = 0;
        for (const exp of ds.expenses) {
          if (exp.branchId !== sh.branchId) continue;
          if (exp.mode && exp.mode !== 'CASH') continue;
          const expMs = new Date(exp.date).getTime();
          if (expMs >= openMs && expMs <= closeMs) {
            cashExpensesPaise += toPaise(exp.amount);
          }
        }

        const expectedCashPaise =
          toPaise(sh.openingCash) + cashSalesPaise - cashRefundsPaise - cashExpensesPaise;
        const expectedCash = fromPaise(expectedCashPaise);
        const isOpen = Boolean(sh.isOpen || sh.countedCash === null || !sh.closedAt);
        const variance =
          isOpen || sh.countedCash === null
            ? null
            : fromPaise(toPaise(sh.countedCash) - expectedCashPaise);

        return {
          id: sh.id,
          date: toIstDateKey(sh.openedAt),
          branch: branch?.name || '',
          cashier: sh.cashierName,
          status: isOpen ? 'Open' : 'Closed',
          openingCash: sh.openingCash,
          expectedCash,
          countedCash: sh.countedCash,
          digital: fromPaise(digitalPaise),
          variance,
        };
      });

    const closedVariances = rows
      .filter((r) => r.variance !== null)
      .map((r) => r.variance as number);

    return {
      title: 'Shift Report',
      emptyMessage: 'No shift data is available.',
      emptyHint: 'Shift sessions and cash counts are not currently stored in the reporting data sources.',
      summaryCards: [
        { label: 'Shifts', value: String(rows.length) },
        { label: 'Expected Cash', value: formatCurrency(sumPaise(rows.map((r) => r.expectedCash))) },
        { label: 'Digital (UPI/Card)', value: formatCurrency(sumPaise(rows.map((r) => r.digital))), tone: 'accent' },
        { label: 'Total Variance', value: formatCurrency(sumPaise(closedVariances)), tone: 'warning' },
      ],
      columns: [
        { key: 'date', label: 'Date', sortable: true },
        { key: 'branch', label: 'Branch', sortable: true },
        { key: 'cashier', label: 'Cashier', sortable: true },
        { key: 'status', label: 'Status', sortable: true },
        { key: 'openingCash', label: 'Opening Cash', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'expectedCash', label: 'Expected Cash', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'countedCash', label: 'Counted Cash', align: 'right', format: (v) => (v == null ? '—' : formatCurrency(v)) },
        { key: 'digital', label: 'UPI/Card', align: 'right', format: (v) => formatCurrency(v) },
        { key: 'variance', label: 'Variance', align: 'right', format: (v) => (v == null ? 'Open' : formatCurrency(v)) },
      ],
      rows,
    };
  },

  runReport(reportId: string, filters: ReportFilterState): ReportResult {
    switch (reportId) {
      case 'sales-summary': return this.getSalesSummary(filters);
      case 'product-sales': return this.getProductSales(filters);
      case 'customer-sales': return this.getCustomerSales(filters);
      case 'branch-sales': return this.getBranchSales(filters);
      case 'payment-mode': return this.getPaymentModeReport(filters);
      case 'purchase-summary': return this.getPurchaseSummary(filters);
      case 'supplier-purchases': return this.getSupplierPurchases(filters);
      case 'product-purchases': return this.getProductPurchases(filters);
      case 'purchase-returns': return this.getPurchaseReturns(filters);
      case 'outstanding-purchases': return this.getOutstandingPurchases(filters);
      case 'profit-loss': return this.getProfitAndLoss(filters);
      case 'balance-sheet': return this.getBalanceSheet(filters);
      case 'trial-balance': return this.getTrialBalance(filters);
      case 'cash-flow': return this.getCashFlow(filters);
      case 'general-ledger': return this.getGeneralLedger(filters);
      case 'cash-book': return this.getCashBook(filters);
      case 'bank-book': return this.getBankBook(filters);
      case 'accounts-payable': return this.getAccountsPayable(filters);
      case 'accounts-receivable': return this.getAccountsReceivable(filters);
      case 'expense-summary': return this.getExpenseSummary(filters);
      case 'stock-summary': return this.getStockSummary(filters);
      case 'stock-valuation': return this.getStockValuation(filters);
      case 'stock-movement': return this.getStockMovement(filters);
      case 'low-stock': return this.getLowStock(filters);
      case 'expiry-stock': return this.getExpiryStock(filters);
      case 'location-stock': return this.getLocationStock(filters);
      case 'dead-stock': return this.getDeadStock(filters);
      case 'tax-report': return this.getTaxReport(filters);
      case 'cashier-sales': return this.getCashierSales(filters);
      case 'shift-report': return this.getShiftReport(filters);
      default: return this.getSalesSummary(filters);
    }
  },
};
