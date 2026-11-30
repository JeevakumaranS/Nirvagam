'use client';

import React, { useState } from 'react';
import { Filter, X } from 'lucide-react';
import {
  AccountRecord,
  BranchRecord,
  PeriodGranularity,
  ProductRecord,
  ReportFilterState,
} from '@/services/reports/types';
import { DateRangePicker } from './DateRangePicker';

interface FilterBarProps {
  reportId: string;
  filters: ReportFilterState;
  onChange: (next: ReportFilterState) => void;
  branches: BranchRecord[];
  accounts: AccountRecord[];
  bankAccounts: AccountRecord[];
  products: ProductRecord[];
}

export function FilterBar({
  reportId,
  filters,
  onChange,
  branches,
  accounts,
  bankAccounts,
  products,
}: FilterBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const showPeriod = reportId === 'sales-summary' || reportId === 'purchase-summary';
  const showTopBottom = reportId === 'product-sales';
  const showAccount = reportId === 'general-ledger';
  const showBankAccount = reportId === 'bank-book';
  const showProduct = reportId === 'stock-movement';
  const showValuation = reportId === 'stock-valuation';
  const showDeadStockDays = reportId === 'dead-stock';

  const controls = (
    <div className="flex flex-wrap items-center gap-2.5">
      <DateRangePicker
        preset={filters.preset}
        from={filters.from}
        to={filters.to}
        onChange={(r) => onChange({ ...filters, ...r })}
      />

      <select
        value={filters.branchId}
        aria-label="Branch filter"
        onChange={(e) => onChange({ ...filters, branchId: e.target.value })}
        className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary focus:outline-none focus:border-accent"
      >
        <option value="ALL">All Branches</option>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>

      {showPeriod && (
        <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
          {(['DAILY', 'MONTHLY', 'YEARLY'] as PeriodGranularity[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange({ ...filters, period: p })}
              className={`px-2.5 h-8 rounded-md text-xs font-medium transition-colors ${
                (filters.period || 'DAILY') === p
                  ? 'bg-accent text-white'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {p[0] + p.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      )}

      {showTopBottom && (
        <select
          value={filters.topBottom || 'ALL'}
          aria-label="Rank filter"
          onChange={(e) => onChange({ ...filters, topBottom: e.target.value as any })}
          className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary"
        >
          <option value="ALL">All Products</option>
          <option value="TOP_5">Top 5</option>
          <option value="TOP_10">Top 10</option>
          <option value="BOTTOM_5">Bottom 5</option>
        </select>
      )}

      {showAccount && (
        <select
          value={filters.accountId || 'acc-4000'}
          aria-label="Select account"
          onChange={(e) => onChange({ ...filters, accountId: e.target.value })}
          className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} - {a.name}
            </option>
          ))}
        </select>
      )}

      {showBankAccount && (
        <select
          value={filters.bankAccountId || 'acc-1015'}
          aria-label="Select bank account"
          onChange={(e) => onChange({ ...filters, bankAccountId: e.target.value })}
          className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary"
        >
          {bankAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} - {a.name}
            </option>
          ))}
        </select>
      )}

      {showProduct && (
        <select
          value={filters.productId || 'ALL'}
          aria-label="Select product"
          onChange={(e) => onChange({ ...filters, productId: e.target.value })}
          className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary"
        >
          <option value="ALL">All Products</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}

      {showValuation && (
        <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
          {(
            [
              { id: 'AVERAGE', label: 'Average Cost' },
              { id: 'LATEST', label: 'Latest Cost' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ ...filters, valuationMethod: m.id })}
              className={`px-2.5 h-8 rounded-md text-xs font-medium transition-colors ${
                (filters.valuationMethod || 'AVERAGE') === m.id
                  ? 'bg-accent text-white'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      {showDeadStockDays && (
        <select
          value={filters.deadStockDays || 60}
          aria-label="Dead stock days"
          onChange={(e) => onChange({ ...filters, deadStockDays: Number(e.target.value) as any })}
          className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary"
        >
          <option value={30}>No sales in 30+ days</option>
          <option value={60}>No sales in 60+ days</option>
          <option value={90}>No sales in 90+ days</option>
          <option value={180}>No sales in 180+ days</option>
        </select>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop / Tablet inline filter bar */}
      <div className="hidden md:block p-3 rounded-xl border border-border bg-surface-secondary/50">
        {controls}
      </div>

      {/* Mobile filter drawer trigger */}
      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="h-10 px-3.5 rounded-xl border border-border bg-surface text-xs font-semibold text-text-primary flex items-center gap-2"
        >
          <Filter className="w-4 h-4 text-accent" />
          <span>Filters ({filters.from} → {filters.to})</span>
        </button>

        {drawerOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
            <div className="w-80 max-w-[90vw] h-full bg-surface p-4 flex flex-col gap-4 shadow-2xl overflow-y-auto">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-sm font-bold text-text-primary">Report Filters</span>
                <button type="button" onClick={() => setDrawerOpen(false)} className="p-1 text-text-secondary">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {controls}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="mt-auto h-10 rounded-xl bg-accent text-white text-xs font-semibold"
              >
                Apply Filters
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
