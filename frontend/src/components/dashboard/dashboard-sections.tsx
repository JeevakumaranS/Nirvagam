'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileWarning,
  Landmark,
  Package,
  Receipt,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyState,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DashboardInvoiceItem,
  DashboardTransactionItem,
  LowStockAlertItem,
  PendingPayableItem,
  PendingReceivableItem,
  TopSellingProductItem,
} from './types';
import { TranslationKey } from '@/lib/i18n';

type Translator = (key: TranslationKey) => string;

function statusVariant(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  const s = (status || '').toUpperCase();
  if (s === 'PAID' || s === 'POSTED' || s === 'COMPLETED') return 'success';
  if (s === 'UNPAID' || s === 'PARTIALLY_PAID' || s === 'PENDING') return 'warning';
  if (s === 'OVERDUE' || s === 'CANCELLED') return 'danger';
  return 'neutral';
}

function txnTypeVariant(type: string): 'accent' | 'success' | 'warning' | 'danger' | 'neutral' {
  const t = (type || '').toUpperCase();
  if (t === 'SALE' || t === 'RECEIPT') return 'success';
  if (t === 'PURCHASE' || t === 'SUPPLIER_PAYMENT' || t === 'PAYMENT') return 'warning';
  if (t === 'EXPENSE') return 'danger';
  return 'accent';
}

export interface BalanceSheetSummary {
  asOf?: string;
  totals?: {
    assets: number;
    liabilities: number;
    equity: number;
    liabilitiesAndEquity: number;
  };
  isBalanced?: boolean;
}

export interface GstAlertSummary {
  period?: string;
  errorCount: number;
  warningCount: number;
  readyToFile: boolean;
  netTax: number;
}

export function FinancialPositionSection({
  cashBalance,
  bankBalance,
  inventoryValue,
  balanceSheet,
  asOfDate,
  formatCurrency,
  formatDate,
}: {
  cashBalance: number;
  bankBalance: number;
  inventoryValue: number;
  balanceSheet: BalanceSheetSummary | null;
  asOfDate: string;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}) {
  const items = [
    {
      label: 'Cash in Hand',
      value: formatCurrency(cashBalance),
      icon: Wallet,
      tone: 'text-text-primary',
    },
    {
      label: 'Bank Balance',
      value: formatCurrency(bankBalance),
      icon: Landmark,
      tone: 'text-text-primary',
    },
    {
      label: 'Inventory Value',
      value: formatCurrency(inventoryValue),
      icon: Package,
      tone: 'text-text-primary',
    },
    {
      label: 'Total Assets',
      value: balanceSheet?.totals ? formatCurrency(balanceSheet.totals.assets) : '—',
      icon: Landmark,
      tone: 'text-text-primary',
    },
    {
      label: 'Total Liabilities',
      value: balanceSheet?.totals ? formatCurrency(balanceSheet.totals.liabilities) : '—',
      icon: CreditCard,
      tone: 'text-text-primary',
    },
    {
      label: 'Net Worth / Equity',
      value: balanceSheet?.totals ? formatCurrency(balanceSheet.totals.equity) : '—',
      icon: CheckCircle2,
      tone:
        balanceSheet?.totals && balanceSheet.totals.equity < 0
          ? 'text-danger'
          : 'text-success',
    },
  ];

  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-subtle">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border/70">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">Financial Position</h3>
          <p className="mt-0.5 text-xs text-text-secondary">
            Point-in-time balance sheet snapshot as of{' '}
            <span className="font-mono font-medium text-text-primary">
              {formatDate(balanceSheet?.asOf || asOfDate)}
            </span>
          </p>
        </div>
        <Link
          href="/books"
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          View Balance Sheet
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-lg border border-border/80 bg-surface-secondary/35 p-3.5"
            >
              <div className="flex items-center justify-between gap-1.5 text-text-secondary">
                <span className="text-[11px] font-medium truncate">{item.label}</span>
                <Icon className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
              </div>
              <p className={clsx('mt-1.5 font-mono text-base font-bold tabular-nums', item.tone)}>
                {item.value}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function BusinessAlertsSection({
  lowStockCount,
  receivables,
  payables,
  gstAlerts,
  formatCurrency,
}: {
  lowStockCount: number;
  receivables: { totalDue: number; totalOverdue: number; items: PendingReceivableItem[] };
  payables: { totalDue: number; totalOverdue: number; items: PendingPayableItem[] };
  gstAlerts: GstAlertSummary | null;
  formatCurrency: (val: number) => string;
}) {
  const overdueInvoicesCount = receivables.items.filter((i) => i.isOverdue).length;
  const upcomingSupplierCount = payables.items.length;
  const gstIssueCount = gstAlerts ? gstAlerts.errorCount + gstAlerts.warningCount : 0;

  const cards = [
    {
      title: 'Low Stock Items',
      count: `${lowStockCount} SKU${lowStockCount === 1 ? '' : 's'}`,
      detail:
        lowStockCount > 0
          ? 'At or below minimum stock level'
          : 'All tracked SKUs adequately stocked',
      href: '/inventory',
      icon: AlertTriangle,
      tone: lowStockCount > 0 ? 'warning' : 'ok',
    },
    {
      title: 'Overdue Customer Invoices',
      count: `${overdueInvoicesCount} Invoice${overdueInvoicesCount === 1 ? '' : 's'}`,
      detail:
        receivables.totalOverdue > 0
          ? `${formatCurrency(receivables.totalOverdue)} overdue`
          : receivables.totalDue > 0
            ? `${formatCurrency(receivables.totalDue)} due (none overdue)`
            : 'No overdue receivables',
      href: '/sales',
      icon: FileWarning,
      tone: overdueInvoicesCount > 0 ? 'danger' : 'ok',
    },
    {
      title: 'Upcoming Supplier Payments',
      count: `${upcomingSupplierCount} Bill${upcomingSupplierCount === 1 ? '' : 's'}`,
      detail:
        payables.totalDue > 0
          ? `${formatCurrency(payables.totalDue)} payable (${formatCurrency(payables.totalOverdue)} overdue)`
          : 'No pending supplier bills',
      href: '/purchases',
      icon: CreditCard,
      tone: payables.totalOverdue > 0 ? 'danger' : upcomingSupplierCount > 0 ? 'warning' : 'ok',
    },
    {
      title: 'GST / Tax Filing Alerts',
      count: gstAlerts
        ? gstIssueCount > 0
          ? `${gstIssueCount} Check${gstIssueCount === 1 ? '' : 's'}`
          : 'Ready'
        : 'View GST',
      detail: gstAlerts
        ? gstIssueCount > 0
          ? `${gstAlerts.errorCount} error(s), ${gstAlerts.warningCount} warning(s) (${gstAlerts.period || ''})`
          : `GSTR-1 checks passed · Tax ${formatCurrency(gstAlerts.netTax)}`
        : 'Open GST Management to review returns',
      href: '/gst',
      icon: ShieldAlert,
      tone:
        gstAlerts && gstAlerts.errorCount > 0
          ? 'danger'
          : gstAlerts && gstAlerts.warningCount > 0
            ? 'warning'
            : 'ok',
    },
  ] as const;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text-primary">Business Alerts</h3>
        <span className="text-xs text-text-tertiary">Click any alert to open its module</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          const borderTone =
            card.tone === 'danger'
              ? 'border-danger/35 bg-danger/[0.03] hover:border-danger/60'
              : card.tone === 'warning'
                ? 'border-warning/35 bg-warning/[0.03] hover:border-warning/60'
                : 'border-border bg-surface hover:border-accent/50';
          const badgeTone =
            card.tone === 'danger'
              ? 'danger'
              : card.tone === 'warning'
                ? 'warning'
                : 'success';

          return (
            <Link
              key={card.title}
              href={card.href}
              className={clsx(
                'group flex flex-col justify-between rounded-xl border p-4 shadow-subtle transition-colors',
                borderTone,
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-text-primary group-hover:text-accent transition-colors">
                  {card.title}
                </span>
                <Icon
                  className={clsx(
                    'h-4 w-4 shrink-0',
                    card.tone === 'danger'
                      ? 'text-danger'
                      : card.tone === 'warning'
                        ? 'text-warning'
                        : 'text-emerald-600 dark:text-emerald-400',
                  )}
                />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <Badge size="sm" variant={badgeTone}>
                  {card.count}
                </Badge>
                <ArrowRight className="h-3.5 w-3.5 text-text-tertiary group-hover:translate-x-0.5 group-hover:text-accent transition-all" />
              </div>
              <p className="mt-2 text-[11px] text-text-secondary truncate" title={card.detail}>
                {card.detail}
              </p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

type ActivityFilter = 'ALL' | 'SALES' | 'PURCHASES' | 'EXPENSES' | 'RECEIPTS' | 'PAYMENTS';

interface UnifiedActivityRow {
  id: string;
  reference: string;
  date: string;
  type: string;
  filterGroup: Exclude<ActivityFilter, 'ALL'>;
  party: string;
  paymentMethod: string;
  amount: number;
  status: string;
  href: string;
}

function classifyFilterGroup(type: string): Exclude<ActivityFilter, 'ALL'> {
  const t = (type || '').toUpperCase();
  if (t.includes('SALE') || t.includes('INVOICE')) return 'SALES';
  if (t.includes('PURCHASE')) return 'PURCHASES';
  if (t.includes('EXPENSE')) return 'EXPENSES';
  if (t.includes('RECEIPT')) return 'RECEIPTS';
  return 'PAYMENTS';
}

export function RecentActivitySection({
  recentInvoices,
  recentTransactions,
  formatCurrency,
  formatDate,
}: {
  recentInvoices: DashboardInvoiceItem[];
  recentTransactions: DashboardTransactionItem[];
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}) {
  const [filter, setFilter] = useState<ActivityFilter>('ALL');

  const unifiedRows = useMemo<UnifiedActivityRow[]>(() => {
    const byRef = new Map<string, UnifiedActivityRow>();
    const invoicesByRef = new Map(
      recentInvoices.map((invoice) => [
        (invoice.invoiceNumber || invoice.id).trim().toUpperCase(),
        invoice,
      ]),
    );

    for (const txn of recentTransactions) {
      const refKey = (txn.reference || txn.id).trim().toUpperCase();
      const linkedInvoice =
        classifyFilterGroup(txn.type) === 'SALES'
          ? invoicesByRef.get(refKey)
          : undefined;
      byRef.set(refKey, {
        id: `txn-${txn.id}`,
        reference: txn.reference,
        date: txn.date,
        type: txn.type.replaceAll('_', ' '),
        filterGroup: classifyFilterGroup(txn.type),
        party: txn.partyName || txn.description || '—',
        paymentMethod: (txn.paymentMethod || '—').replaceAll('_', ' '),
        amount: Number(txn.amount || 0),
        status: txn.status,
        href: linkedInvoice
          ? `/sales/${linkedInvoice.id}`
          : txn.moduleHref || '/accounting',
      });
    }

    for (const inv of recentInvoices) {
      const refKey = (inv.invoiceNumber || inv.id).trim().toUpperCase();
      if (byRef.has(refKey)) continue;
      byRef.set(refKey, {
        id: `inv-${inv.id}`,
        reference: inv.invoiceNumber,
        date: inv.invoiceDate,
        type: inv.invoiceType ? inv.invoiceType.replaceAll('_', ' ') : 'SALE',
        filterGroup: 'SALES',
        party: inv.customerName || 'Walk-in Customer',
        paymentMethod: inv.paidAmount >= inv.grandTotal ? 'Settled' : 'Credit / Partial',
        amount: Number(inv.grandTotal || 0),
        status: inv.status,
        href: `/sales/${inv.id}`,
      });
    }

    return Array.from(byRef.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [recentInvoices, recentTransactions]);

  const filteredRows = useMemo(() => {
    const list =
      filter === 'ALL'
        ? unifiedRows
        : unifiedRows.filter((row) => row.filterGroup === filter);
    return list.slice(0, 8);
  }, [unifiedRows, filter]);

  const filterTabs: Array<{ id: ActivityFilter; label: string }> = [
    { id: 'ALL', label: 'All' },
    { id: 'SALES', label: 'Sales' },
    { id: 'PURCHASES', label: 'Purchases' },
    { id: 'EXPENSES', label: 'Expenses' },
    { id: 'RECEIPTS', label: 'Receipts' },
    { id: 'PAYMENTS', label: 'Payments' },
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">Recent Activity</h3>
          <p className="text-xs text-text-secondary">
            Latest posted invoices, bills, expenses, receipts, and payments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-surface-secondary/60 p-0.5 text-xs">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={clsx(
                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                    active
                      ? 'bg-surface text-text-primary shadow-subtle'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <Link
            href="/accounting"
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline ml-1"
          >
            View All
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto">
        <Table className="border-0 rounded-none shadow-none">
          <TableHeader>
            <TableRow className="bg-surface-secondary/40">
              <TableHead>Reference Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Transaction Type</TableHead>
              <TableHead>Customer / Supplier / Account</TableHead>
              <TableHead>Payment Method</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRows.length === 0 ? (
              <TableEmptyState message="No activity records found for this filter." />
            ) : (
              filteredRows.map((row) => (
                <TableRow key={row.id} className="hover:bg-surface-secondary/30">
                  <TableCell className="font-mono font-semibold text-accent">
                    <Link href={row.href} className="hover:underline">
                      {row.reference}
                    </Link>
                  </TableCell>
                  <TableCell className="text-text-secondary tabular-nums">
                    {formatDate(row.date)}
                  </TableCell>
                  <TableCell>
                    <Badge size="sm" variant={txnTypeVariant(row.type)}>
                      {row.type}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-medium text-text-primary">{row.party}</TableCell>
                  <TableCell className="font-mono text-xs text-text-secondary">
                    {row.paymentMethod}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold tabular-nums text-text-primary">
                    {formatCurrency(row.amount)}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge size="sm" variant={statusVariant(row.status)}>
                      {row.status.replaceAll('_', ' ')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={row.href}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      <Receipt className="h-3 w-3" />
                      View
                      <ExternalLink className="h-2.5 w-2.5" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

export function TopSellingProductsSection({
  items,
  t,
  formatCurrency,
}: {
  items: TopSellingProductItem[];
  t: Translator;
  formatCurrency: (val: number) => string;
}) {
  const topFive = items.slice(0, 5);

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <h3 className="whitespace-nowrap text-sm font-semibold text-text-primary">{t('topSellingProducts')}</h3>
        <Link
          href="/reports/top-products"
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          View All
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <Table className="border-0 rounded-none shadow-none">
        <TableHeader>
          <TableRow className="bg-surface-secondary/40">
            <TableHead>Product Name</TableHead>
            <TableHead className="text-right">Quantity Sold</TableHead>
            <TableHead className="text-right">Sales Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {topFive.length === 0 ? (
            <TableEmptyState message={t('noTopProducts')} />
          ) : (
            topFive.map((item) => (
              <TableRow key={item.variantId} className="hover:bg-surface-secondary/30">
                <TableCell>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-text-primary">{item.name}</p>
                    {item.variantName && item.variantName !== 'Standard' && (
                      <p className="truncate text-[11px] text-text-tertiary">{item.variantName}</p>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {item.quantitySold}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums text-text-primary">
                  {formatCurrency(item.totalSalesAmount)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </section>
  );
}

export function LowStockAlertsSection({
  items,
  totalCount,
  t,
}: {
  items: LowStockAlertItem[];
  totalCount: number;
  t: Translator;
}) {
  const visibleItems = items.slice(0, 4);

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t('lowStockAlerts')}</h3>
          {totalCount > 0 && (
            <Badge size="sm" variant="danger">
              {totalCount}
            </Badge>
          )}
        </div>
        <Link
          href="/reports/low-stock"
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          View All
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <Table className="border-0 rounded-none shadow-none">
        <TableHeader>
          <TableRow className="bg-surface-secondary/40">
            <TableHead>Product Name</TableHead>
            <TableHead className="text-right">Current Stock</TableHead>
            <TableHead className="text-right">Minimum Stock</TableHead>
            <TableHead className="text-center">Stock Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleItems.length === 0 ? (
            <TableEmptyState message={t('noLowStock')} />
          ) : (
            visibleItems.map((item) => (
              <TableRow key={item.variantId} className="hover:bg-surface-secondary/30">
                <TableCell>
                  <p className="font-medium text-text-primary">{item.productName}</p>
                  {item.variantName && item.variantName !== 'Standard' && (
                    <p className="text-[11px] text-text-tertiary">{item.variantName}</p>
                  )}
                </TableCell>
                <TableCell
                  className={clsx(
                    'text-right font-mono font-semibold tabular-nums',
                    item.status === 'OUT_OF_STOCK' ? 'text-danger' : 'text-warning',
                  )}
                >
                  {item.currentStock}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-text-secondary">
                  {item.minStockLevel}
                </TableCell>
                <TableCell className="text-center">
                  <Badge
                    size="sm"
                    variant={item.status === 'OUT_OF_STOCK' ? 'danger' : 'warning'}
                  >
                    {item.status === 'OUT_OF_STOCK' ? t('outOfStock') : t('lowStock')}
                  </Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </section>
  );
}
