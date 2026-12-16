'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { resolvePresetRange } from '@/services/reports/date-utils';
import { REPORT_REGISTRY } from '@/services/reports/report-registry';
import { ReportsService } from '@/services/reports/reports.service';
import { ReportDataset, setReportDataset } from '@/services/reports/live-dataset';
import { getPosStockProducts } from '@/services/reports/pos-stock-data';
import { ReportFilterState, ReportResult } from '@/services/reports/types';
import { ReportLayout } from '@/components/reports/ReportLayout';

const RECENT_STORAGE_KEY = 'nirvagam_recent_reports_v1';

export default function DynamicReportPage() {
  const params = useParams<{ reportId: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, activeBusiness } = useAuth();
  const isHeadOffice = Boolean(user?.isHeadOffice);
  const lockedBranchId = !isHeadOffice ? activeBusiness?.branchId || user?.branchId || '' : undefined;
  const reportId = params?.reportId || 'sales-summary';

  const meta = useMemo(
    () => REPORT_REGISTRY.find((r) => r.id === reportId) || null,
    [reportId],
  );

  const [filters, setFilters] = useState<ReportFilterState>(() => {
    const presetParam = searchParams.get('preset') as ReportFilterState['preset'] | null;
    const preset = presetParam || 'THIS_FY';
    const range = resolvePresetRange(preset);
    const from = searchParams.get('from') || range.from;
    const to = searchParams.get('to') || range.to;
    const periodParam = searchParams.get('period') as ReportFilterState['period'] | null;
    const topBottomParam = searchParams.get('topBottom') as ReportFilterState['topBottom'] | null;
    const valuationParam = searchParams.get('valuationMethod') as ReportFilterState['valuationMethod'] | null;
    const deadDaysRaw = Number(searchParams.get('deadStockDays') || 60);
    const deadStockDays: ReportFilterState['deadStockDays'] =
      deadDaysRaw === 30 || deadDaysRaw === 60 || deadDaysRaw === 90 || deadDaysRaw === 180
        ? deadDaysRaw
        : 60;
    return {
      preset,
      from,
      to,
      branchId: searchParams.get('branchId') || 'ALL',
      period: periodParam || (reportId === 'purchase-summary' ? 'MONTHLY' : 'DAILY'),
      topBottom: topBottomParam || 'ALL',
      accountId: searchParams.get('accountId') || '',
      bankAccountId: searchParams.get('bankAccountId') || '',
      productId: searchParams.get('productId') || 'ALL',
      valuationMethod: valuationParam || 'AVERAGE',
      deadStockDays,
    };
  });

  useEffect(() => {
    if (!isHeadOffice && lockedBranchId && filters.branchId !== lockedBranchId) {
      setFilters((current) => ({
        ...current,
        branchId: lockedBranchId,
        allowedBranchIds: [lockedBranchId],
      }));
    }
  }, [isHeadOffice, lockedBranchId, filters.branchId]);

  useEffect(() => {
    const next = new URLSearchParams();
    next.set('preset', filters.preset);
    next.set('from', filters.from);
    next.set('to', filters.to);
    if (filters.branchId && filters.branchId !== 'ALL') next.set('branchId', filters.branchId);
    if (filters.period) next.set('period', filters.period);
    if (filters.topBottom && filters.topBottom !== 'ALL') next.set('topBottom', filters.topBottom);
    if (filters.accountId) next.set('accountId', filters.accountId);
    if (filters.bankAccountId) next.set('bankAccountId', filters.bankAccountId);
    if (filters.productId && filters.productId !== 'ALL') next.set('productId', filters.productId);
    if (filters.valuationMethod && filters.valuationMethod !== 'AVERAGE') {
      next.set('valuationMethod', filters.valuationMethod);
    }
    if (filters.deadStockDays && filters.deadStockDays !== 60) {
      next.set('deadStockDays', String(filters.deadStockDays));
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [filters, pathname, router]);

  const [result, setResult] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastGenerated, setLastGenerated] = useState('');
  const [dataMeta, setDataMeta] = useState<ReturnType<typeof ReportsService.getMeta>>(() => ({
    branches: [],
    accounts: [],
    bankAccounts: [],
    products: [],
  }));
  const [datasetVersion, setDatasetVersion] = useState(0);
  const [datasetLoading, setDatasetLoading] = useState(true);
  const [datasetError, setDatasetError] = useState('');

  const loadDataset = useCallback(async () => {
    setDatasetLoading(true);
    setDatasetError('');
    try {
      let dataset = await apiFetch<ReportDataset>('/reports/dataset');
      if (reportId === 'stock-summary') {
        const [products, branches] = await Promise.all([
          getPosStockProducts(),
          apiFetch<Array<{ id: string; name: string; code: string }>>(
            '/products/inventory/branches',
          ),
        ]);
        dataset = {
          ...dataset,
          products,
          branches: branches.map((branch) => ({ ...branch, warehouseName: '' })),
        };
      }
      setReportDataset(dataset, filters.branchId || 'ALL');
      const nextMeta = ReportsService.getMeta();
      setDataMeta(nextMeta);
      setFilters((current) => ({
        ...current,
        accountId: nextMeta.accounts.some((account) => account.id === current.accountId)
          ? current.accountId
          : nextMeta.accounts.find((account) => account.group === 'INCOME')?.id || '',
        bankAccountId: nextMeta.bankAccounts.some((account) => account.id === current.bankAccountId)
          ? current.bankAccountId
          : nextMeta.bankAccounts[0]?.id || '',
      }));
      setDatasetVersion((version) => version + 1);
    } catch (error) {
      setDatasetError(error instanceof Error ? error.message : 'Unable to load report data.');
    } finally {
      setDatasetLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    void loadDataset();
  }, [loadDataset, reportId]);

  // Track recently viewed reports
  useEffect(() => {
    if (!meta) return;
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      const prev: string[] = raw ? JSON.parse(raw) : [];
      const next = [meta.id, ...prev.filter((id) => id !== meta.id)].slice(0, 6);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }, [meta]);

  const loadReport = useCallback(() => {
    if (!meta || datasetVersion === 0) return;
    setLoading(true);
    const timer = setTimeout(() => {
      const scopedFilters: ReportFilterState =
        !isHeadOffice && lockedBranchId
          ? { ...filters, branchId: lockedBranchId, allowedBranchIds: [lockedBranchId] }
          : filters;
      const nextResult = ReportsService.runReport(meta.id, scopedFilters);
      setResult(nextResult);
      setLastGenerated(new Date().toLocaleString());
      setLoading(false);
    }, 120);
    return () => clearTimeout(timer);
  }, [meta, filters, datasetVersion, isHeadOffice, lockedBranchId]);

  useEffect(() => {
    return loadReport();
  }, [loadReport]);

  if (!meta) {
    return (
      <div className="p-8 rounded-xl border border-border bg-surface text-center space-y-3">
        <h1 className="text-base font-bold text-text-primary">Report Not Found</h1>
        <p className="text-xs text-text-secondary">
          The requested report &quot;{reportId}&quot; does not exist.
        </p>
        <Link
          href="/reports"
          className="inline-flex h-9 px-4 items-center rounded-lg bg-accent text-white text-xs font-semibold"
        >
          Back to Reports Home
        </Link>
      </div>
    );
  }

  if (datasetError) {
    return (
      <div className="p-8 rounded-xl border border-border bg-surface text-center space-y-3">
        <h1 className="text-base font-bold text-text-primary">Unable to load report data</h1>
        <p className="text-xs text-text-secondary">{datasetError}</p>
        <button
          type="button"
          onClick={() => void loadDataset()}
          className="inline-flex h-9 px-4 items-center rounded-lg bg-accent text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <ReportLayout
      meta={meta}
      result={result}
      loading={loading || datasetLoading}
      lastGenerated={lastGenerated}
      filters={filters}
      onFilterChange={setFilters}
      onRefresh={() => void loadDataset()}
      branches={dataMeta.branches}
      accounts={dataMeta.accounts}
      bankAccounts={dataMeta.bankAccounts}
      products={dataMeta.products}
    />
  );
}
