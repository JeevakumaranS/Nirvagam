'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Package,
  Receipt,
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

function invoiceStatusVariant(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'PAID' || status === 'POSTED') return 'success';
  if (status === 'UNPAID' || status === 'PARTIALLY_PAID') return 'warning';
  if (status === 'OVERDUE' || status === 'CANCELLED') return 'danger';
  return 'neutral';
}

function txnTypeVariant(type: string): 'accent' | 'success' | 'warning' | 'danger' | 'neutral' {
  if (type === 'SALE' || type === 'RECEIPT') return 'success';
  if (type === 'PURCHASE' || type === 'SUPPLIER_PAYMENT' || type === 'PAYMENT') return 'warning';
  if (type === 'EXPENSE') return 'danger';
  return 'accent';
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
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
          {t('topSellingProducts')}
        </h3>
        <Link href="/inventory" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
          {t('viewInventory')}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <Table className="border-0 rounded-none shadow-none">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">{t('rank')}</TableHead>
            <TableHead>{t('product')}</TableHead>
            <TableHead>{t('sku')}</TableHead>
            <TableHead className="text-right">{t('qtySold')}</TableHead>
            <TableHead className="text-right">{t('salesAmount')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableEmptyState message={t('noTopProducts')} />
          ) : (
            items.map((item) => (
              <TableRow key={item.variantId}>
                <TableCell className="font-mono text-text-tertiary">#{item.rank}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-7 w-7 rounded border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border bg-surface-secondary text-text-tertiary">
                        <Package className="h-3.5 w-3.5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text-primary">{item.name}</p>
                      {item.variantName && item.variantName !== 'Standard' && (
                        <p className="truncate text-[10px] text-text-tertiary">{item.variantName}</p>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="font-mono text-text-secondary">{item.sku}</TableCell>
                <TableCell className="text-right font-mono">{item.quantitySold}</TableCell>
                <TableCell className="text-right font-mono font-medium">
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

export function RecentInvoicesSection({
  items,
  t,
  formatCurrency,
  formatDate,
}: {
  items: DashboardInvoiceItem[];
  t: Translator;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
          {t('recentInvoices')}
        </h3>
        <Link href="/sales" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
          {t('viewInvoices')}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <Table className="border-0 rounded-none shadow-none">
        <TableHeader>
          <TableRow>
            <TableHead>{t('invoiceNo')}</TableHead>
            <TableHead>{t('customer')}</TableHead>
            <TableHead>{t('date')}</TableHead>
            <TableHead className="text-right">{t('total')}</TableHead>
            <TableHead className="text-right">{t('paid')}</TableHead>
            <TableHead className="text-right">{t('outstanding')}</TableHead>
            <TableHead className="text-center">{t('status')}</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableEmptyState message={t('noRecentInvoices')} />
          ) : (
            items.map((invoice) => (
              <TableRow key={invoice.id} className={invoice.isDraft ? 'opacity-80' : undefined}>
                <TableCell className="font-mono font-medium text-accent">
                  <div className="flex items-center gap-1.5">
                    <span>{invoice.invoiceNumber}</span>
                    {invoice.isDraft && (
                      <Badge size="sm" variant="neutral">
                        {t('draftBadge')}
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="font-medium">{invoice.customerName}</TableCell>
                <TableCell className="text-text-secondary">{formatDate(invoice.invoiceDate)}</TableCell>
                <TableCell className="text-right font-mono font-medium">
                  {formatCurrency(invoice.grandTotal)}
                </TableCell>
                <TableCell className="text-right font-mono text-text-secondary">
                  {formatCurrency(invoice.paidAmount)}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {formatCurrency(invoice.outstandingAmount)}
                </TableCell>
                <TableCell className="text-center">
                  <Badge size="sm" variant={invoiceStatusVariant(invoice.status)}>
                    {invoice.status.replaceAll('_', ' ')}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Link
                    href="/sales"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                    title={t('view')}
                  >
                    <Receipt className="h-3 w-3" />
                    {t('view')}
                  </Link>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </section>
  );
}

export function RecentTransactionsSection({
  items,
  t,
  formatCurrency,
  formatDate,
}: {
  items: DashboardTransactionItem[];
  t: Translator;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
          {t('recentTransactions')}
        </h3>
        <Link href="/accounting" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
          Ledger
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <Table className="border-0 rounded-none shadow-none">
        <TableHeader>
          <TableRow>
            <TableHead>{t('reference')}</TableHead>
            <TableHead>{t('date')}</TableHead>
            <TableHead>{t('type')}</TableHead>
            <TableHead>{t('party')}</TableHead>
            <TableHead>{t('method')}</TableHead>
            <TableHead className="text-right">{t('amount')}</TableHead>
            <TableHead className="text-center">{t('status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableEmptyState message={t('noRecentTransactions')} />
          ) : (
            items.map((txn) => (
              <TableRow key={txn.id}>
                <TableCell className="font-mono font-medium">
                  <Link href={txn.moduleHref} className="inline-flex items-center gap-1 text-accent hover:underline">
                    {txn.reference}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </Link>
                </TableCell>
                <TableCell className="text-text-secondary">{formatDate(txn.date)}</TableCell>
                <TableCell>
                  <Badge size="sm" variant={txnTypeVariant(txn.type)}>
                    {txn.type.replaceAll('_', ' ')}
                  </Badge>
                </TableCell>
                <TableCell>
                  <p className="font-medium text-text-primary">{txn.partyName}</p>
                  <p className="truncate text-[10px] text-text-tertiary max-w-[200px]">{txn.description}</p>
                </TableCell>
                <TableCell className="font-mono text-[11px] text-text-secondary">
                  {txn.paymentMethod.replaceAll('_', ' ')}
                </TableCell>
                <TableCell className="text-right font-mono font-medium">
                  {formatCurrency(txn.amount)}
                </TableCell>
                <TableCell className="text-center">
                  <Badge size="sm" variant={invoiceStatusVariant(txn.status)}>
                    {txn.status.replaceAll('_', ' ')}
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

export function PendingPaymentsSection({
  receivables,
  payables,
  t,
  formatCurrency,
  formatDate,
}: {
  receivables: { totalDue: number; totalOverdue: number; items: PendingReceivableItem[] };
  payables: { totalDue: number; totalOverdue: number; items: PendingPayableItem[] };
  t: Translator;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}) {
  const [tab, setTab] = useState<'receivables' | 'payables'>('receivables');

  const activeSummary = tab === 'receivables' ? receivables : payables;

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
          {t('pendingPayments')}
        </h3>
        <div className="inline-flex rounded-md border border-border bg-surface-secondary p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('receivables')}
            className={clsx(
              'rounded px-2.5 py-1 font-medium transition-colors',
              tab === 'receivables'
                ? 'bg-surface text-text-primary shadow-subtle'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            {t('receivablesTab')} ({receivables.items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payables')}
            className={clsx(
              'rounded px-2.5 py-1 font-medium transition-colors',
              tab === 'payables'
                ? 'bg-surface text-text-primary shadow-subtle'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            {t('payablesTab')} ({payables.items.length})
          </button>
        </div>
      </div>

      {/* Due vs Overdue Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 border-b border-border bg-surface-secondary/40 px-4 py-2.5">
        <div className="rounded-md border border-border bg-surface px-3 py-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-text-tertiary">{t('totalDue')}</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
            {formatCurrency(activeSummary.totalDue)}
          </p>
        </div>
        <div className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-danger">{t('totalOverdue')}</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-danger">
            {formatCurrency(activeSummary.totalOverdue)}
          </p>
        </div>
      </div>

      {tab === 'receivables' ? (
        <Table className="border-0 rounded-none shadow-none">
          <TableHeader>
            <TableRow>
              <TableHead>{t('customer')}</TableHead>
              <TableHead>{t('invoiceNo')}</TableHead>
              <TableHead>{t('dueDate')}</TableHead>
              <TableHead className="text-right">{t('outstanding')}</TableHead>
              <TableHead className="text-center">{t('status')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receivables.items.length === 0 ? (
              <TableEmptyState message={t('noPendingReceivables')} />
            ) : (
              receivables.items.map((item) => (
                <TableRow
                  key={item.id}
                  className={item.isOverdue ? 'bg-danger/[0.03]' : undefined}
                >
                  <TableCell className="font-medium">{item.customerName}</TableCell>
                  <TableCell className="font-mono text-accent">
                    <Link href="/sales" className="hover:underline">
                      {item.invoiceNumber}
                    </Link>
                  </TableCell>
                  <TableCell className={item.isOverdue ? 'font-mono text-danger' : 'text-text-secondary'}>
                    {formatDate(item.dueDate)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    {formatCurrency(item.outstandingAmount)}
                  </TableCell>
                  <TableCell className="text-center">
                    {item.isOverdue ? (
                      <Badge size="sm" variant="danger">
                        {item.daysOverdue}{t('daysOverdue')}
                      </Badge>
                    ) : (
                      <Badge size="sm" variant="warning">
                        {t('due')}
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      ) : (
        <Table className="border-0 rounded-none shadow-none">
          <TableHeader>
            <TableRow>
              <TableHead>{t('supplier')}</TableHead>
              <TableHead>{t('billNo')}</TableHead>
              <TableHead>{t('dueDate')}</TableHead>
              <TableHead className="text-right">{t('outstanding')}</TableHead>
              <TableHead className="text-center">{t('status')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payables.items.length === 0 ? (
              <TableEmptyState message={t('noPendingPayables')} />
            ) : (
              payables.items.map((item) => (
                <TableRow
                  key={item.id}
                  className={item.isOverdue ? 'bg-danger/[0.03]' : undefined}
                >
                  <TableCell className="font-medium">{item.supplierName}</TableCell>
                  <TableCell className="font-mono text-accent">
                    <Link href="/purchases" className="hover:underline">
                      {item.billNumber}
                    </Link>
                  </TableCell>
                  <TableCell className={item.isOverdue ? 'font-mono text-danger' : 'text-text-secondary'}>
                    {formatDate(item.dueDate)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    {formatCurrency(item.outstandingAmount)}
                  </TableCell>
                  <TableCell className="text-center">
                    {item.isOverdue ? (
                      <Badge size="sm" variant="danger">
                        {item.daysOverdue}{t('daysOverdue')}
                      </Badge>
                    ) : (
                      <Badge size="sm" variant="warning">
                        {t('due')}
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      )}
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
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
            {t('lowStockAlerts')}
          </h3>
          {totalCount > 0 && (
            <Badge size="sm" variant="danger">
              <AlertTriangle className="mr-1 h-2.5 w-2.5" />
              {totalCount}
            </Badge>
          )}
        </div>
        <Link href="/inventory" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
          {t('manageStock')}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <Table className="border-0 rounded-none shadow-none">
        <TableHeader>
          <TableRow>
            <TableHead>{t('product')}</TableHead>
            <TableHead>{t('sku')}</TableHead>
            <TableHead className="text-right">{t('currentStock')}</TableHead>
            <TableHead className="text-right">{t('minStock')}</TableHead>
            <TableHead className="text-center">{t('status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableEmptyState message={t('noLowStock')} />
          ) : (
            items.map((item) => (
              <TableRow key={item.variantId}>
                <TableCell>
                  <p className="font-medium text-text-primary">{item.productName}</p>
                  {item.variantName && item.variantName !== 'Standard' && (
                    <p className="text-[10px] text-text-tertiary">{item.variantName}</p>
                  )}
                </TableCell>
                <TableCell className="font-mono text-text-secondary">{item.sku}</TableCell>
                <TableCell
                  className={clsx(
                    'text-right font-mono font-semibold',
                    item.status === 'OUT_OF_STOCK' ? 'text-danger' : 'text-warning',
                  )}
                >
                  {item.currentStock}
                </TableCell>
                <TableCell className="text-right font-mono text-text-secondary">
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
