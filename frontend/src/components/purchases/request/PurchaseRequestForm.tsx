'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { AlertCircle, ArrowLeft, Info, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { generateUuidV7 } from '@/lib/uuidv7';
import { formatSupplierDisplayName } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useToast } from '@/components/ui/toast';

const PR_ITEMS_GRID =
  'lg:grid lg:grid-cols-[minmax(220px,2.2fr)_100px_130px_minmax(250px,2.5fr)_44px] lg:items-center lg:gap-3.5';

const DEFAULT_UNITS = [
  { symbol: 'PCS', name: 'Pieces', decimalPlaces: 0 },
  { symbol: 'BOX', name: 'Box', decimalPlaces: 0 },
  { symbol: 'KG', name: 'Kilograms', decimalPlaces: 3 },
  { symbol: 'GRAM', name: 'Gram', decimalPlaces: 3 },
  { symbol: 'LTR', name: 'Litres', decimalPlaces: 3 },
  { symbol: 'ML', name: 'Millilitres', decimalPlaces: 3 },
  { symbol: 'MTR', name: 'Metres', decimalPlaces: 3 },
  { symbol: 'FEET', name: 'Feet', decimalPlaces: 3 },
  { symbol: 'ROLL', name: 'Roll', decimalPlaces: 0 },
  { symbol: 'SET', name: 'Set', decimalPlaces: 0 },
  { symbol: 'PACK', name: 'Pack', decimalPlaces: 0 },
];

interface PrLineItem {
  variantId?: string;
  itemName: string;
  quantity: string;
  unit: string;
  description: string;
}

interface VariantOption {
  id: string;
  name: string;
  sublabel: string;
  label: string;
  unit: string;
}

interface PurchaseRequestFormProps {
  prefill?: any;
  suppliers: any[];
  products: any[];
  onClose: () => void;
  onSaved: () => void;
}

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function PurchaseRequestForm({
  prefill,
  suppliers,
  products,
  onClose,
  onSaved,
}: PurchaseRequestFormProps) {
  const { toast } = useToast();

  const [productsList, setProductsList] = useState<any[]>(products);
  useEffect(() => setProductsList(products), [products]);

  const [availableUnits, setAvailableUnits] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);

  useEffect(() => {
    apiFetch('/products/meta/units?activeOnly=true')
      .then((res) => setAvailableUnits(Array.isArray(res) ? res : []))
      .catch(() => undefined);
    apiFetch('/products/meta/tax-rates?activeOnly=true')
      .then((res) => setTaxRates(Array.isArray(res) ? res : []))
      .catch(() => undefined);
  }, []);

  const activeUnitsList = useMemo(() => {
    const active = availableUnits.filter((u) => u.isActive !== false);
    return active.length ? active : DEFAULT_UNITS;
  }, [availableUnits]);

  const [clientDocId] = useState<string>(() => prefill?.id || generateUuidV7());
  const [supplierId, setSupplierId] = useState<string>(prefill?.supplierId || '');
  const [requestDate, setRequestDate] = useState<string>(
    prefill?.requestDate
      ? String(prefill.requestDate).slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  );
  const [requiredBy, setRequiredBy] = useState<string>(
    prefill?.requiredBy ? String(prefill.requiredBy).slice(0, 10) : '',
  );
  const [priority, setPriority] = useState<'NORMAL' | 'URGENT'>(
    prefill?.priority === 'URGENT' ? 'URGENT' : 'NORMAL',
  );
  const [notes, setNotes] = useState<string>(prefill?.notes || '');

  const [lines, setLines] = useState<PrLineItem[]>(() => {
    if (prefill?.items?.length) {
      return prefill.items.map((item: any) => ({
        variantId: item.variantId || undefined,
        itemName: item.itemName || '',
        quantity: item.quantity ? String(item.quantity) : '',
        unit: item.unit || '',
        description: item.description || '',
      }));
    }
    return [{ itemName: '', quantity: '', unit: '', description: '' }];
  });

  const [touchedRows, setTouchedRows] = useState<Record<number, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const [addItemModalRowIdx, setAddItemModalRowIdx] = useState<number | null>(null);
  const [creatingItem, setCreatingItem] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    name: '',
    sku: '',
    unitId: '',
    taxRateId: '',
    purchasePrice: '',
  });

  const detailsRef = useRef<HTMLDivElement>(null);
  const itemsSectionRef = useRef<HTMLDivElement>(null);

  const variants: VariantOption[] = useMemo(() => {
    const list: VariantOption[] = [];
    for (const p of productsList) {
      for (const v of p.variants || []) {
        const displayName = v.name && v.name !== 'Standard' ? `${p.name} — ${v.name}` : p.name;
        const rawUnit =
          v.unit?.symbol ||
          p.unit?.symbol ||
          (typeof p.unit === 'string' ? p.unit : '') ||
          activeUnitsList.find((u: any) => u.id && u.id === (v.unitId || p.unitId))?.symbol ||
          '';
        const matchedUnit = rawUnit
          ? activeUnitsList.find(
              (u: any) => String(u.symbol).toLowerCase() === String(rawUnit).toLowerCase(),
            )?.symbol || rawUnit
          : '';
        list.push({
          id: v.id,
          name: displayName,
          sublabel: [v.sku, matchedUnit].filter(Boolean).join(' · '),
          label: `${p.name} — ${v.name} (${v.sku})`,
          unit: matchedUnit,
        });
      }
    }
    return list;
  }, [productsList, activeUnitsList]);

  const supplierOptions = useMemo(
    () => [
      { value: '', label: 'No supplier yet (optional)' },
      ...suppliers.map((s) => ({
        value: s.id,
        label: formatSupplierDisplayName(s) || s.name || 'Supplier',
        sublabel: s.phone || s.gstin || undefined,
      })),
    ],
    [suppliers],
  );

  const itemOptions = useMemo(
    () =>
      variants.map((v) => ({
        value: v.id,
        label: v.name,
        sublabel: v.sublabel,
        keywords: `${v.label} ${v.sublabel}`,
      })),
    [variants],
  );

  const unitOptions = useMemo(
    () =>
      activeUnitsList.map((u: any) => ({
        value: u.symbol,
        label: u.symbol,
        sublabel: u.name,
      })),
    [activeUnitsList],
  );

  const isDirty = useMemo(() => {
    return Boolean(
      supplierId ||
        requiredBy ||
        notes.trim() ||
        priority === 'URGENT' ||
        lines.some((l) => l.itemName.trim() || l.quantity || l.description.trim()),
    );
  }, [supplierId, requiredBy, notes, priority, lines]);

  const addEmptyRow = () => {
    setLines((prev) => [...prev, { itemName: '', quantity: '', unit: '', description: '' }]);
  };

  const handleItemChange = (idx: number, val: string) => {
    const matched = variants.find((v) => v.id === val || v.label === val || v.name === val);
    setLines((prev) => {
      const copy = [...prev];
      copy[idx] = {
        ...copy[idx],
        itemName: matched ? matched.label : val,
        variantId: matched ? matched.id : undefined,
        unit: matched?.unit || copy[idx].unit || 'PCS',
      };
      return copy;
    });
  };

  const getRowError = (line: PrLineItem, idx: number): string | null => {
    const active = Boolean(touchedRows[idx] || submitAttempted);
    if (!active) return null;
    const hasAny = Boolean(line.itemName.trim() || line.quantity || line.description.trim());
    if (!hasAny && !submitAttempted) return null;
    if (!line.itemName.trim()) return 'Select an item';
    if (Number(line.quantity || 0) <= 0) return 'Enter a quantity';
    return null;
  };

  const requiredByError =
    requiredBy && requestDate && requiredBy < requestDate
      ? 'Required By date cannot be earlier than Request Date.'
      : undefined;

  const requestDateError = submitAttempted && !requestDate ? 'Select a request date.' : undefined;

  const openAddItemModal = (rowIdx: number) => {
    const defUnit = activeUnitsList[0];
    const defTax = taxRates.find((r) => r.isDefault) || taxRates[0];
    setNewItemForm({
      name: '',
      sku: '',
      unitId: defUnit?.id || '',
      taxRateId: defTax?.id || '',
      purchasePrice: '',
    });
    setAddItemModalRowIdx(rowIdx);
  };

  const handleCreateQuickItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemForm.name.trim()) return;
    setCreatingItem(true);
    try {
      const price = Number(newItemForm.purchasePrice || 0);
      const created = await apiFetch('/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newItemForm.name.trim(),
          sku: newItemForm.sku.trim() || undefined,
          unitId: newItemForm.unitId || undefined,
          taxRateId: newItemForm.taxRateId || undefined,
          purchasePrice: price,
          retailPrice: price,
          mrp: price,
          isTaxInclusive: false,
        }),
      });
      setProductsList((prev) => [created, ...prev]);
      const createdVariant = created?.variants?.[0];
      if (addItemModalRowIdx !== null && createdVariant) {
        const unitSym = created.unit?.symbol || 'PCS';
        setLines((prev) => {
          const copy = [...prev];
          if (copy[addItemModalRowIdx]) {
            copy[addItemModalRowIdx] = {
              ...copy[addItemModalRowIdx],
              variantId: createdVariant.id,
              itemName: `${created.name} — ${createdVariant.name} (${createdVariant.sku})`,
              unit: unitSym,
            };
          }
          return copy;
        });
      }
      toast({ type: 'success', title: 'Item created', message: `${created.name} added.` });
      setAddItemModalRowIdx(null);
    } catch (err: any) {
      toast({ type: 'error', title: 'Could not create item', message: err.message });
    } finally {
      setCreatingItem(false);
    }
  };

  const handleSave = async (shouldSubmit: boolean) => {
    setSubmitAttempted(true);

    if (!requestDate || requiredByError) {
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const validItems = lines.filter((l) => l.itemName.trim() && Number(l.quantity || 0) > 0);
    const hasInvalidRow =
      lines.length === 0 ||
      validItems.length === 0 ||
      lines.some((l) => {
        const hasAny = Boolean(l.itemName.trim() || l.quantity || l.description.trim());
        return hasAny && (!l.itemName.trim() || Number(l.quantity || 0) <= 0);
      });

    if (hasInvalidRow) {
      itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    try {
      const combinedNotes = [
        priority === 'URGENT' ? '[URGENT]' : '',
        requiredBy ? `Required by: ${requiredBy}` : '',
        notes.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const endpoint = prefill?.id ? `/purchases/requests/${prefill.id}` : '/purchases/requests';
      const saved = await apiFetch(endpoint, {
        method: prefill?.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...(prefill?.id ? {} : { id: clientDocId }),
          supplierId: supplierId || undefined,
          requestDate,
          notes: combinedNotes || undefined,
          version: prefill?.version,
          items: validItems.map((l) => ({
            variantId: l.variantId || undefined,
            itemName: l.itemName.trim() || undefined,
            unit: l.unit || 'PCS',
            description: l.description.trim() || undefined,
            quantity: l.quantity,
          })),
        }),
      });

      if (shouldSubmit && saved?.id) {
        await apiFetch(`/purchases/requests/${saved.id}/submit`, { method: 'POST' });
      }

      toast({
        type: 'success',
        title: shouldSubmit ? 'Purchase request submitted' : 'Purchase request saved as draft',
      });
      onSaved();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Could not save purchase request',
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelClick = () => {
    if (isDirty) setCancelConfirmOpen(true);
    else onClose();
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-28">
      {/* Page Header */}
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={handleCancelClick}
          className="mt-0.5 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface-secondary transition-colors shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-2xl font-bold text-text-primary leading-tight">
              Purchase Request (PR)
            </h1>
            <span
              title="Ask for items you need. Stock and accounts stay unchanged until approved."
              className="inline-flex text-text-tertiary hover:text-text-primary cursor-help"
            >
              <Info className="w-4 h-4" aria-label="Purchase request information" />
            </span>
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            Ask for items you need. No stock or accounts change until it is approved.
          </p>
        </div>
      </div>

      {/* Card 1: Request Details */}
      <section
        ref={detailsRef}
        className="rounded-xl border border-border bg-surface p-5 sm:p-6 shadow-subtle space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3.5">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">
            1
          </span>
          <h2 className="font-heading text-base font-semibold text-text-primary">
            Request Details
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Supplier (Optional) */}
          <div className="md:col-span-6 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-text-secondary tracking-wide">
              Supplier (Optional)
            </label>
            <SearchableSelect
              aria-label="Supplier"
              value={supplierId}
              onChange={setSupplierId}
              options={supplierOptions}
              placeholder="Choose a supplier (optional)..."
              searchPlaceholder="Search supplier..."
              className="min-h-[44px] h-11 rounded-lg"
            />
            <p className="text-[11px] text-text-tertiary">
              Leave blank if you haven&apos;t chosen a supplier yet
            </p>
          </div>

          {/* Request Date (Required) */}
          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-text-secondary tracking-wide">
              Request Date <span className="text-danger">*</span>
            </label>
            <CalendarPicker
              mode="date"
              aria-label="Request Date"
              value={requestDate}
              onChange={setRequestDate}
              placeholder="Select date"
              className="w-full"
            />
            {requestDateError && (
              <p className="inline-flex items-center gap-1 text-xs font-medium text-danger">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{requestDateError}</span>
              </p>
            )}
          </div>

          {/* Required By */}
          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-text-secondary tracking-wide">
              Required By
            </label>
            <CalendarPicker
              mode="date"
              aria-label="Required By"
              value={requiredBy}
              min={requestDate || undefined}
              onChange={setRequiredBy}
              placeholder="Select date"
              className="w-full"
            />
            {requiredByError && (
              <p className="inline-flex items-center gap-1 text-xs font-medium text-danger">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{requiredByError}</span>
              </p>
            )}
          </div>

          {/* Priority Segmented Toggle */}
          <div className="md:col-span-4 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-text-secondary tracking-wide">
              Priority
            </label>
            <div
              role="radiogroup"
              aria-label="Priority"
              className="grid grid-cols-2 gap-1 h-11 rounded-lg border border-border bg-surface-secondary/70 p-1"
            >
              {(
                [
                  { id: 'NORMAL' as const, label: 'Normal' },
                  { id: 'URGENT' as const, label: 'Urgent' },
                ] as const
              ).map((opt) => {
                const active = priority === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPriority(opt.id)}
                    className={clsx(
                      'h-full rounded-md text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      active
                        ? opt.id === 'URGENT'
                          ? 'bg-danger text-white shadow-subtle'
                          : 'bg-accent text-white shadow-subtle'
                        : 'text-text-secondary hover:text-text-primary hover:bg-surface/80',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes (Optional) */}
          <div className="md:col-span-8 flex flex-col gap-1.5">
            <label
              htmlFor="pr-notes"
              className="text-xs font-semibold text-text-secondary tracking-wide"
            >
              Notes (Optional)
            </label>
            <input
              id="pr-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any delivery instructions or context for approval..."
              className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:border-accent"
            />
          </div>
        </div>
      </section>

      {/* Card 2: Items Requested */}
      <section
        ref={itemsSectionRef}
        className="rounded-xl border border-border bg-surface p-5 sm:p-6 shadow-subtle space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">
              2
            </span>
            <h2 className="font-heading text-base font-semibold text-text-primary">
              Items Requested
            </h2>
          </div>

          <span className="inline-flex items-center rounded-full bg-surface-secondary px-2.5 py-1 text-xs font-medium text-text-secondary tabular-nums">
            {lines.length} {lines.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {lines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-10 px-4 text-center">
            <p className="text-sm text-text-secondary">
              No items yet. Click &apos;Add another item&apos; to start.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="lg:min-w-[780px]">
              {/* Desktop Header */}
              <div
                className={`hidden ${PR_ITEMS_GRID} px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary bg-surface-secondary/40 rounded-t-lg border-b border-border`}
              >
                <div>Item</div>
                <div className="text-right">Qty</div>
                <div>Unit</div>
                <div>Specifications (Optional)</div>
                <div />
              </div>

              {/* Rows */}
              <div className="divide-y divide-border/70">
                {lines.map((line, idx) => {
                  const rowError = getRowError(line, idx);
                  const qty = Number(line.quantity || 0);
                  const isLastRow = idx === lines.length - 1;
                  const rowUnitOptions =
                    line.unit && !unitOptions.some((u) => u.value === line.unit)
                      ? [{ value: line.unit, label: line.unit }, ...unitOptions]
                      : unitOptions;

                  return (
                    <div
                      key={idx}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setTouchedRows((prev) => ({ ...prev, [idx]: true }));
                        }
                      }}
                      className="py-3"
                    >
                      {/* Desktop Row */}
                      <div className={`hidden ${PR_ITEMS_GRID} px-2`}>
                        <div className="min-w-0">
                          <SearchableSelect
                            aria-label={`Item ${idx + 1}`}
                            value={line.variantId || line.itemName}
                            allowCustom
                            customLabelPrefix="Others"
                            placeholder="Select or type item..."
                            searchPlaceholder="Search item, SKU, or type new..."
                            onChange={(val) => handleItemChange(idx, val)}
                            options={itemOptions}
                            footerAction={{
                              label: 'Add new item',
                              onClick: () => openAddItemModal(idx),
                            }}
                            className={clsx(
                              'min-h-[44px] h-11 rounded-lg',
                              rowError && !line.itemName.trim() && 'border-danger',
                            )}
                          />
                        </div>

                        <div>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Quantity for row ${idx + 1}`}
                            placeholder="0"
                            value={line.quantity}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const copy = [...lines];
                              copy[idx] = {
                                ...copy[idx],
                                quantity: sanitizeDecimalInput(e.target.value),
                              };
                              setLines(copy);
                            }}
                            className={clsx(
                              'w-full h-11 px-3 rounded-lg border bg-surface text-right text-md font-sans tabular-nums text-text-primary placeholder:text-text-tertiary',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent',
                              rowError && qty <= 0 ? 'border-danger' : 'border-border',
                            )}
                          />
                        </div>

                        <div>
                          <SearchableSelect
                            aria-label={`Unit for row ${idx + 1}`}
                            value={line.unit}
                            placeholder="Unit"
                            searchPlaceholder="Search unit..."
                            onChange={(unit) => {
                              const copy = [...lines];
                              copy[idx] = { ...copy[idx], unit };
                              setLines(copy);
                            }}
                            options={rowUnitOptions}
                            className="min-h-[44px] h-11 rounded-lg"
                          />
                        </div>

                        <div>
                          <input
                            type="text"
                            aria-label={`Specifications for row ${idx + 1}`}
                            placeholder="Brand, size, model, colour or other requirements..."
                            value={line.description}
                            onChange={(e) => {
                              const copy = [...lines];
                              copy[idx] = { ...copy[idx], description: e.target.value };
                              setLines(copy);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && isLastRow) {
                                e.preventDefault();
                                addEmptyRow();
                              }
                            }}
                            className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:border-accent"
                          />
                        </div>

                        <div className="flex items-center justify-center">
                          <button
                            type="button"
                            disabled={lines.length <= 1}
                            onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            aria-label={`Remove row ${idx + 1}`}
                            title="Remove item"
                            className="h-11 w-11 inline-flex items-center justify-center rounded-lg text-text-secondary/70 hover:text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 disabled:pointer-events-none transition-colors"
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
                              Item #{idx + 1}
                            </label>
                            <SearchableSelect
                              aria-label={`Item ${idx + 1}`}
                              value={line.variantId || line.itemName}
                              allowCustom
                              customLabelPrefix="Others"
                              placeholder="Select or type item..."
                              searchPlaceholder="Search item, SKU, or type new..."
                              onChange={(val) => handleItemChange(idx, val)}
                              options={itemOptions}
                              footerAction={{
                                label: 'Add new item',
                                onClick: () => openAddItemModal(idx),
                              }}
                              className="min-h-[44px] h-11 rounded-lg"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={lines.length <= 1}
                            onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            aria-label={`Remove row ${idx + 1}`}
                            className="mt-6 min-h-[40px] min-w-[40px] h-11 w-11 inline-flex items-center justify-center rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 disabled:opacity-30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-text-secondary mb-1">
                              Qty
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0"
                              value={line.quantity}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => {
                                const copy = [...lines];
                                copy[idx] = {
                                  ...copy[idx],
                                  quantity: sanitizeDecimalInput(e.target.value),
                                };
                                setLines(copy);
                              }}
                              className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-right text-md font-sans tabular-nums placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-text-secondary mb-1">
                              Unit
                            </label>
                            <SearchableSelect
                              value={line.unit}
                              placeholder="Unit"
                              searchPlaceholder="Search unit..."
                              onChange={(unit) => {
                                const copy = [...lines];
                                copy[idx] = { ...copy[idx], unit };
                                setLines(copy);
                              }}
                              options={rowUnitOptions}
                              className="min-h-[44px] h-11 rounded-lg"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-text-secondary mb-1">
                            Specifications (Optional)
                          </label>
                          <input
                            type="text"
                            placeholder="Brand, size, model, colour or other requirements..."
                            value={line.description}
                            onChange={(e) => {
                              const copy = [...lines];
                              copy[idx] = { ...copy[idx], description: e.target.value };
                              setLines(copy);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && isLastRow) {
                                e.preventDefault();
                                addEmptyRow();
                              }
                            }}
                            className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-sm placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:border-accent"
                          />
                        </div>
                      </div>

                      {rowError && (
                        <p className="mt-1.5 px-2 inline-flex items-center gap-1.5 text-xs font-medium text-danger">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{rowError}</span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={addEmptyRow}
          className="w-full h-11 rounded-lg border border-dashed border-accent/45 bg-accent/5 hover:bg-accent/10 hover:border-accent text-sm font-semibold text-accent flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Plus className="w-4 h-4" />
          <span>Add another item</span>
        </button>
      </section>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-[1200px] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={submitting}
            onClick={handleCancelClick}
            className="w-full sm:w-auto min-h-[44px]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            disabled={submitting}
            onClick={() => handleSave(false)}
            className="w-full sm:w-auto min-h-[44px]"
          >
            Save as Draft
          </Button>
          <Button
            type="button"
            variant="primary"
            size="lg"
            loading={submitting}
            onClick={() => handleSave(true)}
            className="w-full sm:w-auto min-h-[44px]"
          >
            Submit Request
          </Button>
        </div>
      </div>

      {/* Cancel Confirmation Modal */}
      <Modal
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        title="Discard unsaved changes?"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            You have unsaved entries on this purchase request. Leaving now will discard them.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelConfirmOpen(false)}>
              Stay on Page
            </Button>
            <Button type="button" variant="danger" onClick={onClose}>
              Discard & Leave
            </Button>
          </div>
        </div>
      </Modal>

      {/* Quick-Add Item Modal */}
      <Modal
        isOpen={addItemModalRowIdx !== null}
        onClose={() => setAddItemModalRowIdx(null)}
        title="Add New Item"
        maxWidth="md"
      >
        <form onSubmit={handleCreateQuickItem} className="space-y-4">
          <Input
            label="Item Name"
            required
            placeholder="e.g. Basmati Rice 25kg"
            value={newItemForm.name}
            onChange={(e) => setNewItemForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="SKU (Optional)"
              placeholder="Auto-generated if blank"
              value={newItemForm.sku}
              onChange={(e) => setNewItemForm((f) => ({ ...f, sku: e.target.value }))}
            />
            <Input
              label="Estimated Price (₹)"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={newItemForm.purchasePrice}
              onChange={(e) =>
                setNewItemForm((f) => ({
                  ...f,
                  purchasePrice: sanitizeDecimalInput(e.target.value),
                }))
              }
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SearchableSelect
              label="Unit"
              value={newItemForm.unitId}
              onChange={(unitId) => setNewItemForm((f) => ({ ...f, unitId }))}
              options={activeUnitsList
                .filter((u) => u.id)
                .map((u) => ({ value: u.id, label: u.symbol, sublabel: u.name }))}
              placeholder="Select unit"
            />
            <SearchableSelect
              label="GST Rate"
              value={newItemForm.taxRateId}
              onChange={(taxRateId) => setNewItemForm((f) => ({ ...f, taxRateId }))}
              options={taxRates.map((r) => ({
                value: r.id,
                label: `${Number(r.rate)}%`,
                sublabel: r.name,
              }))}
              placeholder="Select GST %"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddItemModalRowIdx(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={creatingItem}>
              Save Item
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
