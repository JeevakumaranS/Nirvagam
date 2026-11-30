'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { resolvePresetRange } from '@/services/reports/date-utils';
import { REPORT_REGISTRY } from '@/services/reports/report-registry';
import { ReportsService } from '@/services/reports/reports.service';
import { ReportFilterState, ReportResult } from '@/services/reports/types';
import { ReportLayout } from '@/components/reports/ReportLayout';

const RECENT_STORAGE_KEY = 'nirvagam_recent_reports_v1';

export default function DynamicReportPage() {
  const params = useParams<{ reportId: string }>();
  const reportId = params?.reportId || 'sales-summary';

  const meta = useMemo(
    () => REPORT_REGISTRY.find((r) => r.id === reportId) || null,
    [reportId],
  );

  const [filters, setFilters] = useState<ReportFilterState>(() => {
    const range = resolvePresetRange('THIS_FY');
    return {
      preset: 'THIS_FY',
      ...range,
      branchId: 'ALL',
      period: reportId === 'purchase-summary' ? 'MONTHLY' : 'DAILY',
      topBottom: 'ALL',
      accountId: 'acc-4000',
      bankAccountId: 'acc-1015',
      productId: 'ALL',
      valuationMethod: 'AVERAGE',
      deadStockDays: 60,
    };
  });

  const [result, setResult] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastGenerated, setLastGenerated] = useState('');

  const dataMeta = useMemo(() => ReportsService.getMeta(), []);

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
    if (!meta) return;
    setLoading(true);
    const timer = setTimeout(() => {
      const nextResult = ReportsService.runReport(meta.id, filters);
      setResult(nextResult);
      setLastGenerated(new Date().toLocaleString());
      setLoading(false);
    }, 120);
    return () => clearTimeout(timer);
  }, [meta, filters]);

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

  return (
    <ReportLayout
      meta={meta}
      result={result}
      loading={loading}
      lastGenerated={lastGenerated}
      filters={filters}
      onFilterChange={setFilters}
      onRefresh={loadReport}
      branches={dataMeta.branches}
      accounts={dataMeta.accounts}
      bankAccounts={dataMeta.bankAccounts}
      products={dataMeta.products}
    />
  );
}
