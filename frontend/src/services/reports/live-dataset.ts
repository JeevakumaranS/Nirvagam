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

export interface ReportPaymentRecord {
  id: string;
  branchId: string;
  type: 'CUSTOMER_RECEIPT' | 'SUPPLIER_DISBURSEMENT' | 'CUSTOMER_REFUND';
  date: string;
  mode: PaymentMode;
  amount: number;
}

export interface ReportDataset {
  branches: BranchRecord[];
  products: ProductRecord[];
  customers: CustomerRecord[];
  suppliers: SupplierRecord[];
  accounts: AccountRecord[];
  salesBills: SaleBillRecord[];
  payments: ReportPaymentRecord[];
  purchaseBills: PurchaseBillRecord[];
  stockMovements: StockMovementRecord[];
  expenses: ExpenseRecord[];
  journalEntries: JournalEntryRecord[];
  shifts: ShiftSummaryRecord[];
}

const EMPTY_DATASET: ReportDataset = {
  branches: [],
  products: [],
  customers: [],
  suppliers: [],
  accounts: [],
  salesBills: [],
  payments: [],
  purchaseBills: [],
  stockMovements: [],
  expenses: [],
  journalEntries: [],
  shifts: [],
};

let reportDataset = EMPTY_DATASET;

export function setReportDataset(dataset: ReportDataset): void {
  reportDataset = dataset;
}

export function getSharedDataset(): ReportDataset {
  return reportDataset;
}
