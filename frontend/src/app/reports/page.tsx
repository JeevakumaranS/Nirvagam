'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  CalendarClock,
  Clock,
  Clock4,
  CreditCard,
  FileText,
  FileWarning,
  History,
  Landmark,
  Layers,
  ListChecks,
  MapPin,
  Package,
  PackageX,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  ShoppingBag,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { resolvePresetRange } from '@/services/reports/date-utils';
import { ReportDataset, setReportDataset } from '@/services/reports/live-dataset';
import { REPORT_GROUPS, REPORT_REGISTRY } from '@/services/reports/report-registry';
import { ReportsService } from '@/services/reports/reports.service';
import { ReportDefinition } from '@/services/reports/types';

const RECENT_STORAGE_KEY = 'nirvagam_recent_reports_v1';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  CalendarClock,
  Clock,
  Clock4,
  CreditCard,
  FileText,
  FileWarning,
  Landmark,
  Layers,
  ListChecks,
  MapPin,
  Package,
  PackageX,
  Receipt,
  RotateCcw,
  Scale,
  ShoppingBag,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
};

function ReportCard({ report }: { report: ReportDefinition }) {
  const Icon = ICONS[report.iconName] || FileText;
  return (
    <Link
      href={`/reports/${report.id}`}
      className="group p-4 rounded-xl border border-border bg-surface hover:border-accent hover:shadow-card transition-all flex items-start gap-3"
    >
      <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0 group-hover:bg-accent group-hover:text-white transition-colors">
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary group-hover:text-accent transition-colors truncate">
            {report.title}
          </h3>
          {report.decision !== 'Kept' && (
            <Badge size="sm" variant={report.decision === 'Reused' ? 'accent' : 'neutral'}>
              {report.decision}
            </Badge>
          )}
        </div>
        <p className="text-xs text-text-secondary mt-1 line-clamp-2">{report.description}</p>
      </div>
    </Link>
  );
}

function ReportsHomeContent() {
  const searchParams = useSearchParams();
  const activeGroupId = searchParams.get('group');
  const activeGroup = useMemo(
    () => (activeGroupId ? REPORT_GROUPS.find((g) => g.id === activeGroupId) || null : null),
    [activeGroupId],
  );
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [inventorySummary, setInventorySummary] = useState<{
    totalSkus: number;
    totalUnits: number;
    totalValue: number;
    inStock: number;
    lowStock: number;
    outOfStock: number;
    branchCount: number;
  } | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState('');

  useEffect(() => {
    if (activeGroupId !== 'inventory') return;
    let mounted = true;
    setInventoryLoading(true);
    setInventoryError('');

    apiFetch<ReportDataset>('/reports/dataset')
      .then((dataset) => {
        if (!mounted) return;
        setReportDataset(dataset);
        const range = resolvePresetRange('THIS_FY');
        const baseFilters = {
          preset: 'THIS_FY' as const,
          ...range,
          branchId: 'ALL',
          period: 'DAILY' as const,
          topBottom: 'ALL' as const,
          accountId: '',
          bankAccountId: '',
          productId: 'ALL',
          valuationMethod: 'AVERAGE' as const,
          deadStockDays: 60 as const,
        };
        const stockSummary = ReportsService.getStockSummary(baseFilters);
        const stockValuation = ReportsService.getStockValuation(baseFilters);
        const rows = stockSummary.rows || [];
        const totalUnits = rows.reduce((sum, r) => sum + Number(r.qty || 0), 0);
        const inStock = rows.filter((r) => r.status === 'In stock').length;
        const lowStock = rows.filter((r) => r.status === 'Low').length;
        const outOfStock = rows.filter((r) => r.status === 'Out of stock').length;
        const totalValue = Number(stockValuation.totalsRow?.value || 0);

        setInventorySummary({
          totalSkus: rows.length,
          totalUnits,
          totalValue,
          inStock,
          lowStock,
          outOfStock,
          branchCount: (dataset.branches || []).length,
        });
      })
      .catch((err) => {
        if (!mounted) return;
        setInventoryError(err instanceof Error ? err.message : 'Unable to load inventory summary.');
      })
      .finally(() => {
        if (mounted) setInventoryLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [activeGroupId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentIds(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const recentReports = useMemo(
    () =>
      recentIds
        .map((id) => REPORT_REGISTRY.find((r) => r.id === id))
        .filter((r): r is ReportDefinition => Boolean(r)),
    [recentIds],
  );

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return REPORT_REGISTRY.filter((r) => {
      if (activeGroup && r.group !== activeGroup.id) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.group.toLowerCase().includes(q)
      );
    });
  }, [search, activeGroup]);

  return (
    <div className="space-y-6">
      {/* Quick Module Links */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-text-tertiary font-medium">Linked Modules:</span>
        {[
          { label: 'Dashboard Analytics', href: '/dashboard' },
          { label: 'Sales & Billing', href: '/sales' },
          { label: 'POS', href: '/pos' },
          { label: 'Inventory & Stock', href: '/inventory' },
          { label: 'Accounting', href: '/books' },
          { label: 'GST Compliance', href: '/gst' },
        ].map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-text-secondary hover:border-accent hover:text-accent transition-colors"
          >
            {link.label}
          </Link>
        ))}
      </div>

      {/* Header & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-text-primary">
            {activeGroup ? activeGroup.label : t('page_reportsTitle')}
          </h1>
          <p className="text-xs text-text-secondary mt-0.5">
            {activeGroup ? activeGroup.description : t('page_reportsSub')}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 text-text-tertiary absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reports..."
              aria-label="Search reports"
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-border bg-surface text-xs text-text-primary focus:outline-none focus:border-accent"
            />
          </div>
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-secondary text-xs font-medium text-text-primary shrink-0"
          >
            Review Summary
          </button>
        </div>
      </div>

      {/* Inventory & Stock Live Summary (shown on Inventory Reports) */}
      {activeGroupId === 'inventory' && (
        <section className="rounded-xl border border-border bg-surface p-4 shadow-subtle space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">
                Inventory &amp; Stock Summary
              </h2>
              <p className="text-xs text-text-secondary">
                Live stock levels and valuation across{' '}
                {inventorySummary ? `${inventorySummary.branchCount || 1} branch(es)` : 'all branches'}.
              </p>
            </div>
            <Link
              href="/inventory"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Open Inventory &amp; Stock →
            </Link>
          </div>

          {inventoryLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : inventoryError ? (
            <div className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs text-danger">
              {inventoryError}
            </div>
          ) : inventorySummary ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="rounded-lg border border-border/80 bg-surface-secondary/40 p-3">
                <div className="text-[11px] font-medium text-text-secondary">Total SKUs</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-text-primary">
                  {inventorySummary.totalSkus.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/40 p-3">
                <div className="text-[11px] font-medium text-text-secondary">Total Units</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-text-primary">
                  {inventorySummary.totalUnits.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/40 p-3">
                <div className="text-[11px] font-medium text-text-secondary">Stock Value</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-accent">
                  ₹{inventorySummary.totalValue.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/40 p-3">
                <div className="text-[11px] font-medium text-text-secondary">In Stock</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {inventorySummary.inStock.toLocaleString('en-IN')}
                </div>
              </div>
              <Link
                href="/reports/low-stock"
                className="rounded-lg border border-border/80 bg-surface-secondary/40 p-3 hover:border-amber-400 transition-colors"
              >
                <div className="text-[11px] font-medium text-text-secondary">Low Stock</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {inventorySummary.lowStock.toLocaleString('en-IN')}
                </div>
              </Link>
              <Link
                href="/reports/stock-summary"
                className="rounded-lg border border-border/80 bg-surface-secondary/40 p-3 hover:border-rose-400 transition-colors"
              >
                <div className="text-[11px] font-medium text-text-secondary">Out of Stock</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {inventorySummary.outOfStock.toLocaleString('en-IN')}
                </div>
              </Link>
            </div>
          ) : null}
        </section>
      )}

      {/* Recently Viewed Row */}
      {!search.trim() && !activeGroup && recentReports.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-tertiary">
            <History className="w-3.5 h-3.5 text-accent" />
            <span>Recently Viewed</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {recentReports.slice(0, 4).map((report) => (
              <ReportCard key={`recent-${report.id}`} report={report} />
            ))}
          </div>
        </section>
      )}

      {/* Grouped Sections */}
      {filteredReports.length === 0 ? (
        <div className="p-10 rounded-xl border border-dashed border-border bg-surface text-center">
          <p className="text-sm font-semibold text-text-primary">No matching reports found</p>
          <p className="text-xs text-text-secondary mt-1">Try searching for sales, stock, ledger, or GST.</p>
        </div>
      ) : (
        REPORT_GROUPS.map((group) => {
          const items = filteredReports.filter((r) => r.group === group.id);
          if (items.length === 0) return null;
          return (
            <section key={group.id} className="space-y-3">
              {!activeGroup && (
                <div>
                  <h2 className="text-sm font-bold text-text-primary">{group.label}</h2>
                  <p className="text-xs text-text-secondary">{group.description}</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {items.map((report) => (
                  <ReportCard key={report.id} report={report} />
                ))}
              </div>
            </section>
          );
        })
      )}

      {/* Review Summary Modal */}
      <Modal isOpen={reviewOpen} onClose={() => setReviewOpen(false)} title="Reports Architecture — Review Summary" maxWidth="2xl">
        <div className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-surface-secondary text-[10px] uppercase text-text-tertiary border-b border-border">
              <tr>
                <th className="text-left px-3 py-2">Report</th>
                <th className="text-left px-3 py-2">Decision</th>
                <th className="text-left px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {REPORT_REGISTRY.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium text-text-primary">{r.title}</td>
                  <td className="px-3 py-2">
                    <Badge size="sm" variant={r.decision === 'Reused' ? 'accent' : r.decision === 'Merged' ? 'warning' : 'success'}>
                      {r.decision}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-text-secondary">{r.decisionNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}

export default function ReportsHomePage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-text-secondary">Loading reports…</div>}>
      <ReportsHomeContent />
    </Suspense>
  );
}
