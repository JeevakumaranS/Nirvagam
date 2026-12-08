'use client';

import React, { useState } from 'react';
import { clsx } from 'clsx';
import { Trash2 } from 'lucide-react';
import { SearchableSelect } from '@/components/ui/searchable-select';

export const INVOICE_ITEMS_GRID =
  'md:grid md:grid-cols-[minmax(0,3fr)_minmax(60px,0.9fr)_minmax(78px,1.2fr)_minmax(84px,1.2fr)_minmax(74px,1.1fr)_minmax(90px,1.6fr)_36px] md:items-start md:gap-2';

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
  purchasePrice: number;
  taxRate: number;
  isTaxInclusive: boolean;
  unit: string;
}

interface LineItemRowProps {
  index: number;
  line: InvoiceLineItem;
  variants: VariantOption[];
  units: any[];
  taxRates: any[];
  defaultTaxRate: string;
  readOnly?: boolean;
  canDelete?: boolean;
  isLastRow?: boolean;
  errorMessage?: string | null;
  submitAttempted?: boolean;
  onChange: (updated: InvoiceLineItem) => void;
  onRemove: () => void;
  onAddNextRow?: () => void;
  onAddNewItem?: () => void;
}

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function LineItemRow({
  index,
  line,
  variants,
  units,
  taxRates,
  defaultTaxRate,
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

  const qty = Number(line.quantity || 0);
  const rate = Number(line.unitRate || 0);
  const lineAmount = Number.isFinite(qty * rate) ? qty * rate : 0;

  const matchedVariant = variants.find(
    (v) => v.id === line.variantId || v.label === line.itemName || v.name === line.itemName,
  );
  const lastPurchasePrice = matchedVariant?.purchasePrice || 0;

  const itemOptions = variants.map((v) => ({
    value: v.id,
    label: v.name,
    sublabel: v.sublabel,
    keywords: `${v.label} ${v.sublabel}`,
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
        matched && matched.purchasePrice > 0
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
      <div className={`hidden ${INVOICE_ITEMS_GRID} px-3 py-2`}>
        <div className="min-w-0">
          <SearchableSelect
            aria-label={`Item ${index + 1}`}
            value={line.variantId || line.itemName}
            disabled={readOnly}
            allowCustom
            customLabelPrefix="Others"
            placeholder="Select or type item..."
            searchPlaceholder="Search item, SKU, or type new..."
            emptyMessage="No matching items"
            onChange={handleItemChange}
            options={itemOptions}
            footerAction={
              onAddNewItem && !readOnly
                ? { label: 'Add new item', onClick: onAddNewItem }
                : undefined
            }
            className={clsx(
              'min-h-[40px] h-10 text-sm rounded-lg',
              invalid && !line.itemName && 'border-danger',
            )}
          />
        </div>
        <div>
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Quantity for row ${index + 1}`}
            placeholder="0"
            value={line.quantity}
            readOnly={readOnly}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onChange({ ...line, quantity: sanitizeDecimalInput(e.target.value) })}
            className={clsx(
              'w-full h-10 px-2.5 rounded-lg border bg-surface text-center text-sm font-mono tabular-nums text-text-primary placeholder:text-slate-400 dark:placeholder:text-slate-500',
              'focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent',
              invalid && qty <= 0 ? 'border-danger' : 'border-border',
            )}
          />
        </div>
        <div>
          <SearchableSelect
            aria-label={`Unit for row ${index + 1}`}
            value={line.unit}
            disabled={readOnly}
            placeholder="Unit"
            searchPlaceholder="Search unit..."
            onChange={(unit) => onChange({ ...line, unit })}
            options={unitOptions}
            className="min-h-[40px] h-10 text-sm rounded-lg"
          />
        </div>
        <div>
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Rate for row ${index + 1}`}
            placeholder="0"
            value={line.unitRate}
            readOnly={readOnly}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onChange({ ...line, unitRate: sanitizeDecimalInput(e.target.value) })}
            onKeyDown={handleLastFieldKeyDown}
            className={clsx(
              'w-full h-10 px-2.5 rounded-lg border bg-surface text-right text-sm font-mono tabular-nums text-text-primary placeholder:text-slate-400 dark:placeholder:text-slate-500',
              'focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent',
              invalid && rate <= 0 ? 'border-danger' : 'border-border',
            )}
          />
          {lastPurchasePrice > 0 && (
            <p className="mt-1 text-[11px] text-text-tertiary truncate text-right">
              Last bought at ₹{lastPurchasePrice.toLocaleString('en-IN')}
            </p>
          )}
        </div>
        <div onKeyDown={handleLastFieldKeyDown}>
          <SearchableSelect
            aria-label={`GST % for row ${index + 1}`}
            value={line.taxRate}
            disabled={readOnly}
            placeholder="GST %"
            searchPlaceholder="Search GST..."
            onChange={(taxRate) => onChange({ ...line, taxRate })}
            options={gstOptions}
            className="min-h-[40px] h-10 text-sm rounded-lg"
          />
        </div>
        <div
          aria-label={`Amount for row ${index + 1}`}
          className="h-10 px-2.5 rounded-lg bg-surface-secondary/60 flex items-center justify-end text-sm font-mono tabular-nums font-bold text-text-primary select-none"
        >
          ₹{lineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
        <div className="flex items-center justify-center">
          <button
            type="button"
            disabled={readOnly || !canDelete}
            onClick={onRemove}
            aria-label={`Remove row ${index + 1}`}
            className="min-h-[40px] min-w-[40px] h-10 w-10 inline-flex items-center justify-center rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden p-3 space-y-3 border border-border rounded-xl bg-surface">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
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
              searchPlaceholder="Search item, SKU, or type new..."
              onChange={handleItemChange}
              options={itemOptions}
              footerAction={
                onAddNewItem && !readOnly
                  ? { label: 'Add new item', onClick: onAddNewItem }
                  : undefined
              }
              className="min-h-[40px] h-10 text-sm rounded-lg"
            />
          </div>
          <button
            type="button"
            disabled={readOnly || !canDelete}
            onClick={onRemove}
            aria-label={`Remove row ${index + 1}`}
            className="mt-5 min-h-[40px] min-w-[40px] h-10 w-10 inline-flex items-center justify-center rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 disabled:opacity-30"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs text-text-secondary mb-1">Qty</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={line.quantity}
              readOnly={readOnly}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => onChange({ ...line, quantity: sanitizeDecimalInput(e.target.value) })}
              className="w-full h-10 px-2.5 rounded-lg border border-border bg-surface text-right text-sm font-mono tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </div>
          <div>
            <label className="block text-xs text-text-secondary mb-1">Unit</label>
            <SearchableSelect
              value={line.unit}
              disabled={readOnly}
              placeholder="Unit"
              onChange={(unit) => onChange({ ...line, unit })}
              options={unitOptions}
              className="min-h-[40px] h-10 text-sm rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-text-secondary mb-1">Rate (₹)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={line.unitRate}
              readOnly={readOnly}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => onChange({ ...line, unitRate: sanitizeDecimalInput(e.target.value) })}
              onKeyDown={handleLastFieldKeyDown}
              className="w-full h-10 px-2.5 rounded-lg border border-border bg-surface text-right text-sm font-mono tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            {lastPurchasePrice > 0 && (
              <p className="mt-1 text-[11px] text-text-tertiary">
                Last bought at ₹{lastPurchasePrice.toLocaleString('en-IN')}
              </p>
            )}
          </div>
          <div onKeyDown={handleLastFieldKeyDown}>
            <label className="block text-xs text-text-secondary mb-1">GST %</label>
            <SearchableSelect
              value={line.taxRate}
              disabled={readOnly}
              placeholder="GST %"
              onChange={(taxRate) => onChange({ ...line, taxRate })}
              options={gstOptions}
              className="min-h-[40px] h-10 text-sm rounded-lg"
            />
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-border/60 pt-2 text-sm">
          <span className="text-text-secondary">Amount</span>
          <span className="font-mono tabular-nums font-bold text-text-primary">
            ₹{lineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {inlineError && (
        <p className="px-3 pb-2 text-xs text-danger font-medium">{inlineError}</p>
      )}
    </div>
  );
}
