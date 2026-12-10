export type AccountType = 'ASSET' | 'LIABILITY' | 'INCOME' | 'EXPENSE' | 'EQUITY';
export type NormalBalance = 'DEBIT' | 'CREDIT';

export type VoucherType =
  | 'JOURNAL'
  | 'PAYMENT'
  | 'RECEIPT'
  | 'CONTRA'
  | 'EXPENSE'
  | 'INCOME'
  | 'SALES'
  | 'SALES_RETURN'
  | 'PURCHASE'
  | 'PURCHASE_RETURN'
  | 'OPENING'
  | 'REVERSAL'
  | 'ADJUSTMENT';

export type VoucherStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'POSTED' | 'REVERSED';
export type PaymentMethod = 'CASH' | 'BANK' | 'UPI' | 'CARD' | 'CHEQUE' | 'CREDIT';
export type InventoryAccountingMethod = 'PERPETUAL' | 'PERIODIC';
export type AccountingRole = 'ADMIN' | 'ACCOUNTANT' | 'MANAGER' | 'CASHIER';

export interface AccountGroup {
  id: string;
  name: string;
  type: AccountType;
  isSystem: boolean;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  groupId: string;
  groupName: string;
  type: AccountType;
  parentAccountId?: string;
  normalBalance: NormalBalance;
  openingBalance: number; // positive = in normal balance direction
  balance?: number; // current posted balance supplied by the backend
  isActive: boolean;
  isSystem: boolean;
  isBank?: boolean;
  isCash?: boolean;
}

export interface JournalLine {
  id: string;
  accountId: string;
  debit: number;
  credit: number;
  partyType?: 'CUSTOMER' | 'SUPPLIER';
  partyId?: string;
  partyName?: string;
  departmentId?: string;
  branchId?: string;
  narration?: string;
}

export interface VoucherAuditEntry {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
  details?: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export interface Voucher {
  id: string;
  voucherNumber: string;
  voucherType: VoucherType;
  date: string; // YYYY-MM-DD
  financialYearId: string;
  branchId: string;
  narration: string;
  sourceDocType?: string;
  sourceId?: string;
  sourceDocNumber?: string;
  status: VoucherStatus;
  lines: JournalLine[];
  auditLog: VoucherAuditEntry[];
  attachments?: AttachmentItem[];
  reversesVoucherId?: string;
  reversedByVoucherId?: string;
  correctionOfVoucherId?: string;
  createdBy: string;
  postedBy?: string;
  reversedBy?: string;
  createdAt: string;
  postedAt?: string;
  reversedAt?: string;
}

export interface AccountingPeriod {
  id: string;
  financialYearId: string;
  name: string; // e.g. 'Apr 2026'
  startDate: string;
  endDate: string;
  isLocked: boolean;
}

export interface FinancialYear {
  id: string;
  name: string; // e.g. 'FY 2026-27'
  startDate: string;
  endDate: string;
  isClosed: boolean;
  isActive: boolean;
}

export interface Department {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  accountId: string;
  defaultGstRate: number;
  defaultItcEligible: boolean;
  isActive: boolean;
}

export type ApprovalState = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'POSTED';

export interface ApprovalHistoryItem {
  id: string;
  action: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'POSTED';
  actor: string;
  timestamp: string;
  comment?: string;
}

export interface ExpenseIncomeRecord {
  id: string;
  kind: 'EXPENSE' | 'INCOME';
  voucherNumber: string;
  date: string;
  categoryId: string;
  categoryName: string;
  accountId: string;
  partyName: string;
  vendorGstin?: string;
  amount: number; // base amount
  gstApplicable: boolean;
  gstRate: number;
  isInterState: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  itcEligible: boolean;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  bankAccountId?: string;
  referenceNumber?: string;
  branchId: string;
  departmentId?: string;
  notes?: string;
  attachments: AttachmentItem[];
  status: ApprovalState;
  postedVoucherId?: string;
  paidAmount: number;
  approvalHistory: ApprovalHistoryItem[];
  createdBy: string;
  createdAt: string;
}

export interface RecurringRule {
  id: string;
  kind: 'EXPENSE' | 'JOURNAL';
  title: string;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  startDate: string;
  endDate?: string;
  nextRunDate: string;
  autoPost: boolean;
  isPaused: boolean;
  amount: number;
  categoryId?: string;
  branchId: string;
  generatedCount: number;
  lastRunAt?: string;
}

export interface ApprovalRule {
  id: string;
  name: string;
  thresholdAmount: number;
  categoryIds: string[]; // empty = all
  isActive: boolean;
}

export interface BankStatementLine {
  id: string;
  bankAccountId: string;
  date: string;
  description: string;
  reference: string;
  withdrawal: number;
  deposit: number;
  runningBalance?: number;
  matchedVoucherId?: string;
  isCleared: boolean;
  isLocked: boolean;
}

export interface PartySummary {
  id: string;
  name: string;
  phone: string;
  gstin?: string;
}

export interface OpenBillRecord {
  id: string;
  billNumber: string;
  date: string;
  dueDate: string;
  partyId: string;
  partyType: 'CUSTOMER' | 'SUPPLIER';
  branchId: string;
  total: number;
  paid: number;
}

export interface AccountingSettings {
  inventoryMethod: InventoryAccountingMethod;
  gstEnabled: boolean;
  defaultIntraState: boolean;
  openingBalancesFinalised: boolean;
  openingBalancesDate: string;
  approvalRequired?: boolean;
  allowBackdatedPosting?: boolean;
  currencyCode?: string;
  timezone?: string;
  defaultCashAccountId?: string | null;
  defaultBankAccountId?: string | null;
  accountMappings?: Record<string, string | null>;
  cashFlowClassifications?: Record<string, string>;
}
