'use client';

import React, { useState } from 'react';
import { clsx } from 'clsx';
import { Trash2 } from 'lucide-react';
import { SearchableSelect } from '@/components/ui/searchable-select';

export const INVOICE_ITEM_GRID_STYLE: React.CSSProperties = {
  gridTemplateColumns: 'minmax(0,1fr) 80px 100px 110px 90px 110px 36px',
};

export interface InvoiceLineItem {
  variantId?: string;
  itemName: string;
  unit: string;
  quantity: string;
  unitRate: string;
  taxRate: string;
  isTaxInclusive?: boolean;
  description?: string;
  purchaseOrderItemId?: string;
  grnItemId?: string;
}

export interface VariantOption {
  id: string;
  name: string;
  sublabel: string;
  label: string;
  sku?: string;
  barcode?: string;
  stockQty?: number;
  purchasePrice: number;
  taxRate: number;
  isTaxInclusive: boolean;
  unit: string;
}

export interface LastPurchaseInfo {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  found?: boolean;
  fromSelectedSupplier?: boolean;
  rate?: number;
  date?: string;
  supplierName?: string;
  quantity?: number;
  unit?: string;
  gstRate?: number;
  billNumber?: string;
}

interface LineItemRowProps {
  index: number;
  line: InvoiceLineItem;
  variants: VariantOption[];
  units: any[];
  taxRates: any[];
  defaultTaxRate: string;
  lastPurchase?: LastPurchaseInfo;
  canCreateProduct?: boolean;
  readOnly?: boolean;
  canDelete?: boolean;
  isLastRow?: boolean;
  errorMessage?: string | null;
  submitAttempted?: boolean;
  onChange: (updated: InvoiceLineItem) => void;
  onRemove: () => void;
  onAddNextRow?: () => void;
  onAddNewItem?: (searchText: string) => void;
}

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function LineItemRow({
  index,
  line,
  variants,
  units,
  taxRates,
  defaultTaxRate,
  lastPurchase,
  canCreateProduct = true,
  readOnly = false,
  canDelete = true,
  isLastRow = false,
  errorMessage,
  submitAttempted = false,
  onChange,
  onRemove,
  onAddNextRow,
  onAddNewItem,
}: LineItemRowProps) {
  const [touched, setTouched] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const qty = Number(line.quantity || 0);
  const rate = Number(line.unitRate || 0);
  const lineAmount = Number.isFinite(qty * rate) ? qty * rate : 0;

  const itemOptions = variants.map((v) => ({
    value: v.id,
    label: v.name,
    sublabel: v.sublabel,
    keywords: `${v.label} ${v.sublabel} ${v.sku || ''} ${v.barcode || ''}`,
  }));

  const unitOptions = units.map((u: any) => ({
    value: u.symbol,
    label: u.symbol,
    sublabel: u.name,
  }));

  const hasCurrentRate = taxRates.some((r) => String(r.rate) === line.taxRate);
  const gstOptions = [
    ...(!taxRates.length
      ? [
          { value: line.taxRate, label: `${line.taxRate}%` },
          ...(line.taxRate !== '0' ? [{ value: '0', label: '0%' }] : []),
        ]
      : !hasCurrentRate && line.taxRate
        ? [{ value: line.taxRate, label: `${line.taxRate}%` }]
        : []),
    ...taxRates.map((r: any) => ({
      value: String(r.rate),
      label: `${Number(r.rate)}%`,
      sublabel: r.name,
    })),
  ];

  const handleItemChange = (val: string) => {
    const matched = variants.find((v) => v.id === val || v.label === val || v.name === val);
    onChange({
      ...line,
      itemName: matched ? matched.label : val,
      variantId: matched ? matched.id : undefined,
      unit: matched?.unit || line.unit,
      unitRate:
        !line.unitRate && matched && matched.purchasePrice > 0
          ? String(matched.purchasePrice)
          : line.unitRate,
      taxRate: matched
        ? taxRates.some((r) => String(r.rate) === String(matched.taxRate))
          ? String(matched.taxRate)
          : defaultTaxRate
        : line.taxRate,
      isTaxInclusive: matched ? matched.isTaxInclusive : line.isTaxInclusive,
    });
  };

  const handleLastFieldKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && isLastRow && !readOnly && onAddNextRow) {
      e.preventDefault();
      onAddNextRow();
    }
  };

  // Compute inline blur error only when user touched/left the row or attempted submit
  let inlineError = errorMessage || null;
  if (!inlineError && (touched || submitAttempted) && !readOnly) {
    const hasAnyInput = Boolean(line.itemName.trim() || line.quantity || line.unitRate);
    if (hasAnyInput || submitAttempted) {
      if (!line.itemName.trim()) inlineError = 'Select an item';
      else if (qty <= 0) inlineError = 'Enter a quantity';
      else if (rate <= 0) inlineError = 'Enter a rate';
    }
  }

  const invalid = Boolean(inlineError);
  const addLabel = searchQuery.trim()
    ? `Add "${searchQuery.trim()}" as new product`
    : 'Add new product';

  const footerAction =
    onAddNewItem && !readOnly
      ? canCreateProduct
        ? {
            label: addLabel,
            onClick: () => onAddNewItem(searchQuery.trim()),
          }
        : {
            label: "You don't have permission to add products",
            onClick: () => undefined,
          }
      : undefined;

  const renderLastPurchaseHint = () => {
    if (!line.variantId) return null;
    if (!lastPurchase || lastPurchase.status === 'loading') {
      return (
        <div
          aria-label="Loading last purchase price"
          className="mt-1.5 ml-auto h-3 w-24 animate-pulse rounded bg-surface-secondary"
        />
      );
    }
    if (lastPurchase.status === 'error') {
      return (
        <p
          title="Last price unavailable"
          className="mt-1 truncate text-right text-xs leading-4 text-text-tertiary"
        >
          Last price unavailable
        </p>
      );
    }
    if (!lastPurchase.found) {
      return (
        <p
          title="No previous purchase"
          className="mt-1 truncate text-right text-xs leading-4 text-text-tertiary"
        >
          No previous purchase
        </p>
      );
    }

    const lastRate = Number(lastPurchase.rate || 0);
    const diffPct =
      lastRate > 0 && rate > 0
        ? ((rate - lastRate) / lastRate) * 100
        : 0;
    const showDiff = Math.abs(diffPct) >= 0.05 && rate > 0;
    const tooltip = [
      `Rate: ${formatInr(lastRate)} / ${lastPurchase.unit || line.unit || 'PCS'}`,
      lastPurchase.quantity ? `Qty: ${lastPurchase.quantity} ${lastPurchase.unit || ''}`.trim() : '',
      lastPurchase.date ? `Date: ${formatShortDate(lastPurchase.date)}` : '',
      lastPurchase.supplierName ? `Supplier: ${lastPurchase.supplierName}` : '',
      lastPurchase.gstRate !== undefined ? `GST: ${lastPurchase.gstRate}%` : '',
      lastPurchase.billNumber ? `Bill: ${lastPurchase.billNumber}` : '',
      lastPurchase.fromSelectedSupplier ? '(Same supplier)' : '(Latest across suppliers)',
    ]
      .filter(Boolean)
      .join(' · ');

    const summaryText = `Last: ${formatInr(lastRate)} / ${lastPurchase.unit || line.unit || 'PCS'}${lastPurchase.date ? ` · ${formatShortDate(lastPurchase.date)}` : ''}${lastPurchase.supplierName ? ` · ${lastPurchase.supplierName}` : ''}`;

    return (
      <div
        title={tooltip}
        className="mt-1 space-y-0.5 text-right text-xs leading-4 text-text-tertiary"
      >
        <p className="truncate">{summaryText}</p>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {!readOnly && (
            <button
              type="button"
              onClick={() => onChange({ ...line, unitRate: String(lastRate) })}
              className="font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent rounded"
            >
              Use {formatInr(lastRate)}
            </button>
          )}
          {showDiff && (
            <span
              className={clsx(
                'font-medium tabular-nums',
                diffPct < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-danger',
              )}
            >
              {diffPct < 0 ? '▼' : '▲'} {Math.abs(diffPct).toFixed(1)}% vs last
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={clsx(
        'rounded-lg transition-colors',
        invalid && 'ring-1 ring-danger bg-danger/5',
      )}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setTouched(true);
        }
      }}
    >
      {/* Desktop Grid Row */}
      <div
        style={INVOICE_ITEM_GRID_STYLE}
        className="hidden xl:grid xl:items-start xl:gap-3 px-3 py-2.5"
      >
        <div className="min-w-0">
          <SearchableSelect
            id={`purchase-item-select-${index}`}
            aria-label={`Item ${index + 1}`}
            value={line.variantId || line.itemName}
            disabled={readOnly}
            allowCustom
            customLabelPrefix="Others"
            placeholder="Select or type item..."
            searchPlaceholder="Search item, SKU, barcode..."
            emptyMessage="No matching items"
            onSearchChange={setSearchQuery}
            onChange={handleItemChange}
            options={itemOptions}
            footerAction={footerAction}
            className={clsx(
              '!min-h-10 !h-10 !px-3 text-sm rounded-lg',
              invalid && !line.itemName && 'border-danger',
            )}
          />
        </div>
        <div className="min-w-0">
          <input
            id={`purchase-item-qty-${index}`}
            type="text"
            inputMode="decimal"
            aria-label={`Quantity for row ${index + 1}`}
            placeholder="0"
            value={line.quantity}
            readOnly={readOnly}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onChange({ ...line, quantity: sanitizeDecimalInput(e.target.value) })}
            className={clsx(
              'w-full h-10 px-2.5 rounded-lg border bg-surface text-right text-sm font-mono tabular-nums text-text-primary placeholder:text-slate-400 dark:placeholder:text-slate-500',
              'focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent',
              invalid && qty <= 0 ? 'border-danger' : 'border-border',
            )}
          />
        </div>
        <div className="min-w-0">
          <SearchableSelect
            aria-label={`Unit for row ${index + 1}`}
            value={line.unit}
            disabled={readOnly}
            placeholder="Unit"
            searchPlaceholder="Search unit..."
            onChange={(unit) => onChange({ ...line, unit })}
            options={unitOptions}
            className="!min-h-10 !h-10 !px-3 text-sm rounded-lg"
          />
        </div>
        <div className="min-w-0">
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Rate for row ${index + 1}`}
            placeholder="0"
            value={line.unitRate}
            readOnly={readOnly}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onChange({ ...line, unitRate: sanitizeDecimalInput(e.target.value) })}
            className={clsx(
              'w-full h-10 px-2.5 rounded-lg border bg-surface text-right text-sm font-mono tabular-nums text-text-primary placeholder:text-slate-400 dark:placeholder:text-slate-500',
              'focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent',
              invalid && rate <= 0 ? 'border-danger' : 'border-border',
            )}
          />
          {renderLastPurchaseHint()}
        </div>
        <div className="min-w-0" onKeyDown={handleLastFieldKeyDown}>
          <SearchableSelect
            aria-label={`GST % for row ${index + 1}`}
            value={line.taxRate}
            disabled={readOnly}
            placeholder="GST %"
            searchPlaceholder="Search GST..."
            onChange={(taxRate) => onChange({ ...line, taxRate })}
            options={gstOptions}
            className="!min-h-10 !h-10 !px-3 text-sm rounded-lg"
          />
        </div>
        <div
          aria-label={`Amount for row ${index + 1}`}
          className="min-w-0 h-10 px-2.5 rounded-lg bg-surface-secondary/60 flex items-center justify-end text-sm font-mono tabular-nums font-medium text-text-primary whitespace-nowrap select-none"
        >
          ₹{lineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
        <div className="min-w-0 h-10 flex items-center justify-center">
          <button
            type="button"
            disabled={readOnly || !canDelete}
            onClick={onRemove}
            aria-label="Remove item"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-text-secondary hover:text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile / Narrow Card View */}
      <div className="xl:hidden p-3 space-y-3 border border-border rounded-xl bg-surface">
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1">
            Item #{index + 1}
          </label>
          <SearchableSelect
            aria-label={`Item ${index + 1}`}
            value={line.variantId || line.itemName}
            disabled={readOnly}
            allowCustom
            customLabelPrefix="Others"
            placeholder="Select or type item..."
            searchPlaceholder="Search item, SKU, barcode..."
            onSearchChange={setSearchQuery}
            onChange={handleItemChange}
            options={itemOptions}
            footerAction={footerAction}
            className="!min-h-10 !h-10 !px-3 text-sm rounded-lg"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Qty</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={line.quantity}
              readOnly={readOnly}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => onChange({ ...line, quantity: sanitizeDecimalInput(e.target.value) })}
              className="w-full h-10 px-2.5 rounded-lg border border-border bg-surface text-right text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Unit</label>
            <SearchableSelect
              aria-label={`Unit for row ${index + 1}`}
              value={line.unit}
              disabled={readOnly}
              placeholder="Unit"
              searchPlaceholder="Search unit..."
              onChange={(unit) => onChange({ ...line, unit })}
              options={unitOptions}
              className="!min-h-10 !h-10 !px-3 text-sm rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 items-start">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Rate (₹)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={line.unitRate}
              readOnly={readOnly}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => onChange({ ...line, unitRate: sanitizeDecimalInput(e.target.value) })}
              className="w-full h-10 px-2.5 rounded-lg border border-border bg-surface text-right text-sm font-mono tabular-nums"
            />
            {renderLastPurchaseHint()}
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">GST %</label>
            <SearchableSelect
              aria-label={`GST % for row ${index + 1}`}
              value={line.taxRate}
              disabled={readOnly}
              placeholder="GST %"
              onChange={(taxRate) => onChange({ ...line, taxRate })}
              options={gstOptions}
              className="!min-h-10 !h-10 !px-3 text-sm rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-border/60">
          <div className="flex items-baseline gap-2">
            <span className="text-xs text-text-secondary">Amount:</span>
            <span className="text-sm font-mono tabular-nums font-bold text-text-primary">
              ₹{lineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <button
            type="button"
            disabled={readOnly || !canDelete}
            onClick={onRemove}
            aria-label="Remove item"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-text-secondary hover:text-danger hover:bg-danger/10 disabled:opacity-30"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {inlineError && (
        <p className="px-3 pb-2 text-xs text-danger font-medium">{inlineError}</p>
      )}
    </div>
  );
}
