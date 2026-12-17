'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  Clock,
  Filter,
  Landmark,
  Package,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useBranchScope } from '@/lib/branch-context';
import { resolvePresetRange } from '@/services/reports/date-utils';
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

interface SelectOption {
  value: string;
  label: string;
  subLabel?: string;
}

interface SearchableFilterSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  icon: React.ReactNode;
  clearValue?: string;
  searchable?: boolean;
}

function SearchableFilterSelect({
  value,
  options,
  onChange,
  placeholder,
  ariaLabel,
  icon,
  clearValue,
  searchable = true,
}: SearchableFilterSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchable) {
      const id = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
    setQuery('');
  }, [open, searchable]);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subLabel && opt.subLabel.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const canClear = Boolean(clearValue !== undefined && value !== clearValue);

  return (
    <div ref={containerRef} className="relative inline-block">
      <div
        className={clsx(
          'flex h-8 items-center rounded-sm border bg-surface text-xs transition-colors',
          open
            ? 'border-accent ring-2 ring-accent/25'
            : 'border-border hover:border-text-tertiary/50',
        )}
      >
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex h-full items-center gap-1.5 pl-2.5 pr-2 text-left font-medium text-text-primary focus:outline-none"
        >
          <span className="shrink-0 text-text-tertiary">{icon}</span>
          <span className="max-w-[170px] truncate">{selected?.label || placeholder}</span>
          <ChevronDown
            className={clsx(
              'h-3.5 w-3.5 shrink-0 text-text-tertiary transition-transform duration-150',
              open && 'rotate-180',
            )}
          />
        </button>

        {canClear && (
          <button
            type="button"
            aria-label={`Clear ${ariaLabel}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(clearValue!);
              setOpen(false);
            }}
            className="flex h-full items-center border-l border-border/70 px-1.5 text-text-tertiary hover:text-text-primary"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 z-40 mt-1.5 w-64 rounded-md border border-border bg-surface shadow-modal">
          {searchable && (
            <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search..."
                className="w-full bg-transparent text-xs text-text-primary placeholder:text-text-tertiary focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-text-tertiary hover:text-text-primary"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          <div className="max-h-56 overflow-y-auto p-1">
            {filteredOptions.length === 0 ? (
              <p className="px-2.5 py-3 text-center text-[11px] text-text-tertiary">
                No matching options
              </p>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={clsx(
                      'flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-accent-subtle font-medium text-accent'
                        : 'text-text-primary hover:bg-surface-secondary',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{opt.label}</p>
                      {opt.subLabel && (
                        <p className="truncate font-mono text-[10px] text-text-tertiary">
                          {opt.subLabel}
                        </p>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-accent" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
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

  const { user, activeBusiness } = useAuth();
  const {
    isHeadOffice,
    branches: scopedBranches,
    setSelectedBranchId,
  } = useBranchScope();
  const lockedBranchId = !isHeadOffice
    ? activeBusiness?.branchId || user?.branchId || branches[0]?.id || ''
    : undefined;
  const lockedBranchName =
    activeBusiness?.branchName ||
    branches.find((b) => b.id === lockedBranchId)?.name ||
    'Assigned Branch';

  const defaultPeriod: PeriodGranularity =
    reportId === 'purchase-summary' ? 'MONTHLY' : 'DAILY';

  const isModified = useMemo(() => {
    if (filters.preset !== 'THIS_FY') return true;
    const defaultBranchId = isHeadOffice ? 'ALL' : lockedBranchId || 'ALL';
    if (filters.branchId !== defaultBranchId) return true;
    if (showPeriod && (filters.period || 'DAILY') !== defaultPeriod) return true;
    if (showTopBottom && (filters.topBottom || 'ALL') !== 'ALL') return true;
    if (showAccount && (filters.accountId || 'acc-4000') !== 'acc-4000') return true;
    if (showBankAccount && (filters.bankAccountId || 'acc-1015') !== 'acc-1015') return true;
    if (showProduct && (filters.productId || 'ALL') !== 'ALL') return true;
    if (showValuation && (filters.valuationMethod || 'AVERAGE') !== 'AVERAGE') return true;
    if (showDeadStockDays && (filters.deadStockDays || 60) !== 60) return true;
    return false;
  }, [
    filters,
    showPeriod,
    defaultPeriod,
    showTopBottom,
    showAccount,
    showBankAccount,
    showProduct,
    showValuation,
    showDeadStockDays,
  ]);

  const handleReset = () => {
    const range = resolvePresetRange('THIS_FY');
    onChange({
      preset: 'THIS_FY',
      ...range,
      branchId: !isHeadOffice && lockedBranchId ? lockedBranchId : 'ALL',
      period: defaultPeriod,
      topBottom: 'ALL',
      accountId: accounts[0]?.id || 'acc-4000',
      bankAccountId: bankAccounts[0]?.id || 'acc-1015',
      productId: 'ALL',
      valuationMethod: 'AVERAGE',
      deadStockDays: 60,
    });
  };

  const branchOptions: SelectOption[] = useMemo(() => {
    const visibleBranches = isHeadOffice && scopedBranches.length > 0 ? scopedBranches : branches;
    return [
      { value: 'ALL', label: 'All Branches' },
      ...visibleBranches.map((b) => ({ value: b.id, label: b.name, subLabel: b.code })),
    ];
  }, [isHeadOffice, scopedBranches, branches]);

  const productOptions: SelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: 'All Products' },
      ...products.map((p) => ({ value: p.id, label: p.name, subLabel: p.sku })),
    ],
    [products],
  );

  const accountOptions: SelectOption[] = useMemo(
    () => accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
    [accounts],
  );

  const bankOptions: SelectOption[] = useMemo(
    () => bankAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
    [bankAccounts],
  );

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      {isHeadOffice ? (
        <SearchableFilterSelect
          value={filters.branchId}
          options={branchOptions}
          onChange={(branchId) => {
            if (isHeadOffice) setSelectedBranchId(branchId);
            onChange({ ...filters, branchId });
          }}
          placeholder="All Branches"
          ariaLabel="Branch filter"
          icon={<Building2 className="h-3.5 w-3.5" />}
          clearValue="ALL"
          searchable={branchOptions.length > 5}
        />
      ) : (
        <div
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-secondary/60 px-3 text-xs font-medium text-text-primary"
          title={`Branch: ${lockedBranchName}`}
        >
          <Building2 className="h-3.5 w-3.5 text-text-secondary" />
          <span>{lockedBranchName}</span>
        </div>
      )}

      {reportId !== 'stock-summary' && (
        <DateRangePicker
          preset={filters.preset}
          from={filters.from}
          to={filters.to}
          onChange={(r) => {
            const nextPeriod: PeriodGranularity =
              r.preset === 'THIS_FY' || r.preset === 'LAST_FY'
                ? 'MONTHLY'
                : 'DAILY';
            onChange({ ...filters, ...r, ...(showPeriod ? { period: nextPeriod } : {}) });
          }}
        />
      )}

      {showTopBottom && (
        <SearchableFilterSelect
          value={filters.topBottom || 'ALL'}
          options={[
            { value: 'ALL', label: 'All Products' },
            { value: 'TOP_5', label: 'Top 5' },
            { value: 'TOP_10', label: 'Top 10' },
            { value: 'BOTTOM_5', label: 'Bottom 5' },
          ]}
          onChange={(v) => onChange({ ...filters, topBottom: v as ReportFilterState['topBottom'] })}
          placeholder="All Products"
          ariaLabel="Rank filter"
          icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
          clearValue="ALL"
          searchable={false}
        />
      )}

      {showAccount && (
        <SearchableFilterSelect
          value={filters.accountId || 'acc-4000'}
          options={accountOptions}
          onChange={(accountId) => onChange({ ...filters, accountId })}
          placeholder="Select Account"
          ariaLabel="Select account"
          icon={<BookOpen className="h-3.5 w-3.5" />}
          searchable
        />
      )}

      {showBankAccount && (
        <SearchableFilterSelect
          value={filters.bankAccountId || 'acc-1015'}
          options={bankOptions}
          onChange={(bankAccountId) => onChange({ ...filters, bankAccountId })}
          placeholder="Select Bank Account"
          ariaLabel="Select bank account"
          icon={<Landmark className="h-3.5 w-3.5" />}
          searchable
        />
      )}

      {showProduct && (
        <SearchableFilterSelect
          value={filters.productId || 'ALL'}
          options={productOptions}
          onChange={(productId) => onChange({ ...filters, productId })}
          placeholder="All Products"
          ariaLabel="Select product"
          icon={<Package className="h-3.5 w-3.5" />}
          clearValue="ALL"
          searchable
        />
      )}

      {showValuation && (
        <div
          role="group"
          aria-label="Valuation method"
          className="inline-flex h-8 items-center rounded-sm border border-border bg-surface-secondary p-0.5 text-xs"
        >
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
              className={clsx(
                'h-7 rounded-[4px] px-2.5 font-medium transition-colors',
                (filters.valuationMethod || 'AVERAGE') === m.id
                  ? 'bg-surface text-text-primary shadow-subtle'
                  : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      {showDeadStockDays && (
        <SearchableFilterSelect
          value={String(filters.deadStockDays || 60)}
          options={[
            { value: '30', label: 'No sales in 30+ days' },
            { value: '60', label: 'No sales in 60+ days' },
            { value: '90', label: 'No sales in 90+ days' },
            { value: '180', label: 'No sales in 180+ days' },
          ]}
          onChange={(v) =>
            onChange({ ...filters, deadStockDays: Number(v) as ReportFilterState['deadStockDays'] })
          }
          placeholder="No sales in 60+ days"
          ariaLabel="Dead stock days"
          icon={<Clock className="h-3.5 w-3.5" />}
          clearValue="60"
          searchable={false}
        />
      )}
    </div>
  );

  return (
    <>
      {/* Desktop / Tablet compact horizontal filter toolbar */}
      <div className="hidden md:flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2 shadow-subtle print:hidden">
        <div className="min-w-0 flex-1">{controls}</div>

        <button
          type="button"
          onClick={handleReset}
          disabled={!isModified}
          title="Reset filters to default"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm border border-border bg-surface-secondary px-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-surface hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-45"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Mobile filter drawer trigger */}
      <div className="md:hidden print:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-border bg-surface px-3 text-xs font-medium text-text-primary shadow-subtle"
          >
            <Filter className="h-3.5 w-3.5 text-accent" />
            <span>Filters</span>
            {reportId !== 'stock-summary' && (
              <span className="font-mono text-[11px] text-text-secondary">
                ({filters.from} → {filters.to})
              </span>
            )}
          </button>

          {isModified && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center gap-1 rounded-sm border border-border bg-surface-secondary px-2.5 text-xs font-medium text-text-secondary"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {drawerOpen && (
          <div className="fixed inset-0 z-[var(--z-modal)] flex justify-end overscroll-contain bg-black/50">
            <div className="flex h-full w-80 max-w-[90vw] flex-col gap-4 overflow-y-auto bg-surface p-4 shadow-modal">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="text-sm font-semibold text-text-primary">Report Filters</span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close filters"
                  className="rounded-sm p-1 text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {controls}
              <div className="mt-auto flex items-center gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={!isModified}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-sm border border-border bg-surface-secondary text-xs font-medium text-text-primary disabled:opacity-45"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="h-9 flex-1 rounded-sm bg-accent text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  Apply Filters
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
