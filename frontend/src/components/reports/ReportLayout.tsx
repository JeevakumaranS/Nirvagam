'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, ExternalLink, Printer, RefreshCw, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AccountRecord,
  BranchRecord,
  ProductRecord,
  ReportDefinition,
  ReportFilterState,
  ReportResult,
  SourceDocumentDetail,
} from '@/services/reports/types';
import { REPORT_GROUPS } from '@/services/reports/report-registry';
import { ReportsService } from '@/services/reports/reports.service';
import { FilterBar } from './FilterBar';
import { SummaryCards } from './SummaryCards';
import { ChartWidget } from './ChartWidget';
import { AgeingTable } from './AgeingTable';
import { ReportTable } from './ReportTable';
import { ExportMenu } from './ExportMenu';
import { SourceDocumentModal } from './SourceDocumentModal';

interface ReportLayoutProps {
  meta: ReportDefinition;
  result: ReportResult | null;
  loading: boolean;
  lastGenerated: string;
  filters: ReportFilterState;
  onFilterChange: (next: ReportFilterState) => void;
  onRefresh: () => void;
  branches: BranchRecord[];
  accounts: AccountRecord[];
  bankAccounts: AccountRecord[];
  products: ProductRecord[];
}

export function ReportLayout({
  meta,
  result,
  loading,
  lastGenerated,
  filters,
  onFilterChange,
  onRefresh,
  branches,
  accounts,
  bankAccounts,
  products,
}: ReportLayoutProps) {
  const [sourceDoc, setSourceDoc] = useState<SourceDocumentDetail | null>(null);
  const groupLabel = REPORT_GROUPS.find((g) => g.id === meta.group)?.label || 'Reports';
  const branchName =
    filters.branchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === filters.branchId)?.name || 'Branch';

  return (
    <div className="space-y-4 report-printable">
      {/* Print-only Header */}
      <div className="hidden print:block border-b border-gray-400 pb-3 mb-3">
        <div className="text-lg font-bold">Nirvagam Business Suite</div>
        <div className="text-sm font-semibold">{result?.title || meta.title}</div>
        <div className="text-xs text-gray-600">
          Branch: {branchName} • Period: {filters.from} to {filters.to} • Generated: {lastGenerated}
        </div>
      </div>

      {/* Breadcrumbs + Title + Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-text-tertiary print:hidden">
            <Link href="/reports" className="hover:text-accent">Reports</Link>
            <ChevronRight className="w-3.5 h-3.5" />
            <span>{groupLabel}</span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-text-primary font-medium">{meta.title}</span>
          </nav>
          <div className="flex items-center gap-2.5 mt-1 flex-wrap">
            <h1 className="text-lg font-bold text-text-primary">{result?.title || meta.title}</h1>
            {meta.sourceLink && (
              <Link
                href={meta.sourceLink}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline print:hidden"
              >
                <span>Open Module</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            )}
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            {result?.subtitle || meta.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {meta.id === 'low-stock' && (
            <Link
              href="/purchases"
              className="h-9 px-3 rounded-lg bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-accent-hover"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Create Purchase Order</span>
            </Link>
          )}
          <Button size="sm" variant="secondary" onClick={onRefresh} icon={<RefreshCw className="w-3.5 h-3.5" />}>
            Refresh
          </Button>
          {result && (
            <ExportMenu
              filename={`${meta.id}-${filters.from}-to-${filters.to}`}
              title={result.title}
              columns={result.columns}
              rows={result.rows}
            />
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => window.print()}
            icon={<Printer className="w-3.5 h-3.5" />}
          >
            Print
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="print:hidden">
        <FilterBar
          reportId={meta.id}
          filters={filters}
          onChange={onFilterChange}
          branches={branches}
          accounts={accounts}
          bankAccounts={bankAccounts}
          products={products}
        />
      </div>

      {loading || !result ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : (
        <>
          <SummaryCards cards={result.summaryCards} />

          {result.ageingRows && result.ageingRows.length > 0 && (
            <AgeingTable rows={result.ageingRows} />
          )}

          {result.chart && (
            <ChartWidget
              title={result.chart.title}
              type={result.chart.type}
              data={result.chart.data}
            />
          )}

          <ReportTable
            columns={result.columns}
            rows={result.rows}
            totalsRow={result.totalsRow}
            emptyMessage={result.emptyMessage}
            emptyHint={result.emptyHint}
            onClickSourceDoc={(docNumber) => {
              const detail = ReportsService.getSourceDocument(docNumber);
              if (detail) setSourceDoc(detail);
            }}
          />

          <div className="text-[11px] font-mono text-text-tertiary text-right">
            Last generated: {lastGenerated}
          </div>
        </>
      )}

      <SourceDocumentModal doc={sourceDoc} onClose={() => setSourceDoc(null)} />
    </div>
  );
}
