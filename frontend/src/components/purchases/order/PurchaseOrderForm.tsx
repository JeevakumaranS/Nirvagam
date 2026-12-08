'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, ChevronDown, Link2, Plus, Trash2 } from 'lucide-react';
import {
  calculatePurchaseDocument,
  PurchaseCalculationCharge,
  PurchaseCalculationLine,
} from '@nirvagam/shared';
import { apiFetch } from '@/lib/api';
import { generateUuidV7 } from '@/lib/uuidv7';
import { Button } from '@/components/ui/button';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/toast';
import { SupplierSelect } from '../invoice/SupplierSelect';
import { PO_ITEMS_GRID, PoLineItem, PoLineItemRow, PoVariantOption } from './PoLineItemRow';
import { PoSummaryCard } from './PoSummaryCard';

const DEFAULT_ADDITIONAL_CHARGES = [
  { id: 'def-1', name: 'Transportation Charges' },
  { id: 'def-2', name: 'Delivery Charges' },
  { id: 'def-3', name: 'Loading' },
  { id: 'def-4', name: 'Unloading' },
];

const DEFAULT_UNITS = [
  { symbol: 'PCS', name: 'Pieces', decimalPlaces: 0 },
  { symbol: 'BOX', name: 'Box', decimalPlaces: 0 },
  { symbol: 'KG', name: 'Kilograms', decimalPlaces: 3 },
  { symbol: 'GRAM', name: 'Gram', decimalPlaces: 2 },
  { symbol: 'LTR', name: 'Litres', decimalPlaces: 3 },
  { symbol: 'ML', name: 'Millilitres', decimalPlaces: 2 },
  { symbol: 'MTR', name: 'Metres', decimalPlaces: 2 },
  { symbol: 'FEET', name: 'Feet', decimalPlaces: 2 },
  { symbol: 'ROLL', name: 'Roll', decimalPlaces: 0 },
];

function addDaysToIso(isoDate: string, days: number): string {
  if (!isoDate || !Number.isFinite(days)) return '';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatReadableDate(isoDate: string): string {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

interface PurchaseOrderFormProps {
  prefill?: any;
  suppliers: any[];
  products: any[];
  branchStateCode: string;
  taxRegime?: 'GST' | 'VAT';
  onClose: () => void;
  onSaved: () => void;
}

export function PurchaseOrderForm({
  prefill,
  suppliers: initialSuppliers,
  products,
  branchStateCode,
  taxRegime = 'GST',
  onClose,
  onSaved,
}: PurchaseOrderFormProps) {
  const { toast } = useToast();
  const [suppliersList, setSuppliersList] = useState<any[]>(initialSuppliers);
  useEffect(() => setSuppliersList(initialSuppliers), [initialSuppliers]);
  const [productsList, setProductsList] = useState<any[]>(products);
  useEffect(() => setProductsList(products), [products]);

  const [supplierMetrics, setSupplierMetrics] = useState<any[]>([]);
  const [availableCharges, setAvailableCharges] = useState<any[]>([]);
  const [availableUnits, setAvailableUnits] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);

  useEffect(() => {
    apiFetch('/purchases/additional-charges')
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.data || [];
        setAvailableCharges(list.filter((c: any) => c.isActive !== false));
      })
      .catch(() => undefined);
    apiFetch('/purchases/suppliers/metrics').then((res) => setSupplierMetrics(res || [])).catch(() => undefined);
    apiFetch('/products/meta/units?activeOnly=true').then((res) => setAvailableUnits(res || [])).catch(() => undefined);
    apiFetch('/products/meta/tax-rates?activeOnly=true').then((res) => setTaxRates(res || [])).catch(() => undefined);
  }, []);

  const defaultTaxRate = useMemo(() => {
    const def = taxRates.find((r) => r.isDefault) || taxRates[0];
    return def ? String(def.rate) : '18';
  }, [taxRates]);

  const activeUnitsList = useMemo(() => {
    const active = availableUnits.filter((u) => u.isActive !== false);
    return active.length ? active : DEFAULT_UNITS;
  }, [availableUnits]);

  const variants: PoVariantOption[] = useMemo(() => {
    const list: PoVariantOption[] = [];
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
        const price = Number(v.purchasePrice || 0);
        list.push({
          id: v.id,
          name: displayName,
          sublabel: [v.sku, matchedUnit, price > 0 ? `Last: ₹${price.toLocaleString('en-IN')}` : '']
            .filter(Boolean)
            .join(' · '),
          label: `${p.name} — ${v.name} (${v.sku})`,
          purchasePrice: price,
          taxRate: Number(v.taxRate?.rate ?? 18),
          isTaxInclusive: Boolean(v.isTaxInclusive ?? p.isTaxInclusive),
          unit: matchedUnit,
        });
      }
    }
    return list;
  }, [productsList, activeUnitsList]);

  const mergedSuppliers = useMemo(() => {
    const map = new Map<string, any>();
    for (const s of suppliersList) map.set(s.id, s);
    for (const m of supplierMetrics) map.set(m.id, { ...map.get(m.id), ...m });
    return Array.from(map.values());
  }, [supplierMetrics, suppliersList]);

  const [clientDocId] = useState<string>(() => prefill?.id || generateUuidV7());
  const [supplierId, setSupplierId] = useState<string>(prefill?.supplierId || '');
  const [orderDate, setOrderDate] = useState<string>(
    prefill?.orderDate ? String(prefill.orderDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
  );
  const [expectedDate, setExpectedDate] = useState<string>(
    prefill?.expectedDate ? String(prefill.expectedDate).slice(0, 10) : '',
  );
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [notes, setNotes] = useState<string>(prefill?.notes || '');

  const [lines, setLines] = useState<PoLineItem[]>(() => {
    if (prefill?.items?.length) {
      return prefill.items.map((i: any) => ({
        variantId: i.variantId,
        itemName: i.itemName || '',
        unit: i.unit || '',
        quantity: i.quantity ? String(i.quantity) : '',
        unitRate: i.unitRate && Number(i.unitRate) > 0 ? String(i.unitRate) : '',
        taxRate: String(i.taxRate ?? '18'),
        isTaxInclusive: Boolean(i.isTaxInclusive),
        requestedQuantity: prefill?.purchaseRequestId ? Number(i.quantity || 0) : undefined,
        purchaseRequestItemId: i.id,
      }));
    }
    return [{ itemName: '', unit: '', quantity: '', unitRate: '', taxRate: '18' }];
  });

  const [charges, setCharges] = useState<
    Array<{ name: string; amount: string; allocationMethod?: 'VALUE' | 'QUANTITY' | 'WEIGHT' }>
  >([]);
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<'PERCENT' | 'AMOUNT'>('PERCENT');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState('');
  const [showExtras, setShowExtras] = useState(false);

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

  const detailsSectionRef = useRef<HTMLDivElement>(null);
  const itemsSectionRef = useRef<HTMLDivElement>(null);

  const selectedSupplier = useMemo(
    () => mergedSuppliers.find((s) => s.id === supplierId),
    [mergedSuppliers, supplierId],
  );

  const computedDueHelper = useMemo(() => {
    if (!selectedSupplier || !orderDate) return '';
    const days = Number(selectedSupplier.creditPeriodDays ?? 30);
    const dueIso = addDaysToIso(orderDate, days);
    return `Terms: ${days} days · Due ${formatReadableDate(dueIso)}`;
  }, [selectedSupplier, orderDate]);

  const expectedDateError =
    expectedDate && orderDate && expectedDate < orderDate
      ? 'Expected delivery date cannot be before Order Date.'
      : undefined;

  const calculation = useMemo(() => {
    try {
      const activeLines = lines.filter((l) => l.itemName && Number(l.quantity) > 0);
      if (!activeLines.length) return null;
      const calcLines: PurchaseCalculationLine[] = activeLines.map((l, idx) => ({
        id: `${l.variantId || 'custom'}-${idx}`,
        quantity: l.quantity || '0',
        rate: l.unitRate || '0',
        taxRate: l.taxRate || '0',
        isTaxInclusive: Boolean(l.isTaxInclusive),
      }));
      const calcCharges: PurchaseCalculationCharge[] = charges.map((c) => ({
        name: c.name,
        amount: c.amount || '0',
        allocationMethod: c.allocationMethod || 'VALUE',
        isTaxable: false,
      }));
      const baseOptions = {
        businessStateCode: branchStateCode || '33',
        supplierStateCode: selectedSupplier?.stateCode || branchStateCode || '33',
        taxRegime,
        pricesIncludeTax: false,
        invoiceDiscountType,
        invoiceDiscountValue: invoiceDiscountValue || '0',
        charges: calcCharges,
      };
      const rawCalc = calculatePurchaseDocument(calcLines, { ...baseOptions, roundOff: '0' });
      const rawGrand = Number(rawCalc.grandTotal || 0);
      const autoRoundOff = (Math.round(rawGrand) - rawGrand).toFixed(2);
      return calculatePurchaseDocument(calcLines, { ...baseOptions, roundOff: autoRoundOff });
    } catch {
      return null;
    }
  }, [lines, charges, invoiceDiscountType, invoiceDiscountValue, selectedSupplier, branchStateCode, taxRegime]);

  const subtotalAmount = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitRate) || 0),
        0,
      ),
    [lines],
  );

  const discountAmount = useMemo(() => {
    const val = Number(invoiceDiscountValue) || 0;
    if (val <= 0) return 0;
    return invoiceDiscountType === 'PERCENT' ? (subtotalAmount * val) / 100 : val;
  }, [invoiceDiscountType, invoiceDiscountValue, subtotalAmount]);

  const isDirty = useMemo(
    () =>
      Boolean(
        supplierId ||
          expectedDate ||
          deliveryAddress.trim() ||
          notes.trim() ||
          charges.length > 0 ||
          Number(invoiceDiscountValue || 0) > 0 ||
          lines.some((l) => l.itemName || l.quantity || l.unitRate),
      ),
    [supplierId, expectedDate, deliveryAddress, notes, charges, invoiceDiscountValue, lines],
  );

  const addEmptyRow = () => {
    setLines((prev) => [
      ...prev,
      { itemName: '', unit: '', quantity: '', unitRate: '', taxRate: defaultTaxRate },
    ]);
  };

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
        const taxRateVal = String(createdVariant.taxRate?.rate ?? defaultTaxRate);
        setLines((prev) => {
          const copy = [...prev];
          if (copy[addItemModalRowIdx]) {
            copy[addItemModalRowIdx] = {
              ...copy[addItemModalRowIdx],
              variantId: createdVariant.id,
              itemName: `${created.name} — ${createdVariant.name} (${createdVariant.sku})`,
              unit: unitSym,
              unitRate: price > 0 ? String(price) : copy[addItemModalRowIdx].unitRate,
              taxRate: taxRateVal,
              isTaxInclusive: false,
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

    if (!supplierId || !orderDate || expectedDateError) {
      detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const validItems = lines.filter(
      (l) => l.itemName.trim() && Number(l.quantity || 0) > 0 && Number(l.unitRate || 0) > 0,
    );
    const hasInvalidRow =
      lines.length === 0 ||
      validItems.length === 0 ||
      lines.some((l) => {
        const hasAny = Boolean(l.itemName.trim() || l.quantity || l.unitRate);
        return (
          hasAny &&
          (!l.itemName.trim() || Number(l.quantity || 0) <= 0 || Number(l.unitRate || 0) <= 0)
        );
      });

    if (hasInvalidRow) {
      itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    try {
      const combinedNotes = [
        deliveryAddress.trim() ? `Ship To: ${deliveryAddress.trim()}` : '',
        notes.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const endpoint = prefill?.id ? `/purchases/orders/${prefill.id}` : '/purchases/orders';
      const saved = await apiFetch(endpoint, {
        method: prefill?.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...(prefill?.id ? {} : { id: clientDocId, chainId: prefill?.chainId }),
          supplierId,
          purchaseRequestId: prefill?.purchaseRequestId,
          orderDate,
          expectedDate: expectedDate || undefined,
          overReceiptTolerance: 5,
          pricesIncludeTax: false,
          invoiceDiscountType,
          invoiceDiscountValue: invoiceDiscountValue || '0',
          roundOff: calculation?.roundOff || '0',
          notes: combinedNotes || undefined,
          version: prefill?.version,
          items: validItems,
          charges,
        }),
      });

      if (shouldSubmit && saved?.id) {
        await apiFetch(`/purchases/orders/${saved.id}/submit`, { method: 'POST' });
      }

      toast({
        type: 'success',
        title: shouldSubmit ? 'Purchase order created' : 'Purchase order saved as draft',
      });
      onSaved();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Could not save purchase order',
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

  const statusUpper = String(prefill?.status || 'DRAFT').toUpperCase();
  const stepperSteps = [
    { label: 'Draft', active: true },
    {
      label: 'Sent',
      active: ['ORDER_PLACED', 'APPROVED', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'CLOSED', 'COMPLETED'].includes(statusUpper),
    },
    {
      label: 'Partially Received',
      active: ['PARTIALLY_RECEIVED', 'CLOSED', 'COMPLETED'].includes(statusUpper),
    },
    {
      label: 'Completed',
      active: ['CLOSED', 'COMPLETED'].includes(statusUpper),
    },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-24">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={handleCancelClick}
              className="min-h-[40px]"
              icon={<ArrowLeft className="w-4 h-4" />}
            >
              Back
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-2xl font-bold text-text-primary leading-tight">
                Purchase Order (PO)
              </h1>
              <StatusBadge status={prefill?.status || 'DRAFT'} />
            </div>
          </div>
        </div>

        {/* Status Stepper */}
        <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stepperSteps.map((step, idx) => (
              <div key={step.label} className="flex items-center gap-2.5">
                <span
                  className={`h-7 w-7 rounded-full inline-flex items-center justify-center text-xs font-semibold shrink-0 ${
                    step.active
                      ? 'bg-accent text-white'
                      : 'bg-surface-secondary text-text-tertiary border border-border'
                  }`}
                >
                  {idx + 1}
                </span>
                <span
                  className={`text-sm font-medium ${
                    step.active ? 'text-text-primary' : 'text-text-tertiary'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {prefill?.purchaseRequestId && (
          <div className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm flex items-center justify-between gap-3 text-accent">
            <span className="inline-flex items-center gap-2 font-medium">
              <Link2 className="w-4 h-4 shrink-0" />
              Created from {prefill.requestNumber || `PR-${String(prefill.purchaseRequestId).slice(0, 6)}`}
            </span>
            <Link
              href="/purchases?tab=requests"
              className="text-sm font-semibold underline hover:opacity-80 shrink-0"
            >
              View
            </Link>
          </div>
        )}
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(320px,3fr)] lg:items-start">
        <div className="space-y-6">
          {/* Card 1: Order Details */}
          <section
            ref={detailsSectionRef}
            className="rounded-xl border border-border bg-surface p-6 shadow-card space-y-5"
          >
            <div className="flex items-center gap-2.5 border-b border-border pb-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                1
              </span>
              <h2 className="font-heading text-lg font-semibold text-text-primary">
                Order Details
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-12 xl:col-span-6">
                <SupplierSelect
                  suppliers={mergedSuppliers}
                  value={supplierId}
                  autoFocus={false}
                  error={submitAttempted && !supplierId ? 'Please select a supplier.' : undefined}
                  onChange={setSupplierId}
                  onSupplierCreated={(created) =>
                    setSuppliersList((prev) => [created, ...prev])
                  }
                />
                {computedDueHelper && (
                  <p className="mt-1 text-xs text-text-tertiary">{computedDueHelper}</p>
                )}
              </div>

              <div className="md:col-span-6 xl:col-span-3 flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text-primary leading-snug">
                  Order Date <span className="text-danger">*</span>
                </label>
                <CalendarPicker
                  mode="date"
                  aria-label="Order Date"
                  value={orderDate}
                  onChange={setOrderDate}
                  placeholder="Select date"
                  className="w-full"
                />
              </div>

              <div className="md:col-span-6 xl:col-span-3 flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text-primary leading-snug">
                  Expected Delivery Date
                </label>
                <CalendarPicker
                  mode="date"
                  aria-label="Expected Delivery Date"
                  value={expectedDate}
                  min={orderDate || undefined}
                  onChange={setExpectedDate}
                  placeholder="Select date"
                  className="w-full"
                />
                {expectedDateError && (
                  <p className="inline-flex items-center gap-1 text-xs font-medium text-danger">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{expectedDateError}</span>
                  </p>
                )}
              </div>

              <div className="md:col-span-6 flex flex-col gap-1.5">
                <label
                  htmlFor="po-ship-to"
                  className="text-sm font-medium text-text-primary leading-snug"
                >
                  Ship To / Delivery Address
                </label>
                <input
                  id="po-ship-to"
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Warehouse or branch delivery address..."
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
              </div>

              <div className="md:col-span-6 flex flex-col gap-1.5">
                <label
                  htmlFor="po-notes-terms"
                  className="text-sm font-medium text-text-primary leading-snug"
                >
                  Notes / Terms
                </label>
                <input
                  id="po-notes-terms"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery instructions or payment terms for this order..."
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
              </div>
            </div>
          </section>

          {/* Card 2: Items Ordered */}
          <section
            ref={itemsSectionRef}
            className="rounded-xl border border-border bg-surface p-6 shadow-card space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  2
                </span>
                <h2 className="font-heading text-lg font-semibold text-text-primary">
                  Items Ordered
                </h2>
              </div>
              <span className="text-xs font-medium text-text-secondary tabular-nums">
                {lines.length} {lines.length === 1 ? 'item added' : 'items added'}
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
                <div className="lg:min-w-[880px]">
                  <div
                    className={`hidden ${PO_ITEMS_GRID} px-2 py-2.5 text-xs font-semibold uppercase tracking-section text-[#4B5563] dark:text-text-secondary border-b border-border`}
                  >
                    <div>Item</div>
                    <div className="text-right">Qty</div>
                    <div>Unit</div>
                    <div className="text-right">Rate (₹)</div>
                    <div>GST %</div>
                    <div className="text-right">Amount (₹)</div>
                    <div />
                  </div>

                  <div className="divide-y divide-border">
                    {lines.map((line, idx) => (
                      <PoLineItemRow
                        key={idx}
                        index={idx}
                        line={line}
                        variants={variants}
                        units={activeUnitsList}
                        taxRates={taxRates}
                        defaultTaxRate={defaultTaxRate}
                        canDelete={lines.length > 1}
                        isLastRow={idx === lines.length - 1}
                        submitAttempted={submitAttempted}
                        onChange={(updated) => {
                          const copy = [...lines];
                          copy[idx] = updated;
                          setLines(copy);
                        }}
                        onRemove={() => setLines(lines.filter((_, i) => i !== idx))}
                        onAddNextRow={addEmptyRow}
                        onAddNewItem={() => openAddItemModal(idx)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              onClick={addEmptyRow}
              className="w-full min-h-[44px] h-11 text-md font-medium border-dashed rounded-lg hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"
              icon={<Plus className="w-4 h-4" />}
            >
              Add another item
            </Button>
          </section>

          {/* Card 3: Discount & Extra Charges */}
          <section className="rounded-xl border border-border bg-surface shadow-card">
            <button
              type="button"
              aria-expanded={showExtras}
              onClick={() => setShowExtras((v) => !v)}
              className="flex w-full items-center justify-between p-6 text-left rounded-xl hover:bg-surface-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  3
                </span>
                <div>
                  <h2 className="font-heading text-lg font-semibold text-text-primary">
                    Discount and Extra Charges (optional)
                  </h2>
                  <p className="text-xs text-text-tertiary">
                    Order-level discount, freight, packing, or internal notes
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-text-tertiary transition-transform duration-200 ${
                  showExtras ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showExtras && (
              <div className="border-t border-border p-6 space-y-5">
                <div className="max-w-sm space-y-1.5">
                  <label className="block text-sm font-medium text-text-primary">
                    Discount type
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={invoiceDiscountValue}
                      onChange={(e) =>
                        setInvoiceDiscountValue(sanitizeDecimalInput(e.target.value))
                      }
                      className="flex-1 h-11 px-3 rounded-lg border border-border bg-surface text-right text-md font-sans tabular-nums text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                    />
                    <div className="inline-flex min-h-[44px] items-stretch rounded-lg border border-border bg-surface-secondary/50 p-[1px]">
                      <button
                        type="button"
                        onClick={() => {
                          if (invoiceDiscountType === 'PERCENT') return;
                          const val = Number(invoiceDiscountValue || 0);
                          if (val > 0 && subtotalAmount > 0) {
                            const pct = Math.min(100, (val / subtotalAmount) * 100);
                            setInvoiceDiscountValue(Number(pct.toFixed(2)).toString());
                          } else if (val > 100) {
                            setInvoiceDiscountValue('100');
                          }
                          setInvoiceDiscountType('PERCENT');
                        }}
                        className={`min-h-[40px] px-3.5 rounded-[7px] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          invoiceDiscountType === 'PERCENT'
                            ? 'bg-accent text-white shadow-subtle'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (invoiceDiscountType === 'AMOUNT') return;
                          const val = Number(invoiceDiscountValue || 0);
                          if (val > 0 && subtotalAmount > 0) {
                            const amt = (subtotalAmount * val) / 100;
                            setInvoiceDiscountValue(Number(amt.toFixed(2)).toString());
                          }
                          setInvoiceDiscountType('AMOUNT');
                        }}
                        className={`min-h-[40px] px-3.5 rounded-[7px] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          invoiceDiscountType === 'AMOUNT'
                            ? 'bg-accent text-white shadow-subtle'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        ₹
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-text-primary">
                      Extra Charges
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="min-h-[40px]"
                      onClick={() =>
                        setCharges((prev) => [
                          ...prev,
                          {
                            name: availableCharges[0]?.name || DEFAULT_ADDITIONAL_CHARGES[0].name,
                            amount: '',
                            allocationMethod: 'VALUE',
                          },
                        ])
                      }
                      icon={<Plus className="w-3.5 h-3.5" />}
                    >
                      Add charge
                    </Button>
                  </div>

                  {charges.map((ch, idx) => {
                    const chargeChoices = availableCharges.length
                      ? availableCharges
                      : DEFAULT_ADDITIONAL_CHARGES;
                    const chargeOptions = [
                      ...(ch.name && !chargeChoices.some((c) => c.name === ch.name)
                        ? [{ value: ch.name, label: ch.name }]
                        : []),
                      ...chargeChoices.map((c) => ({ value: c.name, label: c.name })),
                    ];
                    return (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-[1fr_160px_44px] gap-2 items-center"
                      >
                        <SearchableSelect
                          aria-label={`Charge type ${idx + 1}`}
                          value={ch.name}
                          placeholder="Select charge type..."
                          searchPlaceholder="Search charge..."
                          onChange={(name) => {
                            const copy = [...charges];
                            copy[idx] = { ...copy[idx], name, allocationMethod: 'VALUE' };
                            setCharges(copy);
                          }}
                          options={chargeOptions}
                          className="min-h-[44px] h-11 text-md rounded-lg"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Charge amount ${idx + 1}`}
                          value={ch.amount}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const copy = [...charges];
                            copy[idx] = {
                              ...copy[idx],
                              amount: sanitizeDecimalInput(e.target.value),
                            };
                            setCharges(copy);
                          }}
                          placeholder="0.00"
                          className="h-11 px-3 rounded-lg border border-border bg-surface text-right text-md font-sans tabular-nums text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => setCharges(charges.filter((_, i) => i !== idx))}
                          className="min-h-[40px] min-w-[40px] h-11 w-11 inline-flex items-center justify-center rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          aria-label="Remove charge"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-sm font-medium text-text-primary mb-1.5">
                    Additional Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Any remarks or special terms..."
                    className="w-full rounded-lg border border-border bg-surface p-3 text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Right Summary Card */}
        <div className="lg:sticky lg:top-4 self-start lg:max-h-[calc(100vh-32px)] lg:overflow-y-auto">
          <PoSummaryCard
            calculation={calculation as any}
            subtotalAmount={subtotalAmount}
            discountAmount={discountAmount}
            charges={charges}
            submitting={submitting}
            onCreatePrimary={() => handleSave(true)}
            onSaveDraft={() => handleSave(false)}
            onCancel={handleCancelClick}
          />
        </div>
      </div>

      {/* Mobile Sticky Bottom Bar (< 1024px) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3 lg:hidden">
        <div>
          <div className="text-xs text-text-secondary">Total</div>
          <div className="font-heading text-lg font-bold tabular-nums text-text-primary">
            ₹{Number(calculation?.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <Button
          type="button"
          variant="primary"
          size="lg"
          loading={submitting}
          onClick={() => handleSave(true)}
          className="min-h-[44px]"
        >
          Create Purchase Order
        </Button>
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
            You have unsaved entries on this purchase order. Leaving now will discard them.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelConfirmOpen(false)}>
              Stay on Page
            </Button>
            <Button type="button" variant="danger" onClick={onClose}>
              Discard &amp; Leave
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
              label="Purchase Price (₹)"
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
