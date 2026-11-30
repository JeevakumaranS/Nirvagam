export type ReportingPeriodKey =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'last_year'
  | 'custom';

export type ChartGranularity = 'daily' | 'weekly' | 'monthly';

export interface KpiMetric {
  value: number;
  previousValue: number | null;
  changePercent: number | null;
}

export interface ChartPoint {
  key: string;
  label: string;
  amount: number;
  previousAmount: number;
}

export interface ExpenseCategoryItem {
  category: string;
  amount: number;
  percentage: number;
}

export interface TopSellingProductItem {
  productId: string;
  variantId: string;
  name: string;
  variantName: string;
  sku: string;
  imageUrl: string | null;
  quantitySold: number;
  totalSalesAmount: number;
  rank: number;
}

export interface DashboardInvoiceItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  grandTotal: number;
  paidAmount: number;
  outstandingAmount: number;
  status: string;
  invoiceType: string;
  isDraft: boolean;
  customerName: string;
}

export interface DashboardTransactionItem {
  id: string;
  reference: string;
  date: string;
  type: string;
  partyName: string;
  description: string;
  paymentMethod: string;
  amount: number;
  status: string;
  moduleHref: string;
}

export interface PendingReceivableItem {
  id: string;
  customerName: string;
  invoiceNumber: string;
  dueDate: string;
  grandTotal: number;
  paidAmount: number;
  outstandingAmount: number;
  isOverdue: boolean;
  daysOverdue: number;
}

export interface PendingPayableItem {
  id: string;
  supplierName: string;
  billNumber: string;
  invoiceNumber: string;
  dueDate: string;
  grandTotal: number;
  paidAmount: number;
  outstandingAmount: number;
  isOverdue: boolean;
  daysOverdue: number;
}

export interface LowStockAlertItem {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  currentStock: number;
  minStockLevel: number;
  status: 'OUT_OF_STOCK' | 'LOW_STOCK';
}

export interface FinancialDashboardResponse {
  totalSales: number;
  salesMtd: number;
  totalPurchases: number;
  totalReceivables: number;
  totalPayables: number;
  stockValuation: number;
  liquidCashAndBank: number;
  invoicesCount: number;
  purchaseCount: number;
  customerCount: number;
  supplierCount: number;
  period: {
    key: ReportingPeriodKey;
    startDate: string;
    endDate: string;
    previousStartDate: string;
    previousEndDate: string;
    granularity: ChartGranularity;
  };
  kpis: {
    totalSales: KpiMetric;
    totalPurchases: KpiMetric;
    totalRevenue: KpiMetric;
    totalExpenses: KpiMetric;
    grossProfit: KpiMetric;
    netProfit: KpiMetric;
    customerOutstanding: KpiMetric;
    supplierOutstanding: KpiMetric;
    cashBalance: KpiMetric;
    bankBalance: KpiMetric;
    inventoryValue: KpiMetric;
  };
  charts: {
    salesTrend: ChartPoint[];
    purchaseTrend: ChartPoint[];
    expenseTrend: ChartPoint[];
    expenseByCategory: ExpenseCategoryItem[];
  };
  topSellingProducts: TopSellingProductItem[];
  recentInvoices: DashboardInvoiceItem[];
  recentTransactions: DashboardTransactionItem[];
  pendingPayments: {
    receivables: {
      totalDue: number;
      totalOverdue: number;
      items: PendingReceivableItem[];
    };
    payables: {
      totalDue: number;
      totalOverdue: number;
      items: PendingPayableItem[];
    };
  };
  lowStockAlerts: {
    totalCount: number;
    items: LowStockAlertItem[];
  };
}
