export type ReportGroupId = 'sales' | 'purchase' | 'financial' | 'inventory' | 'other';

export type DateRangePreset =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'LAST_WEEK'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_FY'
  | 'LAST_FY'
  | 'CUSTOM';

export type PeriodGranularity = 'DAILY' | 'MONTHLY' | 'YEARLY';

export interface ReportFilterState {
  preset: DateRangePreset;
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
  branchId: string; // 'ALL' | branch id
  period?: PeriodGranularity;
  topBottom?: 'ALL' | 'TOP_5' | 'TOP_10' | 'BOTTOM_5';
  accountId?: string;
  bankAccountId?: string;
  productId?: string;
  valuationMethod?: 'AVERAGE' | 'LATEST';
  deadStockDays?: 30 | 60 | 90 | 180;
}

export interface BranchRecord {
  id: string;
  name: string;
  code: string;
  warehouseName: string;
}

export interface ProductRecord {
  id: string;
  name: string;
  sku: string;
  isActive?: boolean;
  totalStock?: number;
  category: string;
  unit: string;
  salePrice: number;
  avgCost: number;
  latestCost: number;
  taxRate: number;
  reorderLevel: number;
  trackExpiry: boolean;
  branchStock: Record<string, number>;
  batches?: Array<{
    batchNumber: string;
    expiryDate: string; // YYYY-MM-DD
    qty: number;
    branchId: string;
  }>;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  isWalkIn?: boolean;
  openingBalance?: number;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone: string;
  gstin: string;
  openingBalance?: number;
}

export type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE' | 'CREDIT';

export interface SaleBillRecord {
  id: string;
  billNumber: string;
  date: string; // ISO
  branchId: string;
  cashierName: string;
  shiftId: string;
  customerId: string;
  grandTotal?: number;
  taxableAmount?: number;
  discountAmount?: number;
  taxAmount?: number;
  paidAmount?: number;
  additionalCharges?: number;
  items: Array<{
    productId: string;
    qty: number;
    rate: number;
    discount: number;
    taxRate: number;
  }>;
  payments: Array<{ mode: PaymentMode; amount: number }>;
  isReturn?: boolean;
  originalBillNumber?: string;
  refundReason?: string;
}

export interface PurchaseBillRecord {
  id: string;
  billNumber: string;
  date: string; // ISO
  dueDate: string; // YYYY-MM-DD
  branchId: string;
  supplierId: string;
  grandTotal?: number;
  taxableAmount?: number;
  taxAmount?: number;
  balanceAmount?: number;
  items: Array<{
    productId: string;
    qty: number;
    cost: number;
    taxRate: number;
  }>;
  paidAmount: number;
  isReturn?: boolean;
  originalBillNumber?: string;
  returnReason?: string;
}

export interface StockMovementRecord {
  id: string;
  date: string; // ISO
  branchId: string;
  productId: string;
  type: 'PURCHASE' | 'SALE' | 'RETURN_IN' | 'RETURN_OUT' | 'ADJUSTMENT' | 'TRANSFER_IN' | 'TRANSFER_OUT';
  qtyDelta: number;
  sourceDoc: string;
  sourceType: 'SALE' | 'PURCHASE' | 'RETURN' | 'ADJUSTMENT' | 'TRANSFER';
}

export interface AccountRecord {
  id: string;
  code: string;
  name: string;
  group: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';
  subGroup: string;
  isBank?: boolean;
  isCash?: boolean;
  openingBalance: number;
}

export interface JournalEntryRecord {
  id: string;
  voucherNo: string;
  date: string; // YYYY-MM-DD
  branchId: string;
  narration: string;
  reference?: string | null;
  sourceType?: string | null;
  lines: Array<{
    accountId: string;
    debit: number;
    credit: number;
    notes?: string | null;
    account?: {
      code: string;
      name: string;
      group: AccountRecord['group'];
      subGroup?: string | null;
    };
  }>;
}

export interface ExpenseRecord {
  id: string;
  voucherNo: string;
  date: string; // YYYY-MM-DD
  branchId: string;
  category: string;
  amount: number;
  mode: PaymentMode;
  notes: string;
}

export interface ShiftSummaryRecord {
  id: string;
  branchId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string;
  openingCash: number;
  countedCash: number;
}

export interface ReportDefinition {
  id: string;
  title: string;
  group: ReportGroupId;
  description: string;
  iconName: string;
  decision: 'Kept' | 'Merged' | 'Reused';
  decisionNote: string;
  sourceLink?: string;
}

export interface SummaryCardItem {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'accent';
}

export interface ChartDataPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export interface ReportColumn<T = any> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  format?: (value: any, row: T) => React.ReactNode;
  exportValue?: (row: T) => string | number;
}

export interface SourceDocumentDetail {
  title: string;
  docNumber: string;
  date: string;
  subtitle?: string;
  rows: Array<{ label: string; value: string }>;
  items?: Array<{ name: string; qty: number | string; rate: string; total: string }>;
}

export interface ReportResult<T = Record<string, any>> {
  title: string;
  subtitle?: string;
  summaryCards: SummaryCardItem[];
  chart?: {
    title: string;
    type: 'bar' | 'line' | 'pie';
    primaryLabel?: string;
    secondaryLabel?: string;
    data: ChartDataPoint[];
  };
  columns: ReportColumn<T>[];
  rows: T[];
  totalsRow?: Record<string, any>;
  emptyMessage?: string;
  emptyHint?: string;
  ageingRows?: Array<{
    id: string;
    name: string;
    total: number;
    current: number;
    d31_60: number;
    d61_90: number;
    d90Plus: number;
  }>;
}
