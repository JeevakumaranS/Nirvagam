'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InvoiceType, PaymentMode, RecurrenceFrequency } from '@nirvagam/shared';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyState,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { KpiCard } from '@/components/dashboard/kpi-card';
import { formatINR, exportToCsv } from '@/components/accounting/format';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ui/toast';

type Section = 'OVERVIEW' | 'TRANSACTIONS' | 'CATEGORIES' | 'RECURRING' | 'REPORTS';
type TrendGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';
type IncomeCategory = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  group: string;
  isActive: boolean;
  isSystem: boolean;
  transactionCount: number;
  invoiceCount?: number;
};
type IncomeItem = {
  variantId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  discountAmount: number;
  unitName?: string;
};
type Invoice = {
  id: string;
  invoiceNumber: string;
  invoiceType: string;
  invoiceDate: string;
  dueDate?: string;
  status: string;
  totalAmount?: number | string;
  total?: number | string;
  grandTotal?: number | string;
  totalTax?: number | string;
  amountPaid?: number | string;
  paidAmount?: number | string;
  balanceDue?: number | string;
  customerId?: string;
  customer?: { id?: string; name?: string };
  incomeAccountId?: string;
  incomeAccount?: { id: string; name: string; code?: string };
  allocations?: Array<{ payment?: { mode?: string } }>;
  items?: IncomeItem[];
  recurrenceFrequency?: string;
  [key: string]: any;
};
type Product = { id: string; name: string; variants?: Array<{ id: string; name?: string; sku?: string; retailPrice?: number; salesPrice?: number; taxRate?: { rate?: number }; product?: { name?: string }; }>; unit?: { symbol?: string } };
type Customer = { id: string; name: string; phone?: string; shippingStateCode?: string; billingStateCode?: string };
type InvoicePayment = { id?: string; amount: number | string; mode?: string; paymentDate?: string; createdAt?: string; reference?: string };
type TaxRate = { id?: string; name?: string; rate: number | string };

const PAGE_SIZE = 10;
const INCOME_ENTRY_CATEGORY_NAMES = ['Sales Revenue', 'Service Income', 'Other Income'] as const;
const invoiceTypes = [
  { value: InvoiceType.TAX_INVOICE, label: 'Tax invoice' },
  { value: InvoiceType.NON_GST, label: 'Non-GST invoice' },
  { value: InvoiceType.BILL_OF_SUPPLY, label: 'Bill of supply' },
  { value: InvoiceType.RECURRING_INVOICE, label: 'Recurring template' },
];
const frequencies = [
  { value: RecurrenceFrequency.WEEKLY, label: 'Weekly' },
  { value: RecurrenceFrequency.MONTHLY, label: 'Monthly' },
  { value: RecurrenceFrequency.QUARTERLY, label: 'Quarterly' },
  { value: RecurrenceFrequency.YEARLY, label: 'Yearly' },
];
const paymentModes = [
  { value: PaymentMode.CASH, label: 'Cash' },
  { value: PaymentMode.BANK_TRANSFER, label: 'Bank transfer' },
  { value: PaymentMode.UPI, label: 'UPI' },
  { value: PaymentMode.CARD, label: 'Card' },
  { value: PaymentMode.CHEQUE, label: 'Cheque' },
];
const today = () => new Date().toISOString().slice(0, 10);
const startOfTrendPeriod = () => {
  const date = new Date();
  return new Date(date.getFullYear(), date.getMonth() - 5, 1).toISOString().slice(0, 10);
};
const numberOf = (value: any) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const invoiceAmount = (invoice: Invoice) =>
  numberOf(invoice.totalAmount ?? invoice.grandTotal ?? invoice.total);
const invoicePaid = (invoice: Invoice) => numberOf(invoice.amountPaid ?? invoice.paidAmount);
const dateLabel = (value?: string) =>
  value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const unwrapList = (value: any) => {
  const payload = value?.data ?? value;
  return Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
};
async function fetchAllPages(endpoint: string, params: Record<string, any> = {}) {
  const limit = 100;
  const first = await apiFetch<any>(endpoint, { params: { ...params, page: 1, limit } });
  const result = unwrapList(first);
  const totalPages = Math.max(1, Number(first?.meta?.totalPages ?? first?.data?.meta?.totalPages) || 1);
  for (let page = 2; page <= totalPages; page += 4) {
    const batch = await Promise.all(Array.from(
      { length: Math.min(4, totalPages - page + 1) },
      (_, index) => apiFetch<any>(endpoint, { params: { ...params, page: page + index, limit } }),
    ));
    batch.forEach((response) => result.push(...unwrapList(response)));
  }
  return result;
}
const statusClass = (status: string) => {
  if (status === 'PAID' || status === 'ACTIVE') return 'success';
  if (status === 'PARTIALLY_PAID') return 'warning';
  if (status === 'CANCELLED' || status === 'VOID') return 'danger';
  if (status === 'DRAFT' || status === 'POSTED') return 'neutral';
  return 'neutral';
};

function isRevenueInvoice(invoice: Invoice) {
  return ![
    InvoiceType.RECURRING_INVOICE,
    InvoiceType.QUOTATION,
    InvoiceType.ESTIMATE,
    InvoiceType.PROFORMA,
    InvoiceType.SALES_ORDER,
    InvoiceType.DELIVERY_CHALLAN,
    InvoiceType.CREDIT_NOTE,
    InvoiceType.SALES_RETURN,
  ].includes(invoice.invoiceType as any) && !['DRAFT', 'CANCELLED', 'VOID'].includes(invoice.status);
}

function monthKey(date: string) {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? '' : `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

function trendBucket(value: string, granularity: TrendGranularity) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return { key: '', label: '' };
  if (granularity === 'daily') {
    return {
      key: value.slice(0, 10),
      label: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    };
  }
  if (granularity === 'weekly') {
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const key = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    return { key, label: `Week of ${monday.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}` };
  }
  if (granularity === 'yearly') {
    return { key: String(date.getFullYear()), label: String(date.getFullYear()) };
  }
  return {
    key: monthKey(value),
    label: date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
  };
}

function TextField({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <Input {...props} />
    </label>
  );
}

export function IncomeManagementModule() {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const defaultsRequested = useRef(false);
  const [section, setSection] = useState<Section>('OVERVIEW');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [categories, setCategories] = useState<IncomeCategory[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [taxContext, setTaxContext] = useState<{ stateCode?: string; registered?: boolean }>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [paymentModeFilter, setPaymentModeFilter] = useState('ALL');
  const [trendGranularity, setTrendGranularity] = useState<TrendGranularity>('monthly');
  const [dateFrom, setDateFrom] = useState(startOfTrendPeriod());
  const [dateTo, setDateTo] = useState(today());
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [page, setPage] = useState(1);
  const [invoiceModal, setInvoiceModal] = useState<Invoice | null>(null);
  const [invoicePayments, setInvoicePayments] = useState<InvoicePayment[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<string>(PaymentMode.CASH);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');
  const [reportRange, setReportRange] = useState('90');
  const [form, setForm] = useState({
    customerId: '',
    invoiceType: InvoiceType.TAX_INVOICE as string,
    invoiceDate: today(),
    categoryName: '',
    variantId: '',
    quantity: '1',
    unitPrice: '',
    discountAmount: '0',
    taxRate: '0',
    itemDescription: '',
    initialPayment: '0',
    paymentMode: PaymentMode.CASH as string,
    recurrenceFrequency: RecurrenceFrequency.MONTHLY as string,
  });

  const isAdmin = Boolean(user?.roles.includes('SUPER_ADMIN') || user?.roles.includes('PLATFORM_SUPER_ADMIN') || user?.platformAdmin);
  const canCreateInvoice = Boolean(isAdmin || user?.permissions.includes('sales_invoice:create'));
  const canCancelInvoice = Boolean(isAdmin || user?.permissions.includes('sales_invoice:cancel'));
  const canEnsureDefaultCategories = Boolean(isAdmin || user?.permissions.includes('accounting:account_create'));
  const canCreateCategory = Boolean(isAdmin || user?.roles.includes('BUSINESS_OWNER') || user?.permissions.includes('accounting:account_create'));
  const canEditCategories = Boolean(isAdmin || user?.permissions.includes('accounting:entry_edit'));
  const canViewCategories = Boolean(isAdmin || user?.permissions.includes('accounting:view'));
  const canView = Boolean(isAdmin || user?.permissions.includes('sales_invoice:view') || canViewCategories || user?.permissions.includes('report:view') || user?.permissions.includes('report:access_reports'));

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (canEnsureDefaultCategories && !defaultsRequested.current) {
        defaultsRequested.current = true;
        try {
          await apiFetch('/accounting/income-categories/ensure-defaults', { method: 'POST' });
        } catch (error: any) {
          toast({ type: 'warning', title: 'Default categories not created', message: error?.message || 'You can still use existing income accounts.' });
        }
      }
      const results = await Promise.allSettled([
        fetchAllPages('/sales/invoices'),
        fetchAllPages('/accounting/income-categories'),
        fetchAllPages('/customers'),
        fetchAllPages('/products'),
        apiFetch<any>('/accounting/chart-of-accounts'),
        apiFetch<any>('/products/meta/tax-rates'),
        apiFetch<any>('/sales/tax-context'),
      ]);
      const invoiceResult = results[0];
      if (invoiceResult.status !== 'fulfilled') throw invoiceResult.reason;
      setInvoices(invoiceResult.value);
      if (results[1].status === 'fulfilled') setCategories(unwrapList(results[1].value));
      else if (results[4].status === 'fulfilled') {
        setCategories(unwrapList(results[4].value).filter((account: IncomeCategory) => account.group === 'INCOME' && account.isActive !== false));
      }
      if (results[2].status === 'fulfilled') setCustomers(results[2].value);
      if (results[3].status === 'fulfilled') setProducts(results[3].value);
      if (results[5].status === 'fulfilled') setTaxRates(unwrapList(results[5].value));
      if (results[6].status === 'fulfilled') {
        const context = results[6].value?.data ?? results[6].value;
        setTaxContext(context || {});
      }
    } catch (error: any) {
      const message = error?.message || 'Unable to load income data.';
      setLoadError(message);
      toast({ type: 'error', title: 'Income data unavailable', message });
    } finally {
      setLoading(false);
    }
  }, [canEnsureDefaultCategories, toast]);

  useEffect(() => {
    if (!authLoading) void loadData();
  }, [authLoading, loadData]);

  useEffect(() => {
    if (!invoiceModal) return;
    let active = true;
    setPaymentLoading(true);
    Promise.all([
      apiFetch<any>(`/sales/invoices/${invoiceModal.id}`),
      apiFetch<any>(`/accounting/income-invoices/${invoiceModal.id}/payments`),
    ]).then(([detail, payments]) => {
      if (!active) return;
      const current = detail?.data ?? detail;
      if (current?.id) setInvoiceModal(current);
      setInvoicePayments(unwrapList(payments));
    }).catch((error: any) => {
      if (active) toast({ type: 'error', title: 'Unable to load invoice details', message: error?.message || 'Please try again.' });
    }).finally(() => { if (active) setPaymentLoading(false); });
    return () => { active = false; };
  }, [invoiceModal?.id, toast]);

  const revenueInvoices = useMemo(() => invoices.filter(isRevenueInvoice), [invoices]);
  const filteredRevenue = useMemo(() => revenueInvoices.filter((invoice) => {
    const date = (invoice.invoiceDate || '').slice(0, 10);
    return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [revenueInvoices, dateFrom, dateTo]);
  const periodRevenue = filteredRevenue.reduce((sum, invoice) => sum + invoiceAmount(invoice), 0);
  const periodSales = filteredRevenue
    .filter((invoice) => /sales/i.test(
      invoice.incomeAccount?.name ||
      categories.find((category) => category.id === invoice.incomeAccountId)?.name ||
      '',
    ))
    .reduce((sum, invoice) => sum + invoiceAmount(invoice), 0);
  const periodOtherIncome = periodRevenue - periodSales;
  const periodPaid = filteredRevenue.reduce((sum, invoice) => sum + invoicePaid(invoice), 0);
  const periodOutstanding = filteredRevenue.reduce((sum, invoice) => sum + Math.max(0, invoiceAmount(invoice) - invoicePaid(invoice)), 0);

  const rows = useMemo(() => invoices
    .filter((invoice) => invoice.invoiceType !== InvoiceType.RECURRING_INVOICE)
    .filter((invoice) => {
      const date = (invoice.invoiceDate || '').slice(0, 10);
      const matchesDate = (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
      const matchesStatus = statusFilter === 'ALL' || invoice.status === statusFilter;
      const matchesCategory = categoryFilter === 'ALL' ||
        (invoice.incomeAccountId || invoice.incomeAccount?.id) === categoryFilter;
      const matchesPaymentMode = paymentModeFilter === 'ALL' ||
        invoice.allocations?.some((allocation) => allocation.payment?.mode === paymentModeFilter);
      const searchTerm = search.trim().toLowerCase();
      const matchesSearch = !searchTerm || [
        invoice.invoiceNumber,
        invoice.customer?.name,
        invoice.incomeAccount?.name,
        invoice.status,
        ...(invoice.items || []).map((item) => item.description),
      ].some((value) => String(value || '').toLowerCase().includes(searchTerm));
      return matchesDate && matchesStatus && matchesCategory && matchesPaymentMode && matchesSearch;
    })
    .sort((a, b) => sortBy === 'date'
      ? new Date(b.invoiceDate).getTime() - new Date(a.invoiceDate).getTime()
      : invoiceAmount(b) - invoiceAmount(a)), [invoices, dateFrom, dateTo, statusFilter, categoryFilter, paymentModeFilter, search, sortBy]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  useEffect(() => setPage(1), [dateFrom, dateTo, statusFilter, categoryFilter, paymentModeFilter, search, sortBy]);

  const trend = useMemo(() => {
    if (!dateFrom || !dateTo || dateFrom > dateTo) return [];
    const first = new Date(`${dateFrom}T00:00:00`);
    const last = new Date(`${dateTo}T00:00:00`);
    const cursor = new Date(first.getFullYear(), first.getMonth(), first.getDate());
    if (trendGranularity === 'weekly') {
      cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
    } else if (trendGranularity === 'monthly') {
      cursor.setDate(1);
    } else if (trendGranularity === 'yearly') {
      cursor.setMonth(0, 1);
    }

    const buckets: Array<{ label: string; key: string }> = [];
    const maxBuckets = trendGranularity === 'daily' ? 366 : trendGranularity === 'weekly' ? 104 : trendGranularity === 'monthly' ? 120 : 80;
    while (cursor <= last && buckets.length < maxBuckets) {
      const cursorDate = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      buckets.push(trendBucket(cursorDate, trendGranularity));
      if (trendGranularity === 'daily') cursor.setDate(cursor.getDate() + 1);
      else if (trendGranularity === 'weekly') cursor.setDate(cursor.getDate() + 7);
      else if (trendGranularity === 'monthly') cursor.setMonth(cursor.getMonth() + 1);
      else cursor.setFullYear(cursor.getFullYear() + 1);
    }
    return buckets.map(({ label, key }) => {
      const amount = filteredRevenue.filter((invoice) => trendBucket(invoice.invoiceDate, trendGranularity).key === key)
        .reduce((sum, invoice) => sum + invoiceAmount(invoice), 0);
      return { label, amount };
    });
  }, [dateFrom, dateTo, filteredRevenue, trendGranularity]);
  const maxTrend = Math.max(...trend.map((item) => item.amount), 1);
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { name: string; amount: number; count: number }>();
    filteredRevenue.forEach((invoice) => {
      const categoryName = invoice.incomeAccount?.name ||
        categories.find((category) => category.id === invoice.incomeAccountId)?.name || 'Uncategorised';
      const current = totals.get(categoryName) || { name: categoryName, amount: 0, count: 0 };
      current.amount += invoiceAmount(invoice);
      current.count += 1;
      totals.set(categoryName, current);
    });
    return [...totals.values()].sort((a, b) => b.amount - a.amount);
  }, [filteredRevenue, categories]);
  const statusSummary = useMemo(() => {
    const summary = new Map<string, number>();
    invoices.forEach((invoice) => summary.set(invoice.status, (summary.get(invoice.status) || 0) + 1));
    return [...summary.entries()].sort((a, b) => b[1] - a[1]);
  }, [invoices]);
  const recentInvoices = [...filteredRevenue].sort((a, b) =>
    new Date(b.invoiceDate).getTime() - new Date(a.invoiceDate).getTime()).slice(0, 5);
  const recurringInvoices = invoices.filter((invoice) => invoice.invoiceType === InvoiceType.RECURRING_INVOICE);

  const openNewIncome = () => {
    const defaultProduct = products[0];
    const variant = defaultProduct?.variants?.[0];
    setForm({
      customerId: customers[0]?.id || '',
      invoiceType: InvoiceType.TAX_INVOICE,
      invoiceDate: today(),
      categoryName: INCOME_ENTRY_CATEGORY_NAMES.find((name) =>
        categories.some((category) => category.name === name && category.isActive),
      ) || '',
      variantId: variant?.id || '',
      quantity: '1',
      unitPrice: String(numberOf(variant?.retailPrice ?? variant?.salesPrice)),
      discountAmount: '0',
      taxRate: String(numberOf(variant?.taxRate?.rate)),
      itemDescription: '',
      initialPayment: '0',
      paymentMode: PaymentMode.CASH,
      recurrenceFrequency: RecurrenceFrequency.MONTHLY,
    });
    setAddOpen(true);
  };
  const selectedProductVariant = useMemo(() => products.flatMap((product) =>
    (product.variants || []).map((variant) => ({ ...variant, productName: product.name, unitName: product.unit?.symbol || '' })))
    .find((variant) => variant.id === form.variantId), [products, form.variantId]);
  const formTotal = Math.max(0,
    numberOf(form.quantity) * numberOf(form.unitPrice) - numberOf(form.discountAmount)) *
    (1 + numberOf(form.taxRate) / 100);

  const submitIncome = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canCreateInvoice) return;
    if (!form.customerId || !form.categoryName.trim() || !form.variantId) {
      toast({ type: 'warning', title: 'Complete required fields', message: 'Select a customer, enter an income category, and select a product or service.' });
      return;
    }
    if (numberOf(form.quantity) <= 0 || numberOf(form.unitPrice) < 0 || numberOf(form.discountAmount) < 0 || numberOf(form.discountAmount) > numberOf(form.quantity) * numberOf(form.unitPrice)) {
      toast({ type: 'warning', title: 'Check the item values', message: 'Quantity must be positive and the discount cannot exceed the line amount.' });
      return;
    }
    if (numberOf(form.initialPayment) < 0 || numberOf(form.initialPayment) > formTotal) {
      toast({ type: 'warning', title: 'Check initial payment', message: 'Payment must be between zero and the invoice total.' });
      return;
    }
    const categoryName = categories.find((item) =>
      item.name.toLowerCase() === form.categoryName.trim().toLowerCase() && item.isActive,
    )?.name;
    if (!categoryName) {
      toast({ type: 'warning', title: 'Choose an active category', message: 'Select an active income category or add one from this form.' });
      return;
    }
    const category = categories.find((item) =>
      item.name.toLowerCase() === categoryName.toLowerCase() && item.isActive,
    );
    if (!category) {
      toast({ type: 'error', title: 'Category unavailable', message: `${categoryName} is not an active income account. Refresh the page or ask an administrator to enable it.` });
      return;
    }
    try {
      setSaving(true);
      await apiFetch('/sales/invoices', {
        method: 'POST',
        body: JSON.stringify({
          customerId: form.customerId,
          invoiceType: form.invoiceType,
          invoiceDate: form.invoiceDate,
          incomeAccountId: category.id,
          placeOfSupplyCode: customers.find((customer) => customer.id === form.customerId)?.shippingStateCode ||
            customers.find((customer) => customer.id === form.customerId)?.billingStateCode || taxContext.stateCode,
          recurrenceFrequency: form.invoiceType === InvoiceType.RECURRING_INVOICE ? form.recurrenceFrequency : undefined,
          items: [{
            variantId: form.variantId,
            quantity: numberOf(form.quantity),
            unitPrice: numberOf(form.unitPrice),
            gstRate: numberOf(form.taxRate),
            discountAmount: numberOf(form.discountAmount),
            description: form.itemDescription.trim() || selectedProductVariant?.productName || 'Income item',
            unitName: selectedProductVariant?.unitName || undefined,
          }],
          payments: form.invoiceType !== InvoiceType.RECURRING_INVOICE && numberOf(form.initialPayment) > 0
            ? [{ amount: numberOf(form.initialPayment), mode: form.paymentMode }]
            : [],
        }),
      });
      toast({ type: 'success', title: form.invoiceType === InvoiceType.RECURRING_INVOICE ? 'Recurring template saved' : 'Income recorded', message: 'The invoice has been created from your business data.' });
      setAddOpen(false);
      await loadData();
    } catch (error: any) {
      toast({ type: 'error', title: 'Unable to record income', message: error?.message || 'Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const recordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!invoiceModal || numberOf(paymentAmount) <= 0) return;
    try {
      setPaymentSaving(true);
      await apiFetch(`/sales/invoices/${invoiceModal.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: numberOf(paymentAmount), mode: paymentMode }),
      });
      toast({ type: 'success', title: 'Payment recorded', message: 'Invoice payment history and balance have been updated.' });
      setPaymentAmount('');
      await loadData();
      const [detail, payments] = await Promise.all([
        apiFetch<any>(`/sales/invoices/${invoiceModal.id}`),
        apiFetch<any>(`/accounting/income-invoices/${invoiceModal.id}/payments`),
      ]);
      setInvoiceModal(detail?.data ?? detail);
      setInvoicePayments(unwrapList(payments));
    } catch (error: any) {
      toast({ type: 'error', title: 'Payment failed', message: error?.message || 'Unable to record payment.' });
    } finally {
      setPaymentSaving(false);
    }
  };

  const cancelInvoice = async (invoice: Invoice) => {
    const reason = window.prompt(`Enter cancellation reason for ${invoice.invoiceNumber}:`);
    if (!reason || !reason.trim()) return;
    try {
      await apiFetch(`/sales/invoices/${invoice.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      toast({ type: 'success', title: 'Invoice cancelled', message: 'The invoice was cancelled using the accounting reversal flow.' });
      setInvoiceModal(null);
      await loadData();
    } catch (error: any) {
      toast({ type: 'error', title: 'Cancellation failed', message: error?.message || 'Unable to cancel invoice.' });
    }
  };

  const generateRecurring = async (invoice: Invoice) => {
    try {
      await apiFetch(`/sales/invoices/${invoice.id}/generate`, { method: 'POST' });
      toast({ type: 'success', title: 'Invoice generated', message: `A new invoice was generated from ${invoice.invoiceNumber}.` });
      await loadData();
    } catch (error: any) {
      toast({ type: 'error', title: 'Generation failed', message: error?.message || 'Unable to generate invoice.' });
    }
  };

  const openCategory = () => {
    setCategoryName('');
    setCategoryDescription('');
    setCategoryOpen(true);
  };
  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!categoryName.trim()) return;
    try {
      setCategorySaving(true);
      await apiFetch('/accounting/income-categories', {
        method: 'POST',
        body: JSON.stringify({ name: categoryName.trim(), description: categoryDescription.trim() || undefined }),
      });
      toast({ type: 'success', title: 'Category created', message: 'Income category changes were saved.' });
      setCategoryOpen(false);
      await loadData();
      setForm((current) => ({ ...current, categoryName: categoryName.trim() }));
    } catch (error: any) {
      toast({ type: 'error', title: 'Category could not be saved', message: error?.message || 'Please try again.' });
    } finally {
      setCategorySaving(false);
    }
  };
  const categoryAction = async (category: IncomeCategory, action: 'activate' | 'deactivate') => {
    if (action === 'deactivate' && category.isSystem) {
      toast({ type: 'warning', title: 'System category is protected', message: 'System income accounts cannot be deactivated.' });
      return;
    }

    try {
      await apiFetch(`/accounting/chart-of-accounts/${category.id}/${action}`, {
        method: 'POST',
      });
      toast({ type: 'success', title: `Category ${action}d`, message: `${category.name} was ${action}d.` });
      await loadData();
    } catch (error: any) {
      toast({ type: 'error', title: `Unable to ${action} category`, message: error?.message || 'Please try again.' });
    }
  };

  const reportInvoices = useMemo(() => {
    const days = Number(reportRange);
    const start = Number.isFinite(days) ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : '';
    return revenueInvoices.filter((invoice) => !start || (invoice.invoiceDate || '').slice(0, 10) >= start);
  }, [revenueInvoices, reportRange]);
  const reportTotal = reportInvoices.reduce((sum, invoice) => sum + invoiceAmount(invoice), 0);
  const exportRows = (data: Invoice[]) => exportToCsv('income-transactions.csv',
    ['Invoice', 'Date', 'Customer', 'Category', 'Status', 'Amount', 'Paid', 'Outstanding'],
    data.map((invoice) => [
      invoice.invoiceNumber,
      (invoice.invoiceDate || '').slice(0, 10),
      invoice.customer?.name || '',
      invoice.incomeAccount?.name || categories.find((item) => item.id === invoice.incomeAccountId)?.name || '',
      invoice.status,
      invoiceAmount(invoice).toFixed(2),
      invoicePaid(invoice).toFixed(2),
      Math.max(0, invoiceAmount(invoice) - invoicePaid(invoice)).toFixed(2),
    ]));

  if (authLoading) return <div className="p-6"><Skeleton className="h-8 w-64" /><Skeleton className="mt-4 h-40 w-full" /></div>;
  if (!canView) return (
    <div className="mx-auto mt-12 max-w-xl rounded-lg border border-border bg-surface p-8 text-center">
      <FileText className="mx-auto h-8 w-8 text-text-tertiary" />
      <h2 className="mt-3 text-lg font-semibold text-text-primary">Income access required</h2>
      <p className="mt-2 text-sm text-text-secondary">You need sales invoice, accounting, or reporting access to view income data.</p>
    </div>
  );

  const sections: Array<{ id: Section; label: string; icon: React.ReactNode }> = [
    { id: 'OVERVIEW', label: 'Overview', icon: <Activity className="h-4 w-4" /> },
    { id: 'TRANSACTIONS', label: 'Transactions', icon: <FileText className="h-4 w-4" /> },
    ...(canViewCategories ? [{ id: 'CATEGORIES' as Section, label: 'Categories', icon: <Wallet className="h-4 w-4" /> }] : []),
    { id: 'RECURRING', label: 'Recurring income', icon: <RefreshCw className="h-4 w-4" /> },
    { id: 'REPORTS', label: 'Reports', icon: <CalendarDays className="h-4 w-4" /> },
  ];

  return (
    <main className="space-y-5 p-4 md:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">Finance</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-text-primary">Income management</h1>
          <p className="mt-1 text-sm text-text-secondary">Track sales income, customer payments, categories and recurring revenue.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void loadData()} loading={loading}>Refresh</Button>
          {canCreateInvoice && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNewIncome}>Add income</Button>}
        </div>
      </header>

      <nav className="flex gap-1 overflow-x-auto border-b border-border" aria-label="Income sections">
        {sections.map((item) => (
          <button key={item.id} onClick={() => setSection(item.id)}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${section === item.id ? 'border-accent text-accent' : 'border-transparent text-text-secondary hover:text-text-primary'}`}>
            {item.icon}{item.label}
          </button>
        ))}
      </nav>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-wrap items-end gap-3">
          <CalendarPicker
            mode="range"
            from={dateFrom}
            to={dateTo}
            onChange={({ from, to }) => {
              setDateFrom(from);
              setDateTo(to);
            }}
            label="Income date range"
          />
        </div>
        <p className="pb-2 text-xs text-text-tertiary">Figures use invoice dates and exclude drafts, cancelled documents, and recurring templates.</p>
      </div>

      {loadError && <div role="alert" className="flex items-center justify-between rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
        <span>{loadError}</span><Button variant="outline" size="sm" onClick={() => void loadData()}>Retry</Button>
      </div>}

      {loading ? <div className="space-y-4"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-28" />)}</div><Skeleton className="h-72" /></div> : (
        <>
          {section === 'OVERVIEW' && <section className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <KpiCard title="Income in period" value={formatINR(periodRevenue)} icon={ArrowUpRight} />
              <KpiCard title="Total sales" value={formatINR(periodSales)} icon={ArrowUpRight} />
              <KpiCard title="Other income" value={formatINR(periodOtherIncome)} icon={Wallet} />
              <KpiCard title="Payments received" value={formatINR(periodPaid)} icon={CheckCircle2} />
              <KpiCard title="Outstanding" value={formatINR(periodOutstanding)} icon={ArrowDownRight} />
            </div>
            <div className="grid gap-4 xl:grid-cols-3">
              <div className="rounded-lg border border-border bg-surface p-5 xl:col-span-2">
                <div className="flex items-start justify-between">
                  <div><h2 className="font-semibold text-text-primary">Revenue trend</h2><p className="mt-1 text-xs text-text-tertiary">Posted invoice totals by selected frequency · database records</p></div>
                  <div className="flex items-center gap-2">
                    <label className="sr-only" htmlFor="income-trend-granularity">Trend frequency</label>
                    <Select id="income-trend-granularity" value={trendGranularity} onChange={(event) => setTrendGranularity(event.target.value as TrendGranularity)}>
                      <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                    </Select>
                    <span className="rounded-full bg-accent/10 px-2 py-1 text-xs font-medium text-accent">{formatINR(periodRevenue)}</span>
                  </div>
                </div>
                {trend.every((item) => item.amount === 0) ? <p className="py-16 text-center text-sm text-text-tertiary">No posted revenue in the recent six-month period.</p> :
                  <div className="mt-6 flex h-48 items-end gap-3 border-b border-border px-2">
                    {trend.map((item) => <div key={item.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                      <span className="text-[10px] text-text-tertiary">{item.amount ? formatINR(item.amount) : ''}</span>
                      <div title={`${item.label}: ${formatINR(item.amount)}`} className="w-full max-w-14 rounded-t bg-accent/75 transition-all" style={{ height: `${Math.max(3, (item.amount / maxTrend) * 72)}%` }} />
                      <span className="pb-2 text-xs text-text-secondary">{item.label}</span>
                    </div>)}
                  </div>}
              </div>
              <div className="rounded-lg border border-border bg-surface p-5">
                <h2 className="font-semibold text-text-primary">By income category</h2>
                <p className="mt-1 text-xs text-text-tertiary">For the selected date range</p>
                {categoryBreakdown.length ? <div className="mt-4 space-y-4">{categoryBreakdown.slice(0, 6).map((item) => (
                  <div key={item.name}>
                    <div className="mb-1 flex justify-between gap-2 text-xs"><span className="truncate text-text-secondary">{item.name}</span><span className="font-medium text-text-primary">{formatINR(item.amount)}</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-secondary"><div className="h-full rounded-full bg-accent" style={{ width: `${periodRevenue ? Math.max(2, (item.amount / periodRevenue) * 100) : 0}%` }} /></div>
                  </div>
                ))}</div> : <p className="py-12 text-center text-sm text-text-tertiary">No categorized income for this period.</p>}
              </div>
            </div>
            <div className="grid gap-4 xl:grid-cols-3">
              <div className="rounded-lg border border-border bg-surface p-5 xl:col-span-2">
                <div className="mb-3 flex items-center justify-between"><div><h2 className="font-semibold text-text-primary">Recent income</h2><p className="mt-1 text-xs text-text-tertiary">Most recent non-cancelled revenue invoices</p></div><Button variant="ghost" size="sm" onClick={() => setSection('TRANSACTIONS')}>All transactions</Button></div>
                {recentInvoices.length ? <div className="divide-y divide-border">{recentInvoices.map((invoice) => <button key={invoice.id} onClick={() => setInvoiceModal(invoice)} className="flex w-full items-center justify-between gap-4 py-3 text-left hover:bg-surface-secondary/50">
                  <div><div className="text-sm font-medium text-text-primary">{invoice.invoiceNumber}</div><div className="mt-1 text-xs text-text-tertiary">{invoice.customer?.name || 'Customer'} · {dateLabel(invoice.invoiceDate)}</div></div>
                  <div className="text-right"><div className="text-sm font-semibold text-text-primary">{formatINR(invoiceAmount(invoice))}</div><Badge variant={statusClass(invoice.status) as any}>{invoice.status.replace('_', ' ')}</Badge></div>
                </button>)}</div> : <p className="py-10 text-center text-sm text-text-tertiary">No income invoices found for the selected dates.</p>}
              </div>
              <div className="rounded-lg border border-border bg-surface p-5">
                <h2 className="font-semibold text-text-primary">Invoice status</h2>
                <p className="mt-1 text-xs text-text-tertiary">Status summary across all invoices</p>
                {statusSummary.length ? <div className="mt-4 space-y-3">{statusSummary.map(([status, count]) => <div key={status} className="flex items-center justify-between"><Badge variant={statusClass(status) as any}>{status.replace('_', ' ')}</Badge><span className="text-sm font-semibold text-text-primary">{count}</span></div>)}</div> : <p className="py-10 text-center text-sm text-text-tertiary">No invoice status data yet.</p>}
              </div>
            </div>
          </section>}

          {section === 'TRANSACTIONS' && <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-end lg:justify-between">
              <div><h2 className="font-semibold text-text-primary">Income transactions</h2><p className="mt-1 text-xs text-text-tertiary">{rows.length} invoice{rows.length === 1 ? '' : 's'} · financial documents are corrected by cancellation/reversal, not editing.</p></div>
              <div className="flex flex-wrap gap-2">
                <label className="relative"><Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-text-tertiary" /><Input className="pl-8" placeholder="Search invoice or customer" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
                <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option>{[...new Set(invoices.map((item) => item.status))].map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}</Select>
                <Select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="ALL">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</Select>
                <Select value={paymentModeFilter} onChange={(event) => setPaymentModeFilter(event.target.value)}><option value="ALL">All payment modes</option>{paymentModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</Select>
                <Select value={sortBy} onChange={(event) => setSortBy(event.target.value as 'date' | 'amount')}><option value="date">Newest first</option><option value="amount">Highest amount</option></Select>
                <Button variant="outline" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => exportRows(rows)}>Export CSV</Button>
              </div>
            </div>
            <Table><TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Category</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>{pagedRows.length ? pagedRows.map((invoice) => <TableRow key={invoice.id}>
                <TableCell className="font-medium text-accent">{invoice.invoiceNumber}</TableCell><TableCell>{dateLabel(invoice.invoiceDate)}</TableCell><TableCell>{invoice.customer?.name || '—'}</TableCell>
                <TableCell>{invoice.incomeAccount?.name || categories.find((item) => item.id === invoice.incomeAccountId)?.name || '—'}</TableCell>
                <TableCell><Badge variant={statusClass(invoice.status) as any}>{invoice.status.replace('_', ' ')}</Badge></TableCell>
                <TableCell className="text-right font-medium">{formatINR(invoiceAmount(invoice))}</TableCell><TableCell className="text-right">{formatINR(Math.max(0, invoiceAmount(invoice) - invoicePaid(invoice)))}</TableCell>
                <TableCell><Button variant="ghost" size="sm" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => setInvoiceModal(invoice)}>View</Button></TableCell>
              </TableRow>) : <TableEmptyState message="No transactions found. Try changing the search, status, or date filters." />}</TableBody>
            </Table>
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-text-secondary"><span>Page {page} of {pageCount}</span><div className="flex gap-1"><Button variant="outline" size="sm" disabled={page <= 1} icon={<ChevronLeft className="h-3.5 w-3.5" />} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button><Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next <ChevronRight className="h-3.5 w-3.5" /></Button></div></div>
          </section>}

          {section === 'CATEGORIES' && <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border p-4"><div><h2 className="font-semibold text-text-primary">Income categories</h2><p className="mt-1 text-xs text-text-tertiary">Chart of Accounts income accounts used to classify recorded income.</p></div></div>
            <Table><TableHeader><TableRow><TableHead>Account</TableHead><TableHead>Code</TableHead><TableHead>Description</TableHead><TableHead>Transactions</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>
              {categories.length ? categories.map((category) => <TableRow key={category.id}><TableCell><div className="font-medium text-text-primary">{category.name}</div>{category.isSystem && <span className="text-[10px] uppercase tracking-wide text-text-tertiary">System</span>}</TableCell><TableCell className="font-mono">{category.code || '—'}</TableCell><TableCell>{category.description || '—'}</TableCell><TableCell>{category.transactionCount ?? 0}</TableCell><TableCell><Badge variant={category.isActive ? 'success' : 'neutral'}>{category.isActive ? 'Active' : 'Inactive'}</Badge></TableCell><TableCell><div className="flex justify-end gap-1">{canEditCategories && (category.isSystem && category.isActive ? <span className="text-xs text-text-tertiary" title="System income accounts cannot be deactivated">Protected</span> : category.isActive ? <Button size="sm" variant="outline" onClick={() => void categoryAction(category, 'deactivate')}>Deactivate</Button> : <Button size="sm" variant="outline" onClick={() => void categoryAction(category, 'activate')}>Activate</Button>)}</div></TableCell></TableRow>) : <TableEmptyState message="No income categories. Create an income account category from Add Income." />}</TableBody></Table>
          </section>}

          {section === 'RECURRING' && <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="border-b border-border p-4"><h2 className="font-semibold text-text-primary">Recurring income</h2><p className="mt-1 text-xs text-text-tertiary">Recurring invoice templates are not counted as realized revenue. Generate invoices when due.</p></div>
            <Table><TableHeader><TableRow><TableHead>Template</TableHead><TableHead>Customer</TableHead><TableHead>Frequency</TableHead><TableHead>Category</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Template amount</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>
              {recurringInvoices.length ? recurringInvoices.map((invoice) => <TableRow key={invoice.id}><TableCell className="font-medium text-accent">{invoice.invoiceNumber}</TableCell><TableCell>{invoice.customer?.name || '—'}</TableCell><TableCell>{String(invoice.recurrenceFrequency || '—').replace('_', ' ')}</TableCell><TableCell>{invoice.incomeAccount?.name || categories.find((item) => item.id === invoice.incomeAccountId)?.name || '—'}</TableCell><TableCell><Badge variant={statusClass(invoice.status) as any}>{invoice.status}</Badge></TableCell><TableCell className="text-right">{formatINR(invoiceAmount(invoice))}</TableCell><TableCell><div className="flex justify-end gap-2">{canCreateInvoice && invoice.status !== 'CANCELLED' && <Button size="sm" variant="primary" onClick={() => void generateRecurring(invoice)}>Generate</Button>}{canCancelInvoice && invoice.status !== 'CANCELLED' && <Button size="sm" variant="danger" onClick={() => void cancelInvoice(invoice)}>Cancel</Button>}</div></TableCell></TableRow>) : <TableEmptyState message={canCreateInvoice ? 'No recurring templates. Create one using Add income.' : 'No recurring invoice templates are available.'} />}</TableBody></Table>
          </section>}

          {section === 'REPORTS' && <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-surface p-4"><div><h2 className="font-semibold text-text-primary">Income reports</h2><p className="mt-1 text-xs text-text-tertiary">Invoice and category summaries from saved sales documents.</p></div><div className="flex items-end gap-2"><label className="space-y-1"><span className="block text-xs text-text-secondary">Period</span><Select value={reportRange} onChange={(event) => setReportRange(event.target.value)}><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="all">All time</option></Select></label><Button variant="outline" icon={<Download className="h-3.5 w-3.5" />} onClick={() => exportRows(reportInvoices)}>Export CSV</Button></div></div>
            <div className="grid gap-3 sm:grid-cols-3"><KpiCard title="Income" value={formatINR(reportTotal)} icon={ArrowUpRight} /><KpiCard title="Invoices" value={String(reportInvoices.length)} icon={FileText} /><KpiCard title="Payments received" value={formatINR(reportInvoices.reduce((sum, invoice) => sum + invoicePaid(invoice), 0))} icon={CheckCircle2} /></div>
            <div className="rounded-lg border border-border bg-surface p-4"><h3 className="mb-3 font-semibold text-text-primary">Category performance</h3>{reportInvoices.length ? <Table><TableHeader><TableRow><TableHead>Income account</TableHead><TableHead>Invoices</TableHead><TableHead>Share</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader><TableBody>{(() => {
              const totals = new Map<string, { amount: number; count: number }>();
              reportInvoices.forEach((invoice) => {
                const name = invoice.incomeAccount?.name || categories.find((category) => category.id === invoice.incomeAccountId)?.name || 'Uncategorised';
                const current = totals.get(name) || { amount: 0, count: 0 };
                current.amount += invoiceAmount(invoice); current.count += 1; totals.set(name, current);
              });
              return [...totals.entries()].sort((a, b) => b[1].amount - a[1].amount).map(([name, data]) => <TableRow key={name}><TableCell>{name}</TableCell><TableCell>{data.count}</TableCell><TableCell>{reportTotal ? `${(data.amount / reportTotal * 100).toFixed(1)}%` : '—'}</TableCell><TableCell className="text-right font-medium">{formatINR(data.amount)}</TableCell></TableRow>);
            })()}</TableBody></Table> : <p className="py-10 text-center text-sm text-text-tertiary">No revenue data in this report period.</p>}</div>
          </section>}
        </>
      )}

      <Modal isOpen={addOpen} onClose={() => setAddOpen(false)} title="Add income" description="Creates a customer invoice using existing products, accounts and payment APIs." maxWidth="3xl">
        <form onSubmit={submitIncome} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5"><span className="text-xs font-medium text-text-secondary">Customer *</span><Select value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</option>)}</Select></label>
            <label className="space-y-1.5"><span className="text-xs font-medium text-text-secondary">Document type</span><Select value={form.invoiceType} onChange={(event) => setForm({ ...form, invoiceType: event.target.value })}>{invoiceTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
            <CalendarPicker
              mode="date"
              label="Invoice date"
              required
              value={form.invoiceDate}
              onChange={(invoiceDate) => setForm({ ...form, invoiceDate })}
            />
            <div className="space-y-1.5">
              <TextField label="Income category *" list="income-category-suggestions" required value={form.categoryName} onChange={(event) => setForm({ ...form, categoryName: event.target.value })} placeholder="Type or choose an income category" />
              <datalist id="income-category-suggestions">{categories.filter((category) => category.isActive).map((category) => <option key={category.id} value={category.name} />)}</datalist>
              <div className="mt-1 flex items-center justify-between gap-2"><p className="text-[11px] text-text-tertiary">Choose an active income category or add one.</p><Button type="button" size="sm" variant="outline" onClick={() => {
                if (!canCreateCategory) {
                  toast({ type: 'error', title: 'Permission required', message: 'You need accounting:account_create permission to add an income category.' });
                  return;
                }
                openCategory();
              }} icon={<Plus className="h-3.5 w-3.5" />}>Add category</Button></div>
            </div>
          </div>
          {form.invoiceType === InvoiceType.RECURRING_INVOICE && <label className="block space-y-1.5"><span className="text-xs font-medium text-text-secondary">Recurrence frequency</span><Select value={form.recurrenceFrequency} onChange={(event) => setForm({ ...form, recurrenceFrequency: event.target.value })}>{frequencies.map((frequency) => <option key={frequency.value} value={frequency.value}>{frequency.label}</option>)}</Select></label>}
          <div className="rounded-md border border-border p-3">
            <h3 className="mb-3 text-sm font-semibold text-text-primary">Income item</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 sm:col-span-2"><span className="text-xs font-medium text-text-secondary">Product / service variant *</span><Select value={form.variantId} onChange={(event) => {
                const variantId = event.target.value;
                const variant = products.flatMap((product) => (product.variants || []).map((item) => ({ ...item, productName: product.name }))).find((item) => item.id === variantId);
                setForm({ ...form, variantId, unitPrice: String(numberOf(variant?.retailPrice ?? variant?.salesPrice)), taxRate: String(numberOf(variant?.taxRate?.rate)), itemDescription: variant?.productName || '' });
              }}><option value="">Select existing item</option>{products.flatMap((product) => (product.variants || []).map((variant) => <option key={variant.id} value={variant.id}>{product.name}{variant.name ? ` · ${variant.name}` : ''}{variant.sku ? ` (${variant.sku})` : ''}</option>))}</Select></label>
              <TextField label="Description" value={form.itemDescription} onChange={(event) => setForm({ ...form, itemDescription: event.target.value })} placeholder="Optional line description" />
              <TextField label="Quantity" type="number" min="0.01" step="any" required value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
              <TextField label="Unit price (₹)" type="number" min="0" step="0.01" required value={form.unitPrice} onChange={(event) => setForm({ ...form, unitPrice: event.target.value })} />
              <TextField label="Discount (₹)" type="number" min="0" step="0.01" value={form.discountAmount} onChange={(event) => setForm({ ...form, discountAmount: event.target.value })} />
              {taxRates.length ? <label className="space-y-1.5"><span className="text-xs font-medium text-text-secondary">Tax rate</span><Select value={form.taxRate} onChange={(event) => setForm({ ...form, taxRate: event.target.value })}><option value="0">No tax (0%)</option>{taxRates.map((rate) => <option key={rate.id || rate.rate} value={String(rate.rate)}>{rate.name || 'Tax'} ({Number(rate.rate)}%)</option>)}</Select></label> : <TextField label="Tax rate (%)" type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={(event) => setForm({ ...form, taxRate: event.target.value })} />}
            </div>
            <div className="mt-3 flex justify-between border-t border-border pt-3 text-sm"><span className="text-text-secondary">Estimated total</span><span className="font-semibold text-text-primary">{formatINR(formTotal)}</span></div>
          </div>
          {form.invoiceType !== InvoiceType.RECURRING_INVOICE && <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Initial payment (optional)" type="number" min="0" max={formTotal} step="0.01" value={form.initialPayment} onChange={(event) => setForm({ ...form, initialPayment: event.target.value })} />
            <label className="space-y-1.5"><span className="text-xs font-medium text-text-secondary">Payment method</span><Select value={form.paymentMode} onChange={(event) => setForm({ ...form, paymentMode: event.target.value })}>{paymentModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</Select></label>
          </div>}
          <div className="flex justify-end gap-2 border-t border-border pt-3"><Button variant="outline" type="button" onClick={() => setAddOpen(false)}>Cancel</Button><Button variant="primary" type="submit" loading={saving}>Save {form.invoiceType === InvoiceType.RECURRING_INVOICE ? 'template' : 'income'}</Button></div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(invoiceModal)} onClose={() => setInvoiceModal(null)} title={invoiceModal?.invoiceNumber || 'Invoice details'} description="Invoice view and payment history" maxWidth="2xl">
        {invoiceModal && <div className="space-y-4">
          <div className="grid gap-3 rounded-md bg-surface-secondary p-3 sm:grid-cols-3"><div><span className="block text-[11px] text-text-tertiary">Customer</span><span className="text-sm font-medium text-text-primary">{invoiceModal.customer?.name || customers.find((customer) => customer.id === invoiceModal.customerId)?.name || '—'}</span></div><div><span className="block text-[11px] text-text-tertiary">Date</span><span className="text-sm text-text-primary">{dateLabel(invoiceModal.invoiceDate)}</span></div><div><span className="block text-[11px] text-text-tertiary">Status</span><Badge variant={statusClass(invoiceModal.status) as any}>{invoiceModal.status}</Badge></div><div><span className="block text-[11px] text-text-tertiary">Category</span><span className="text-sm text-text-primary">{invoiceModal.incomeAccount?.name || categories.find((category) => category.id === invoiceModal.incomeAccountId)?.name || '—'}</span></div><div><span className="block text-[11px] text-text-tertiary">Total</span><span className="text-sm font-semibold text-text-primary">{formatINR(invoiceAmount(invoiceModal))}</span></div><div><span className="block text-[11px] text-text-tertiary">Outstanding</span><span className="text-sm font-semibold text-text-primary">{formatINR(Math.max(0, invoiceAmount(invoiceModal) - invoicePaid(invoiceModal)))}</span></div></div>
          <div><h3 className="mb-2 text-sm font-semibold text-text-primary">Invoice items</h3>{invoiceModal.items?.length ? <div className="divide-y divide-border rounded-md border border-border">{invoiceModal.items?.map((item: any, index: number) => <div key={item.id || index} className="flex justify-between gap-4 p-3 text-sm"><div><div className="font-medium text-text-primary">{item.description || item.variant?.product?.name || item.variant?.name || 'Invoice item'}</div><div className="text-xs text-text-tertiary">{numberOf(item.quantity)} × {formatINR(numberOf(item.unitPrice))}</div></div><div className="font-medium text-text-primary">{formatINR(numberOf(item.lineTotal ?? item.total ?? numberOf(item.quantity) * numberOf(item.unitPrice)))}</div></div>)}</div> : <p className="text-sm text-text-tertiary">No item details returned.</p>}</div>
          <div><h3 className="mb-2 text-sm font-semibold text-text-primary">Payment history</h3>{paymentLoading ? <Skeleton className="h-16 w-full" /> : invoicePayments.length ? <div className="divide-y divide-border rounded-md border border-border">{invoicePayments.map((payment, index) => <div key={payment.id || index} className="flex items-center justify-between p-3 text-sm"><div><div className="font-medium text-text-primary">{payment.mode || 'Payment'}</div><div className="text-xs text-text-tertiary">{dateLabel(payment.paymentDate || payment.createdAt)}{payment.reference ? ` · ${payment.reference}` : ''}</div></div><span className="font-semibold text-text-primary">{formatINR(numberOf(payment.amount))}</span></div>)}</div> : <p className="rounded-md border border-dashed border-border p-3 text-sm text-text-tertiary">No payment history available.</p>}</div>
          {canCreateInvoice && !['PAID', 'CANCELLED', 'VOID', 'DRAFT'].includes(invoiceModal.status) && Math.max(0, invoiceAmount(invoiceModal) - invoicePaid(invoiceModal)) > 0 && <form onSubmit={recordPayment} className="rounded-md border border-border p-3"><h3 className="mb-2 text-sm font-semibold text-text-primary">Record partial payment</h3><div className="flex flex-col gap-2 sm:flex-row"><Input type="number" min="0.01" max={Math.max(0, invoiceAmount(invoiceModal) - invoicePaid(invoiceModal))} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} placeholder="Amount" required /><Select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>{paymentModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</Select><Button variant="primary" type="submit" loading={paymentSaving}>Record payment</Button></div></form>}
          <div className="flex justify-between border-t border-border pt-3"><div>{canCancelInvoice && !['CANCELLED', 'VOID', 'DRAFT'].includes(invoiceModal.status) && <Button variant="danger" onClick={() => void cancelInvoice(invoiceModal)}>Cancel / reverse</Button>}</div><Button variant="outline" onClick={() => setInvoiceModal(null)}>Close</Button></div>
        </div>}
      </Modal>

      <Modal isOpen={categoryOpen} onClose={() => setCategoryOpen(false)} title="Add income category" description="Income categories are chart-of-accounts records." maxWidth="md">
        <form onSubmit={saveCategory} className="space-y-4"><TextField label="Name *" required value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="e.g. Consulting income" /><label className="block space-y-1.5"><span className="text-xs font-medium text-text-secondary">Description</span><textarea className="min-h-20 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-text-primary outline-none focus:border-accent" value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} placeholder="Optional description" /></label><div className="flex justify-end gap-2"><Button variant="outline" type="button" onClick={() => setCategoryOpen(false)}>Cancel</Button><Button variant="primary" type="submit" loading={categorySaving}>Create category</Button></div></form>
      </Modal>
    </main>
  );
}
