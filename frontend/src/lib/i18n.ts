'use client';

import { useCallback, useEffect, useState } from 'react';

export type SupportedLocale = 'en' | 'ta';

export const LOCALE_STORAGE_KEY = 'nirvagam_locale';

export const SUPPORTED_LOCALES: Array<{ code: SupportedLocale; label: string; nativeLabel: string }> = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
];

const en = {
  // Header & Period Filter
  welcomeBack: 'Welcome',
  businessLabel: 'Business',
  branchLabel: 'Branch',
  noBranchAssigned: 'No branch assigned',
  financialDashboard: 'Financial Dashboard',
  reportingPeriod: 'Reporting Period',
  fromDate: 'From',
  toDate: 'To',
  applyRange: 'Apply',
  refresh: 'Refresh',
  newTaxInvoice: 'New Tax Invoice',
  configureEntity: 'Configure Entity',
  teamMembers: 'Team Members',
  language: 'Language',
  vsPreviousPeriod: 'vs prev. period',
  asOfDate: 'As of',

  // Period options
  period_today: 'Today',
  period_yesterday: 'Yesterday',
  period_this_week: 'This Week',
  period_last_week: 'Last Week',
  period_this_month: 'This Month',
  period_last_month: 'Last Month',
  period_this_quarter: 'This Quarter',
  period_this_year: 'This Year (FY)',
  period_last_year: 'Last Year (FY)',
  period_custom: 'Custom Range',

  // Granularity & Day/Week/Month Selector
  granularity_daily: 'Daily',
  granularity_weekly: 'Weekly',
  granularity_monthly: 'Monthly',
  viewMode_day: 'Day',
  viewMode_week: 'Week',
  viewMode_month: 'Month',
  viewMode_custom: 'Custom',
  previousPeriodNav: 'Previous period',
  nextPeriodNav: 'Next period',

  // KPI Titles & Tooltips
  kpi_totalSales: 'TOTAL SALES',
  kpi_totalSales_tip: 'Posted sales invoices adjusted for sales returns & credit notes in the selected period.',
  kpi_totalPurchases: 'TOTAL PURCHASES',
  kpi_totalPurchases_tip: 'Posted purchase bills minus posted purchase returns in the selected period.',
  kpi_totalRevenue: 'TOTAL REVENUE',
  kpi_totalRevenue_tip: 'Posted income ledger entries from the Chart of Accounts for the selected period.',
  kpi_totalExpenses: 'TOTAL EXPENSES',
  kpi_totalExpenses_tip: 'Posted expense ledger entries & recorded expenses for the selected period.',
  kpi_grossProfit: 'GROSS PROFIT',
  kpi_grossProfit_tip: 'Net Sales (excluding tax) minus Cost of Goods Sold (COGS).',
  kpi_netProfit: 'NET PROFIT',
  kpi_netProfit_tip: 'Total Revenue minus Total Expenses from posted accounting entries.',
  kpi_customerOutstanding: 'CUSTOMER OUTSTANDING',
  kpi_customerOutstanding_tip: 'Posted customer receivables minus allocated payments + opening balances.',
  kpi_supplierOutstanding: 'SUPPLIER OUTSTANDING',
  kpi_supplierOutstanding_tip: 'Posted supplier payables minus allocated payments + opening balances.',
  kpi_cashBalance: 'CASH BALANCE',
  kpi_cashBalance_tip: 'Actual posted cash ledger balance as of the period end date.',
  kpi_bankBalance: 'BANK BALANCE',
  kpi_bankBalance_tip: 'Actual posted bank ledger balance as of the period end date.',
  kpi_inventoryValue: 'INVENTORY VALUE',
  kpi_inventoryValue_tip: 'Current stock valuation (Quantity × Average Cost) across active stock.',
  secondaryProfitSummary: 'Profitability & Margin Snapshot',
  grossMargin: 'Gross Margin',
  netMargin: 'Net Margin',

  // Charts
  salesTrendTitle: 'Sales Trend',
  purchaseTrendTitle: 'Purchase Trend',
  expenseTrendTitle: 'Expense Trend & Breakdown',
  currentPeriod: 'Current Period',
  previousPeriod: 'Previous Period',
  expenseCategories: 'Expense by Category',
  noChartData: 'No posted transactions in this period.',

  // Top Selling Products
  topSellingProducts: 'Top-Selling Products',
  viewInventory: 'View Inventory',
  rank: '#',
  product: 'Product',
  sku: 'SKU',
  qtySold: 'Qty Sold',
  salesAmount: 'Sales Amount',
  noTopProducts: 'No posted product sales in this reporting period.',

  // Recent Invoices
  recentInvoices: 'Recent Invoices',
  viewInvoices: 'View All Sales',
  invoiceNo: 'Invoice #',
  customer: 'Customer',
  date: 'Date',
  total: 'Total',
  paid: 'Paid',
  outstanding: 'Outstanding',
  status: 'Status',
  draftBadge: 'DRAFT',
  view: 'View',
  noRecentInvoices: 'No sales invoices in this workspace yet.',

  // Recent Transactions
  recentTransactions: 'Recent Transactions',
  reference: 'Reference',
  type: 'Type',
  party: 'Party / Account',
  method: 'Method',
  amount: 'Amount',
  noRecentTransactions: 'No posted financial transactions yet.',

  // Pending Payments
  pendingPayments: 'Pending Payments',
  receivablesTab: 'Receivables',
  payablesTab: 'Payables',
  totalDue: 'Due (Not Overdue)',
  totalOverdue: 'Overdue',
  dueDate: 'Due Date',
  billNo: 'Bill #',
  supplier: 'Supplier',
  overdue: 'Overdue',
  due: 'Due',
  daysOverdue: 'd overdue',
  noPendingReceivables: 'All customer invoices are settled.',
  noPendingPayables: 'All supplier bills are settled.',

  // Low Stock Alerts
  lowStockAlerts: 'Low-Stock Alerts',
  manageStock: 'Manage Stock',
  currentStock: 'Current Stock',
  minStock: 'Min Level',
  outOfStock: 'Out of Stock',
  lowStock: 'Low Stock',
  noLowStock: 'All stocked items are above minimum reorder levels.',

  // States
  loadingDashboard: 'Loading financial dashboard…',
  retry: 'Retry',
  errorLoading: 'Could not load dashboard data.',
} as const;

export type TranslationKey = keyof typeof en;

const ta: Record<TranslationKey, string> = {
  welcomeBack: 'வரவேற்கிறோம்',
  businessLabel: 'வணிகம்',
  branchLabel: 'கிளை',
  noBranchAssigned: 'கிளை ஒதுக்கப்படவில்லை',
  financialDashboard: 'நிதி நிலை பலகை',
  reportingPeriod: 'அறிக்கை காலம்',
  fromDate: 'தொடக்கம்',
  toDate: 'முடிவு',
  applyRange: 'பயன்படுத்து',
  refresh: 'புதுப்பி',
  newTaxInvoice: 'புதிய வரி விலைப்பட்டியல்',
  configureEntity: 'நிறுவன அமைப்பு',
  teamMembers: 'குழு உறுப்பினர்கள்',
  language: 'மொழி',
  vsPreviousPeriod: 'முந்தைய காலத்துடன்',
  asOfDate: 'நிலவரப்படி',

  period_today: 'இன்று',
  period_yesterday: 'நேற்று',
  period_this_week: 'இந்த வாரம்',
  period_last_week: 'கடந்த வாரம்',
  period_this_month: 'இந்த மாதம்',
  period_last_month: 'கடந்த மாதம்',
  period_this_quarter: 'இந்த காலாண்டு',
  period_this_year: 'இந்த நிதியாண்டு',
  period_last_year: 'கடந்த நிதியாண்டு',
  period_custom: 'தனிப்பயன் தேதி',

  granularity_daily: 'தினசரி',
  granularity_weekly: 'வாராந்திர',
  granularity_monthly: 'மாதாந்திர',
  viewMode_day: 'நாள்',
  viewMode_week: 'வாரம்',
  viewMode_month: 'மாதம்',
  viewMode_custom: 'தனிப்பயன்',
  previousPeriodNav: 'முந்தைய காலம்',
  nextPeriodNav: 'அடுத்த காலம்',

  kpi_totalSales: 'மொத்த விற்பனை',
  kpi_totalSales_tip: 'விற்பனை திருப்பங்கள் மற்றும் கடன் குறிப்புகளுடன் சரிசெய்யப்பட்ட பதிவு செய்யப்பட்ட விற்பனை.',
  kpi_totalPurchases: 'மொத்த கொள்முதல்',
  kpi_totalPurchases_tip: 'கொள்முதல் திருப்பங்களைக் கழித்த பிறகு பதிவு செய்யப்பட்ட கொள்முதல் பில்கள்.',
  kpi_totalRevenue: 'மொத்த வருவாய்',
  kpi_totalRevenue_tip: 'கணக்குப் பட்டியலில் இருந்து பதிவு செய்யப்பட்ட வருமானப் பதிவுகள்.',
  kpi_totalExpenses: 'மொத்த செலவுகள்',
  kpi_totalExpenses_tip: 'தேர்ந்தெடுக்கப்பட்ட காலத்திற்கான பதிவு செய்யப்பட்ட செலவுகள்.',
  kpi_grossProfit: 'மொத்த லாபம்',
  kpi_grossProfit_tip: 'நிகர விற்பனை கழித்தல் விற்கப்பட்ட பொருட்களின் அடக்க விலை.',
  kpi_netProfit: 'நிகர லாபம்',
  kpi_netProfit_tip: 'பதிவு செய்யப்பட்ட மொத்த வருவாய் கழித்தல் மொத்த செலவுகள்.',
  kpi_customerOutstanding: 'வாடிக்கையாளர் நிலுவை',
  kpi_customerOutstanding_tip: 'வாடிக்கையாளர்களிடம் இருந்து வரவேண்டிய நிகர நிலுவைத் தொகை.',
  kpi_supplierOutstanding: 'சப்ளையர் நிலுவை',
  kpi_supplierOutstanding_tip: 'சப்ளையர்களுக்கு செலுத்த வேண்டிய நிகர நிலுவைத் தொகை.',
  kpi_cashBalance: 'ரொக்க இருப்பு',
  kpi_cashBalance_tip: 'அறிக்கை இறுதித் தேதியின்படி ரொக்கக் கணக்கு இருப்பு.',
  kpi_bankBalance: 'வங்கி இருப்பு',
  kpi_bankBalance_tip: 'அறிக்கை இறுதித் தேதியின்படி வங்கிக் கணக்கு இருப்பு.',
  kpi_inventoryValue: 'சரக்கு மதிப்பு',
  kpi_inventoryValue_tip: 'தற்போதைய கையிருப்பு சரக்கு மதிப்பீடு (அளவு × சராசரி விலை).',
  secondaryProfitSummary: 'லாபம் மற்றும் வரம்பு சுருக்கம்',
  grossMargin: 'மொத்த லாப வரம்பு',
  netMargin: 'நிகர லாப வரம்பு',

  salesTrendTitle: 'விற்பனை போக்கு',
  purchaseTrendTitle: 'கொள்முதல் போக்கு',
  expenseTrendTitle: 'செலவு போக்கு & பிரிவு',
  currentPeriod: 'நடப்பு காலம்',
  previousPeriod: 'முந்தைய காலம்',
  expenseCategories: 'வகை வாரியான செலவுகள்',
  noChartData: 'இந்த காலகட்டத்தில் பதிவு செய்யப்பட்ட பரிவர்த்தனைகள் இல்லை.',

  topSellingProducts: 'அதிகம் விற்பனையான பொருட்கள்',
  viewInventory: 'சரக்கு பட்டியல்',
  rank: '#',
  product: 'பொருள்',
  sku: 'SKU',
  qtySold: 'விற்ற அளவு',
  salesAmount: 'விற்பனை தொகை',
  noTopProducts: 'இந்த காலகட்டத்தில் பொருள் விற்பனை இல்லை.',

  recentInvoices: 'சமீபத்திய விலைப்பட்டியல்கள்',
  viewInvoices: 'அனைத்து விற்பனை',
  invoiceNo: 'விலைப்பட்டியல் #',
  customer: 'வாடிக்கையாளர்',
  date: 'தேதி',
  total: 'மொத்தம்',
  paid: 'செலுத்தியது',
  outstanding: 'நிலுவை',
  status: 'நிலை',
  draftBadge: 'வரைவு',
  view: 'பார்',
  noRecentInvoices: 'இந்த பணியிடத்தில் விற்பனை விலைப்பட்டியல்கள் இல்லை.',

  recentTransactions: 'சமீபத்திய பரிவர்த்தனைகள்',
  reference: 'குறிப்பு',
  type: 'வகை',
  party: 'தரப்பு / கணக்கு',
  method: 'முறை',
  amount: 'தொகை',
  noRecentTransactions: 'பதிவு செய்யப்பட்ட நிதி பரிவர்த்தனைகள் இல்லை.',

  pendingPayments: 'நிலுவையில் உள்ள பணம்',
  receivablesTab: 'வரவேண்டியவை',
  payablesTab: 'செலுத்தவேண்டியவை',
  totalDue: 'நிலுவை (தாமதமற்ற)',
  totalOverdue: 'தாமதமானது',
  dueDate: 'கெடு தேதி',
  billNo: 'பில் #',
  supplier: 'சப்ளையர்',
  overdue: 'தாமதம்',
  due: 'நிலுவை',
  daysOverdue: 'நாள் தாமதம்',
  noPendingReceivables: 'அனைத்து வாடிக்கையாளர் பில்களும் தீர்க்கப்பட்டன.',
  noPendingPayables: 'அனைத்து சப்ளையர் பில்களும் தீர்க்கப்பட்டன.',

  lowStockAlerts: 'குறைந்த சரக்கு எச்சரிக்கைகள்',
  manageStock: 'சரக்கு மேலாண்மை',
  currentStock: 'தற்போதைய கையிருப்பு',
  minStock: 'குறைந்தபட்ச அளவு',
  outOfStock: 'கையிருப்பு இல்லை',
  lowStock: 'குறைந்த சரக்கு',
  noLowStock: 'அனைத்து பொருட்களும் போதுமான அளவில் உள்ளன.',

  loadingDashboard: 'நிதி நிலை பலகை ஏற்றப்படுகிறது…',
  retry: 'மீண்டும் முயற்சி',
  errorLoading: 'பலகை தரவை ஏற்ற முடியவில்லை.',
};

const dictionaries: Record<SupportedLocale, Record<TranslationKey, string>> = {
  en,
  ta,
};

export function useDashboardI18n() {
  const [locale, setLocaleState] = useState<SupportedLocale>('en');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY) as SupportedLocale | null;
      if (saved && (saved === 'en' || saved === 'ta')) {
        setLocaleState(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const setLocale = useCallback((next: SupportedLocale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key,
    [locale],
  );

  const formatCurrency = useCallback((value: number): string => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(value) || 0);
  }, []);

  const formatDate = useCallback(
    (value: string | Date): string => {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return '—';
      return new Intl.DateTimeFormat(locale === 'ta' ? 'ta-IN' : 'en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(d);
    },
    [locale],
  );

  return {
    locale,
    setLocale,
    t,
    formatCurrency,
    formatDate,
  };
}
