'use client';

import React, { useState } from 'react';
import { clsx } from 'clsx';
import { AlertCircle, Trash2 } from 'lucide-react';
import { SearchableSelect } from '@/components/ui/searchable-select';

export const PO_ITEMS_GRID =
  'lg:grid lg:grid-cols-[minmax(260px,2.5fr)_90px_110px_120px_110px_130px_48px] lg:items-start lg:gap-4';

export interface PoLineItem {
  variantId?: string;
  itemName: string;
  unit: string;
  quantity: string;
  unitRate: string;
  taxRate: string;
  isTaxInclusive?: boolean;
  requestedQuantity?: number;
  purchaseRequestItemId?: string;
}

export interface PoVariantOption {
  id: string;
  name: string;
  sublabel: string;
  label: string;
  purchasePrice: number;
  taxRate: number;
  isTaxInclusive: boolean;
  unit: string;
}

interface PoLineItemRowProps {
  index: number;
  line: PoLineItem;
  variants: PoVariantOption[];
  units: any[];
  taxRates: any[];
  defaultTaxRate: string;
  canDelete?: boolean;
  isLastRow?: boolean;
  submitAttempted?: boolean;
  onChange: (updated: PoLineItem) => void;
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

export function PoLineItemRow({
  index,
  line,
  variants,
  units,
  taxRates,
  defaultTaxRate,
  canDelete = true,
  isLastRow = false,
  submitAttempted = false,
  onChange,
  onRemove,
  onAddNextRow,
  onAddNewItem,
}: PoLineItemRowProps) {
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

  const unitOptions = [
    ...(line.unit && !units.some((u: any) => u.symbol === line.unit)
      ? [{ value: line.unit, label: line.unit }]
      : []),
    ...units.map((u: any) => ({
      value: u.symbol,
      label: u.symbol,
      sublabel: u.name,
    })),
  ];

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
      unit: matched?.unit || line.unit || 'PCS',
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
    if (e.key === 'Enter' && isLastRow && onAddNextRow) {
      e.preventDefault();
      onAddNextRow();
    }
  };

  let inlineError: string | null = null;
  if (touched || submitAttempted) {
    const hasAny = Boolean(line.itemName.trim() || line.quantity || line.unitRate);
    if (hasAny || submitAttempted) {
      if (!line.itemName.trim()) inlineError = 'Select an item';
      else if (qty <= 0) inlineError = 'Enter a quantity';
      else if (rate <= 0) inlineError = 'Enter a rate';
    }
  }

  return (
    <div
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setTouched(true);
        }
      }}
      className="py-3"
    >
      {/* Desktop Grid Row */}
      <div className={`hidden ${PO_ITEMS_GRID} px-2`}>
        <div className="min-w-0 space-y-1">
          <SearchableSelect
            aria-label={`Item ${index + 1}`}
            value={line.variantId || line.itemName}
            allowCustom
            customLabelPrefix="Others"
            placeholder="Select or type item..."
            searchPlaceholder="Search item, SKU, or type new..."
            onChange={handleItemChange}
            options={itemOptions}
            footerAction={
              onAddNewItem ? { label: 'Add new item', onClick: onAddNewItem } : undefined
            }
            className={clsx(
              'min-h-[44px] h-11 rounded-lg',
              inlineError && !line.itemName.trim() && 'border-danger',
            )}
          />
          {matchedVariant && (
            <div title={matchedVariant.label} className="px-1">
              <p className="text-xs font-medium text-text-primary line-clamp-2 leading-snug">
                {matchedVariant.name}
              </p>
              {matchedVariant.sublabel && (
                <p className="text-xs text-text-tertiary line-clamp-1">
                  {matchedVariant.sublabel}
                </p>
              )}
            </div>
          )}
          {line.requestedQuantity !== undefined && (
            <div className="flex items-center gap-2 px-1">
              <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                From PR
              </span>
              <span className="text-xs text-text-tertiary tabular-nums">
                Requested: {line.requestedQuantity}
              </span>
            </div>
          )}
        </div>

        <div>
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Quantity for row ${index + 1}`}
            placeholder="0"
            value={line.quantity}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) =>
              onChange({ ...line, quantity: sanitizeDecimalInput(e.target.value) })
            }
            className={clsx(
              'w-full h-11 px-3 rounded-lg border bg-surface text-right text-md font-sans tabular-nums text-text-primary placeholder:text-text-tertiary',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent',
              inlineError && qty <= 0 ? 'border-danger' : 'border-border',
            )}
          />
        </div>

        <div>
          <SearchableSelect
            aria-label={`Unit for row ${index + 1}`}
            value={line.unit}
            placeholder="Unit"
            searchPlaceholder="Search unit..."
            onChange={(unit) => onChange({ ...line, unit })}
            options={unitOptions}
            className="min-h-[44px] h-11 rounded-lg"
          />
        </div>

        <div>
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Rate for row ${index + 1}`}
            placeholder="0"
            value={line.unitRate}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) =>
              onChange({ ...line, unitRate: sanitizeDecimalInput(e.target.value) })
            }
            onKeyDown={handleLastFieldKeyDown}
            className={clsx(
              'w-full h-11 px-3 rounded-lg border bg-surface text-right text-md font-sans tabular-nums text-text-primary placeholder:text-text-tertiary',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent',
              inlineError && rate <= 0 ? 'border-danger' : 'border-border',
            )}
          />
          {lastPurchasePrice > 0 && (
            <p className="mt-1 text-xs text-text-tertiary text-right tabular-nums">
              Last bought at ₹{lastPurchasePrice.toLocaleString('en-IN')}
            </p>
          )}
        </div>

        <div onKeyDown={handleLastFieldKeyDown}>
          <SearchableSelect
            aria-label={`GST % for row ${index + 1}`}
            value={line.taxRate}
            placeholder="GST %"
            searchPlaceholder="Search GST..."
            onChange={(taxRate) => onChange({ ...line, taxRate })}
            options={gstOptions}
            className="min-h-[44px] h-11 rounded-lg"
          />
        </div>

        <div
          aria-label={`Amount for row ${index + 1}`}
          className="h-11 px-2 flex items-center justify-end text-md font-sans tabular-nums font-bold text-text-primary select-none"
        >
          ₹{lineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>

        <div className="flex items-center justify-center">
          <button
            type="button"
            disabled={!canDelete}
            onClick={onRemove}
            aria-label={`Remove row ${index + 1}`}
            className="min-h-[40px] min-w-[40px] h-11 w-11 inline-flex items-center justify-center rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tablet & Mobile Stacked Card (<= 768px) */}
      <div className="lg:hidden space-y-3 py-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Item #{index + 1}
            </label>
            <SearchableSelect
              aria-label={`Item ${index + 1}`}
              value={line.variantId || line.itemName}
              allowCustom
              customLabelPrefix="Others"
              placeholder="Select or type item..."
              searchPlaceholder="Search item, SKU, or type new..."
              onChange={handleItemChange}
              options={itemOptions}
              footerAction={
                onAddNewItem ? { label: 'Add new item', onClick: onAddNewItem } : undefined
              }
              className="min-h-[44px] h-11 rounded-lg"
            />
            {line.requestedQuantity !== undefined && (
              <div className="mt-1.5 flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  From PR
                </span>
                <span className="text-xs text-text-tertiary tabular-nums">
                  Requested: {line.requestedQuantity}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={!canDelete}
            onClick={onRemove}
            aria-label={`Remove row ${index + 1}`}
            className="mt-6 min-h-[40px] min-w-[40px] h-11 w-11 inline-flex items-center justify-center rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 disabled:opacity-30"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Qty</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={line.quantity}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) =>
                onChange({ ...line, quantity: sanitizeDecimalInput(e.target.value) })
              }
              className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-right text-md font-sans tabular-nums placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Unit</label>
            <SearchableSelect
              value={line.unit}
              placeholder="Unit"
              searchPlaceholder="Search unit..."
              onChange={(unit) => onChange({ ...line, unit })}
              options={unitOptions}
              className="min-h-[44px] h-11 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Rate (₹)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={line.unitRate}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) =>
                onChange({ ...line, unitRate: sanitizeDecimalInput(e.target.value) })
              }
              onKeyDown={handleLastFieldKeyDown}
              className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-right text-md font-sans tabular-nums placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            {lastPurchasePrice > 0 && (
              <p className="mt-1 text-xs text-text-tertiary tabular-nums">
                Last bought at ₹{lastPurchasePrice.toLocaleString('en-IN')}
              </p>
            )}
          </div>
          <div onKeyDown={handleLastFieldKeyDown}>
            <label className="block text-xs font-medium text-text-secondary mb-1">GST %</label>
            <SearchableSelect
              value={line.taxRate}
              placeholder="GST %"
              searchPlaceholder="Search GST..."
              onChange={(taxRate) => onChange({ ...line, taxRate })}
              options={gstOptions}
              className="min-h-[44px] h-11 rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border/60 pt-2 text-sm">
          <span className="text-text-secondary">Amount</span>
          <span className="font-sans tabular-nums font-bold text-text-primary">
            ₹{lineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {inlineError && (
        <p className="mt-1.5 px-2 inline-flex items-center gap-1.5 text-xs font-medium text-danger">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{inlineError}</span>
        </p>
      )}
    </div>
  );
}
