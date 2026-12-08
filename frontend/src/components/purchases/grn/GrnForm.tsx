'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { AlertCircle, ArrowLeft, Check, Lock, PackageCheck, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { generateUuidV7 } from '@/lib/uuidv7';
import { formatSupplierDisplayName } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/toast';
import { GrnSummaryCard } from './GrnSummaryCard';

const GRN_ITEMS_GRID =
  'lg:grid lg:grid-cols-[minmax(180px,2.5fr)_84px_84px_84px_140px] xl:grid-cols-[minmax(220px,2.5fr)_90px_90px_90px_150px] lg:items-start lg:gap-4';

interface GrnLineItem {
  variantId?: string;
  purchaseOrderItemId?: string;
  itemName: string;
  sku?: string;
  unit: string;
  ordered: number;
  alreadyReceived: number;
  pending: number;
  overReceiptTolerance: number;
  receivingNow: string;
  unitRate: string;
  taxRate: string;
  shortfallReason: '' | 'NOT_RECEIVED' | 'DAMAGED';
  shortfallRemarks: string;
  isBatchTracked: boolean;
  batchNo: string;
  expiryDate: string;
  isUnlisted?: boolean;
}

interface GrnFormProps {
  prefill?: any;
  suppliers: any[];
  products: any[];
  onClose: () => void;
  onSaved: () => void;
}

function formatReadableDate(value?: string | Date | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatQty(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function GrnForm({
  prefill,
  suppliers,
  products,
  onClose,
  onSaved,
}: GrnFormProps) {
  const { toast } = useToast();

  const [clientDocId] = useState<string>(() => prefill?.id || generateUuidV7());
  const [openPos, setOpenPos] = useState<any[]>([]);
  const [selectedPoId, setSelectedPoId] = useState<string>(prefill?.purchaseOrderId || '');
  const [selectedPo, setSelectedPo] = useState<any>(null);

  const [receivedDate, setReceivedDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [challanNo, setChallanNo] = useState<string>('');
  const [receivedBy, setReceivedBy] = useState<string>('');
  const [warehouse, setWarehouse] = useState<string>('');
  const [notes, setNotes] = useState<string>(prefill?.notes || '');

  const [lines, setLines] = useState<GrnLineItem[]>([]);
  const [touchedRows, setTouchedRows] = useState<Record<number, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [overReceiptModalOpen, setOverReceiptModalOpen] = useState<{
    open: boolean;
    shouldPost: boolean;
  }>({ open: false, shouldPost: true });

  const orderSectionRef = useRef<HTMLDivElement>(null);
  const itemsSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch('/purchases/orders?limit=100')
      .then((res) => {
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        const active = list.filter((po: any) =>
          ['ORDER_PLACED', 'APPROVED', 'PENDING_APPROVAL', 'PARTIALLY_RECEIVED'].includes(po.status),
        );
        setOpenPos(active);
      })
      .catch(() => setOpenPos([]));
  }, []);

  const populateFromPo = (po: any) => {
    setSelectedPo(po);
    const poItems: GrnLineItem[] = (po.items || []).map((item: any) => {
      const ordered = Number(item.quantity || 0);
      const alreadyReceived = Number(item.receivedQuantity || 0);
      const pending = Math.max(0, ordered - alreadyReceived);
      const itemName =
        item.itemName ||
        [item.variant?.product?.name, item.variant?.name].filter(Boolean).join(' — ') ||
        'Item';
      return {
        variantId: item.variantId,
        purchaseOrderItemId: item.id,
        itemName,
        sku: item.variant?.sku || '',
        unit: item.unit || item.variant?.product?.unit?.symbol || 'PCS',
        ordered,
        alreadyReceived,
        pending,
        overReceiptTolerance: Number(
          item.overReceiptTolerance ??
            item.variant?.overReceiptTolerance ??
            po.overReceiptTolerance ??
            5,
        ),
        receivingNow: pending > 0 ? String(pending) : '',
        unitRate: String(item.unitRate ?? 0),
        taxRate: String(item.taxRate ?? item.variant?.taxRate?.rate ?? 0),
        shortfallReason: '',
        shortfallRemarks: '',
        isBatchTracked: Boolean(item.variant?.product?.isBatchTracked || item.variant?.isBatchTracked),
        batchNo: '',
        expiryDate: '',
      };
    });
    setLines(poItems);
  };

  useEffect(() => {
    if (!selectedPoId) {
      setSelectedPo(null);
      if (!prefill?.items?.length) setLines([]);
      return;
    }
    const cached = openPos.find((p) => p.id === selectedPoId);
    if (cached?.items?.length) {
      populateFromPo(cached);
    }
    apiFetch(`/purchases/orders/${selectedPoId}`)
      .then((fullPo) => {
        if (fullPo) populateFromPo(fullPo);
      })
      .catch(() => undefined);
  }, [selectedPoId, openPos]);

  const poOptions = useMemo(
    () =>
      openPos.map((po) => ({
        value: po.id,
        label: po.orderNumber || 'Purchase Order',
        sublabel: `${formatSupplierDisplayName(po.supplier) || 'Supplier'} · ${formatReadableDate(po.orderDate)}`,
      })),
    [openPos],
  );

  const productOptions = useMemo(() => {
    const list: Array<{ value: string; label: string; sublabel: string; unit: string }> = [];
    for (const p of products) {
      for (const v of p.variants || []) {
        const displayName = v.name && v.name !== 'Standard' ? `${p.name} — ${v.name}` : p.name;
        list.push({
          value: v.id,
          label: displayName,
          sublabel: [v.sku, p.unit?.symbol].filter(Boolean).join(' · '),
          unit: p.unit?.symbol || 'PCS',
        });
      }
    }
    return list;
  }, [products]);

  const selectedSupplier = useMemo(() => {
    if (selectedPo?.supplier) return selectedPo.supplier;
    if (selectedPo?.supplierId) {
      return suppliers.find((s) => s.id === selectedPo.supplierId) || null;
    }
    return null;
  }, [selectedPo, suppliers]);

  const supplierDisplayName = selectedSupplier
    ? formatSupplierDisplayName(selectedSupplier)
    : 'Auto-filled from PO';

  const receivingNowTotal = useMemo(
    () => lines.reduce((sum, l) => sum + (Number(l.receivingNow) || 0), 0),
    [lines],
  );

  const pendingAfterTotal = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + Math.max(0, l.pending - (Number(l.receivingNow) || 0)),
        0,
      ),
    [lines],
  );

  const isFullyReceived = lines.length > 0 && pendingAfterTotal === 0 && receivingNowTotal > 0;
  const poResultLabel = isFullyReceived ? 'Fully Received' : 'Partially Received';

  const overReceiptLines = useMemo(
    () =>
      lines.filter(
        (l) => !l.isUnlisted && Number(l.receivingNow || 0) > l.pending,
      ),
    [lines],
  );

  const isDirty = useMemo(
    () =>
      Boolean(
        selectedPoId ||
          challanNo.trim() ||
          receivedBy.trim() ||
          warehouse.trim() ||
          notes.trim() ||
          lines.some((l) => Number(l.receivingNow || 0) > 0),
      ),
    [selectedPoId, challanNo, receivedBy, warehouse, notes, lines],
  );

  const handleFillAllPending = () => {
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        receivingNow: l.pending > 0 ? String(l.pending) : l.receivingNow,
      })),
    );
  };

  const handleAddUnlistedItem = () => {
    setLines((prev) => [
      ...prev,
      {
        itemName: '',
        unit: 'PCS',
        ordered: 0,
        alreadyReceived: 0,
        pending: 0,
        overReceiptTolerance: 5,
        receivingNow: '',
        unitRate: '0',
        taxRate: '0',
        shortfallReason: '',
        shortfallRemarks: '',
        isBatchTracked: false,
        batchNo: '',
        expiryDate: '',
        isUnlisted: true,
      },
    ]);
  };

  const executeSubmit = async (shouldPost: boolean) => {
    const validLines = lines.filter((l) => Number(l.receivingNow || 0) > 0 && l.itemName.trim());
    setSubmitting(true);
    try {
      const shortfallNotes = lines
        .filter((l) => !l.isUnlisted && Number(l.receivingNow || 0) < l.pending && l.shortfallReason)
        .map((l) => {
          const diff = formatQty(l.pending - Number(l.receivingNow || 0));
          const reasonLabel =
            l.shortfallReason === 'DAMAGED' ? 'Damaged' : 'Product Not Received';
          const remarkPart =
            l.shortfallReason === 'DAMAGED' && l.shortfallRemarks.trim()
              ? ` — ${l.shortfallRemarks.trim()}`
              : '';
          return `${l.itemName}: ${reasonLabel} (${diff} ${l.unit})${remarkPart}`;
        });

      const metaParts = [
        challanNo.trim() ? `Challan #: ${challanNo.trim()}` : '',
        receivedBy.trim() ? `Received By: ${receivedBy.trim()}` : '',
        warehouse.trim() ? `Warehouse: ${warehouse.trim()}` : '',
        ...validLines
          .filter((l) => l.batchNo.trim())
          .map((l) =>
            [
              `${l.itemName}:`,
              l.batchNo ? `Batch: ${l.batchNo}` : '',
              l.expiryDate ? `Exp: ${l.expiryDate}` : '',
            ]
              .filter(Boolean)
              .join(' '),
          ),
        shortfallNotes.length ? `Shortfalls: ${shortfallNotes.join('; ')}` : '',
        notes.trim(),
      ].filter(Boolean);

      const endpoint = prefill?.id ? `/purchases/grns/${prefill.id}` : '/purchases/grns';
      const saved = await apiFetch(endpoint, {
        method: prefill?.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...(prefill?.id ? {} : { id: clientDocId, chainId: selectedPo?.chainId || prefill?.chainId }),
          supplierId: selectedPo.supplierId,
          purchaseOrderId: selectedPo.id,
          grnDate: receivedDate,
          post: prefill?.id ? undefined : shouldPost,
          version: prefill?.version,
          notes: metaParts.join(' · ') || undefined,
          items: validLines.map((l) => ({
            variantId: l.variantId || undefined,
            itemName: l.itemName.trim(),
            unit: l.unit || 'PCS',
            purchaseOrderItemId: l.purchaseOrderItemId,
            quantity: l.receivingNow,
            unitCost: l.unitRate || '0',
            landedCost: l.unitRate || '0',
            taxRate: l.taxRate || '0',
          })),
        }),
      });
      if (prefill?.id && shouldPost && saved?.id) {
        await apiFetch(`/purchases/grns/${saved.id}/post`, { method: 'POST' });
      }

      toast({
        type: 'success',
        title: shouldPost ? 'Receipt confirmed & stock updated' : 'GRN saved as draft',
      });
      onSaved();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Could not save GRN',
        message: err.message,
      });
    } finally {
      setSubmitting(false);
      setOverReceiptModalOpen({ open: false, shouldPost: true });
    }
  };

  const handleSaveAttempt = (shouldPost: boolean) => {
    setSubmitAttempted(true);

    if (!selectedPoId || !selectedPo || !receivedDate) {
      orderSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const validLines = lines.filter((l) => Number(l.receivingNow || 0) > 0 && l.itemName.trim());
    if (validLines.length === 0) {
      itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const missingReason = lines.some(
      (l) => !l.isUnlisted && Number(l.receivingNow || 0) < l.pending && !l.shortfallReason,
    );
    if (missingReason) {
      itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (overReceiptLines.length > 0) {
      setOverReceiptModalOpen({ open: true, shouldPost });
      return;
    }

    executeSubmit(shouldPost);
  };

  const handleCancelClick = () => {
    if (isDirty) setCancelConfirmOpen(true);
    else onClose();
  };

  const poStatusUpper = String(selectedPo?.status || 'ORDER_PLACED').toUpperCase();
  const currentStepIdx =
    poStatusUpper === 'CLOSED' || poStatusUpper === 'COMPLETED'
      ? 2
      : poStatusUpper === 'PARTIALLY_RECEIVED'
        ? 1
        : 0;

  const stepperSteps = [
    { label: 'Order Placed' },
    { label: 'Partially Received' },
    { label: 'Fully Received' },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-24">
      {/* Page Header */}
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <Button
            type="button"
            size="md"
            variant="secondary"
            onClick={handleCancelClick}
            className="min-h-[40px] shrink-0"
            icon={<ArrowLeft className="w-4 h-4" />}
          >
            Back
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-2xl font-bold text-text-primary leading-tight">
                Goods Received Note (GRN)
              </h1>
              <StatusBadge status={selectedPo?.status || 'ORDER_PLACED'} />
            </div>
            <p className="mt-1 text-sm text-text-secondary">
              Record the goods that arrived. Stock increases when you confirm.
            </p>
          </div>
        </div>

        {/* Status Stepper with Connecting Line */}
        <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            {stepperSteps.map((step, idx) => {
              const isCompleted = idx < currentStepIdx;
              const isCurrent = idx === currentStepIdx;
              return (
                <React.Fragment key={step.label}>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={clsx(
                        'h-7 w-7 rounded-full inline-flex items-center justify-center text-xs font-semibold shrink-0',
                        isCompleted
                          ? 'bg-success text-white'
                          : isCurrent
                            ? 'bg-accent text-white'
                            : 'bg-surface-secondary text-text-tertiary border border-border',
                      )}
                    >
                      {isCompleted ? <Check className="w-4 h-4" /> : idx + 1}
                    </span>
                    <span
                      className={clsx(
                        'text-sm font-medium',
                        isCurrent || isCompleted ? 'text-text-primary' : 'text-text-tertiary',
                      )}
                    >
                      {step.label}
                    </span>
                  </div>
                  {idx < stepperSteps.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="hidden sm:block flex-1 h-0.5 mx-4 bg-border"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(300px,3fr)] lg:items-start">
        <div className="space-y-6 min-w-0">
          {/* Card 1: Order Reference */}
          <section
            ref={orderSectionRef}
            className="rounded-xl border border-border bg-surface p-6 shadow-card space-y-5"
          >
            <div className="flex items-center gap-2.5 border-b border-border pb-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                1
              </span>
              <h2 className="font-heading text-lg font-semibold text-text-primary">
                Order Reference
              </h2>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
              <div className="flex flex-col gap-1.5 min-w-0">
                <label className="text-sm font-medium text-text-primary leading-snug">
                  Purchase Order <span className="text-danger">*</span>
                </label>
                <SearchableSelect
                  aria-label="Purchase Order"
                  value={selectedPoId}
                  onChange={setSelectedPoId}
                  options={poOptions}
                  placeholder="Select an open Purchase Order..."
                  searchPlaceholder="Search PO number or supplier..."
                  error={submitAttempted && !selectedPoId ? 'Select a Purchase Order.' : undefined}
                  className="min-h-[44px] h-11 rounded-lg"
                />
              </div>

              <div className="flex flex-col gap-1.5 min-w-0">
                <label className="text-sm font-medium text-text-primary leading-snug">
                  Supplier
                </label>
                <div className="h-11 px-3 rounded-lg border border-border bg-surface-secondary/70 flex items-center justify-between gap-2 text-md text-text-primary font-medium">
                  <span title={supplierDisplayName} className="truncate">
                    {supplierDisplayName}
                  </span>
                  <Lock className="w-4 h-4 text-text-secondary shrink-0" aria-label="Locked to PO supplier" />
                </div>
                {selectedSupplier && (
                  <p className="text-xs text-text-tertiary">
                    Payment terms: {Number(selectedSupplier.creditPeriodDays ?? 30)} days
                  </p>
                )}
              </div>
            </div>

            {selectedPo && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-start rounded-xl border border-border bg-surface-secondary/40 p-4">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-text-tertiary">PO Number</div>
                  <div className="mt-1 min-h-[28px] flex items-center text-md font-semibold text-text-primary tabular-nums">
                    {selectedPo.orderNumber}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-text-tertiary">Order Date</div>
                  <div className="mt-1 min-h-[28px] flex items-center text-md font-semibold text-text-primary tabular-nums">
                    {formatReadableDate(selectedPo.orderDate)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-text-tertiary">Expected Delivery</div>
                  <div className="mt-1 min-h-[28px] flex items-center text-md font-semibold text-text-primary tabular-nums">
                    {formatReadableDate(selectedPo.expectedDate)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-text-tertiary">Status</div>
                  <div className="mt-1 min-h-[28px] flex items-center">
                    <StatusBadge status={selectedPo.status} />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Card 2: Receipt Details */}
          <section className="rounded-xl border border-border bg-surface p-6 shadow-card space-y-5">
            <div className="flex items-center gap-2.5 border-b border-border pb-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                2
              </span>
              <h2 className="font-heading text-lg font-semibold text-text-primary">
                Receipt Details
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-3 flex flex-col gap-1.5 min-w-0">
                <label className="text-sm font-medium text-text-primary leading-snug whitespace-nowrap">
                  GRN Number
                </label>
                <input
                  type="text"
                  readOnly
                  value="Auto-generated"
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface-secondary/70 text-md text-text-primary font-medium focus-visible:outline-none"
                />
              </div>

              <div className="md:col-span-3 flex flex-col gap-1.5 min-w-0">
                <label className="text-sm font-medium text-text-primary leading-snug whitespace-nowrap">
                  Received Date <span className="text-danger">*</span>
                </label>
                <CalendarPicker
                  mode="date"
                  aria-label="Received Date"
                  value={receivedDate}
                  onChange={setReceivedDate}
                  placeholder="Select date"
                  className="w-full"
                />
              </div>

              <div className="md:col-span-3 flex flex-col gap-1.5 min-w-0">
                <label
                  htmlFor="grn-challan"
                  className="text-sm font-medium text-text-primary leading-snug whitespace-nowrap"
                >
                  Challan / Invoice No.
                </label>
                <input
                  id="grn-challan"
                  type="text"
                  value={challanNo}
                  onChange={(e) => setChallanNo(e.target.value)}
                  placeholder="e.g. DC-4082"
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
              </div>

              <div className="md:col-span-3 flex flex-col gap-1.5 min-w-0">
                <label
                  htmlFor="grn-received-by"
                  className="text-sm font-medium text-text-primary leading-snug whitespace-nowrap"
                >
                  Received By
                </label>
                <input
                  id="grn-received-by"
                  type="text"
                  value={receivedBy}
                  onChange={(e) => setReceivedBy(e.target.value)}
                  placeholder="Staff name"
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
              </div>

              <div className="md:col-span-6 flex flex-col gap-1.5 min-w-0">
                <label
                  htmlFor="grn-warehouse"
                  className="text-sm font-medium text-text-primary leading-snug whitespace-nowrap"
                >
                  Warehouse
                </label>
                <input
                  id="grn-warehouse"
                  type="text"
                  value={warehouse}
                  onChange={(e) => setWarehouse(e.target.value)}
                  placeholder="e.g. Main Store, Bay B"
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
              </div>

              <div className="md:col-span-6 flex flex-col gap-1.5 min-w-0">
                <label
                  htmlFor="grn-notes"
                  className="text-sm font-medium text-text-primary leading-snug whitespace-nowrap"
                >
                  Notes
                </label>
                <input
                  id="grn-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any delivery remarks or condition notes..."
                  className="w-full h-11 px-3 rounded-lg border border-border bg-surface text-md text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
              </div>
            </div>
          </section>

          {/* Card 3: Items Received */}
          <section
            ref={itemsSectionRef}
            className="rounded-xl border border-border bg-surface p-6 shadow-card space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  3
                </span>
                <h2 className="font-heading text-lg font-semibold text-text-primary">
                  Items Received
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-text-secondary tabular-nums">
                  {lines.length} {lines.length === 1 ? 'item' : 'items'}
                </span>
                {lines.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleFillAllPending}
                    className="min-h-[40px]"
                    icon={<PackageCheck className="w-4 h-4" />}
                  >
                    Fill all pending
                  </Button>
                )}
              </div>
            </div>

            {submitAttempted && receivingNowTotal <= 0 && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-danger">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Enter a Receiving Now quantity greater than 0 for at least one item.</span>
              </p>
            )}

            {lines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 px-4 text-center">
                <p className="text-sm text-text-secondary">
                  Select an open Purchase Order above to load its ordered items.
                </p>
              </div>
            ) : (
              <div>
                {/* Desktop Fixed Header (no horizontal scroll on desktop) */}
                <div
                  className={`hidden ${GRN_ITEMS_GRID} px-2 py-2.5 text-xs font-semibold uppercase tracking-section text-[#4B5563] dark:text-text-secondary border-b border-border`}
                >
                  <div className="min-w-0">Item</div>
                  <div className="min-w-0 text-right">Ordered</div>
                  <div className="min-w-0 text-right">Received</div>
                  <div className="min-w-0 text-right">Pending</div>
                  <div className="min-w-0 text-right">Receiving Now</div>
                </div>

                <div className="divide-y divide-border">
                  {lines.map((line, idx) => {
                    const recQty = Number(line.receivingNow || 0);
                    const isOver = !line.isUnlisted && recQty > line.pending;
                    const maxAllowedWithTol = line.isUnlisted
                      ? Infinity
                      : Math.max(
                          0,
                          line.ordered * (1 + line.overReceiptTolerance / 100) -
                            line.alreadyReceived,
                        );
                    const exceedsTolerance =
                      !line.isUnlisted && recQty > maxAllowedWithTol + 0.0001;
                    const isShort = !line.isUnlisted && recQty < line.pending;
                    const overBy = recQty - line.pending;
                    const shortBy = line.pending - recQty;
                    const pendingAfterRow = Math.max(0, line.pending - recQty);
                    const showQtyError =
                      (touchedRows[idx] || submitAttempted) &&
                      receivingNowTotal <= 0 &&
                      recQty <= 0;
                    const showReasonError =
                      (touchedRows[idx] || submitAttempted) && isShort && !line.shortfallReason;

                    return (
                      <div
                        key={idx}
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            setTouchedRows((prev) => ({ ...prev, [idx]: true }));
                          }
                        }}
                        className="py-3 space-y-2"
                      >
                        {/* Desktop Row */}
                        <div className={`hidden ${GRN_ITEMS_GRID} px-2`}>
                          <div className="min-w-0">
                            {line.isUnlisted ? (
                              <SearchableSelect
                                aria-label={`Unlisted item ${idx + 1}`}
                                value={line.variantId || line.itemName}
                                allowCustom
                                customLabelPrefix="Others"
                                placeholder="Select or type item..."
                                options={productOptions}
                                onChange={(val) => {
                                  const matched = productOptions.find((p) => p.value === val);
                                  const copy = [...lines];
                                  copy[idx] = {
                                    ...copy[idx],
                                    variantId: matched ? matched.value : undefined,
                                    itemName: matched ? matched.label : val,
                                    sku: matched ? matched.sublabel : '',
                                    unit: matched ? matched.unit : copy[idx].unit,
                                  };
                                  setLines(copy);
                                }}
                                className="min-h-[44px] h-11 rounded-lg"
                              />
                            ) : (
                              <div title={line.itemName} className="py-0.5 min-w-0">
                                <p className="text-md font-medium text-text-primary line-clamp-2 leading-snug">
                                  {line.itemName}
                                </p>
                                <p className="text-xs text-text-tertiary line-clamp-1">
                                  {[line.sku, line.unit].filter(Boolean).join(' · ')}
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 h-11 flex items-center justify-end text-md font-sans tabular-nums text-text-secondary">
                            {formatQty(line.ordered)}
                          </div>

                          <div className="min-w-0 h-11 flex items-center justify-end text-md font-sans tabular-nums text-text-secondary">
                            {formatQty(line.alreadyReceived)}
                          </div>

                          <div className="min-w-0 h-11 flex items-center justify-end text-md font-sans tabular-nums font-semibold text-text-primary">
                            {formatQty(line.pending)}
                          </div>

                          <div className="min-w-0 flex items-start gap-2">
                            <div className="flex-1 min-w-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Receiving now for ${line.itemName || `row ${idx + 1}`}`}
                                placeholder="0"
                                value={line.receivingNow}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => {
                                  const copy = [...lines];
                                  copy[idx] = {
                                    ...copy[idx],
                                    receivingNow: sanitizeDecimalInput(e.target.value),
                                  };
                                  setLines(copy);
                                }}
                                className={clsx(
                                  'w-full h-11 px-3 rounded-lg border bg-blue-50/70 dark:bg-blue-950/30 text-right text-md font-sans tabular-nums text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent',
                                  isOver
                                    ? 'border-danger'
                                    : showQtyError
                                      ? 'border-danger'
                                      : 'border-border',
                                )}
                              />
                              {!line.isUnlisted && (
                                <p className="mt-1 text-xs text-text-tertiary text-right tabular-nums">
                                  {formatQty(pendingAfterRow)} pending after this
                                </p>
                              )}
                            </div>
                            {line.isUnlisted && (
                              <button
                                type="button"
                                disabled={lines.length <= 1}
                                onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                                aria-label={`Remove row ${idx + 1}`}
                                className="min-h-[40px] min-w-[40px] h-11 w-10 shrink-0 inline-flex items-center justify-center rounded-lg text-text-secondary hover:text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 disabled:pointer-events-none transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Mobile & Tablet Stacked Card (<= 768px) */}
                        <div className="lg:hidden space-y-3 py-1">
                          <div className="flex items-start justify-between gap-2">
                            <div title={line.itemName} className="min-w-0">
                              <div className="text-md font-semibold text-text-primary line-clamp-2">
                                {line.itemName || `Item #${idx + 1}`}
                              </div>
                              <div className="text-xs text-text-tertiary">
                                {[line.sku, line.unit].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                            {line.isUnlisted && (
                              <button
                                type="button"
                                disabled={lines.length <= 1}
                                onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                                aria-label={`Remove row ${idx + 1}`}
                                className="min-h-[40px] min-w-[40px] h-10 w-10 inline-flex items-center justify-center rounded-lg text-text-secondary hover:text-danger disabled:opacity-30"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-secondary/50 p-2.5 text-xs">
                            <div>
                              <div className="text-text-tertiary">Ordered</div>
                              <div className="font-semibold text-text-primary tabular-nums">
                                {formatQty(line.ordered)}
                              </div>
                            </div>
                            <div>
                              <div className="text-text-tertiary">Received</div>
                              <div className="font-semibold text-text-primary tabular-nums">
                                {formatQty(line.alreadyReceived)}
                              </div>
                            </div>
                            <div>
                              <div className="text-text-tertiary">Pending</div>
                              <div className="font-semibold text-text-primary tabular-nums">
                                {formatQty(line.pending)}
                              </div>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-text-secondary mb-1">
                              Receiving Now
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0"
                              value={line.receivingNow}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => {
                                const copy = [...lines];
                                copy[idx] = {
                                  ...copy[idx],
                                  receivingNow: sanitizeDecimalInput(e.target.value),
                                };
                                setLines(copy);
                              }}
                              className="w-full h-11 px-3 rounded-lg border border-border bg-blue-50/70 dark:bg-blue-950/30 text-right text-md font-sans tabular-nums"
                            />
                            {!line.isUnlisted && (
                              <p className="mt-1 text-xs text-text-tertiary tabular-nums">
                                {formatQty(pendingAfterRow)} pending after this
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Partial Acceptance / Shortfall Reason + Batch/Expiry */}
                        {(isShort || line.isBatchTracked) && (
                          <div className="px-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            {isShort && (
                              <>
                                <div className="flex flex-col gap-1">
                                  <label className="text-xs font-medium text-text-secondary">
                                    Reason for partially accepted / not received ({formatQty(shortBy)} {line.unit}) <span className="text-danger">*</span>
                                  </label>
                                  <SearchableSelect
                                    aria-label={`Shortfall reason for ${line.itemName}`}
                                    value={line.shortfallReason}
                                    placeholder="Select reason..."
                                    onChange={(val) => {
                                      const copy = [...lines];
                                      copy[idx] = { ...copy[idx], shortfallReason: val as any };
                                      setLines(copy);
                                    }}
                                    options={[
                                      { value: 'NOT_RECEIVED', label: 'Product Not Received' },
                                      { value: 'DAMAGED', label: 'Damaged' },
                                    ]}
                                    error={showReasonError ? 'Select a reason for the remaining quantity' : undefined}
                                    className="min-h-[44px] h-11 rounded-lg"
                                  />
                                </div>
                                {line.shortfallReason === 'DAMAGED' && (
                                  <div className="flex flex-col gap-1">
                                    <label className="text-xs font-medium text-text-secondary">
                                      Damage Remarks (Optional)
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="Describe damage..."
                                      value={line.shortfallRemarks}
                                      onChange={(e) => {
                                        const copy = [...lines];
                                        copy[idx] = { ...copy[idx], shortfallRemarks: e.target.value };
                                        setLines(copy);
                                      }}
                                      className="h-11 px-3 rounded-lg border border-border bg-surface text-md"
                                    />
                                  </div>
                                )}
                              </>
                            )}
                            {line.isBatchTracked && (
                              <>
                                <div className="flex flex-col gap-1">
                                  <label className="text-xs font-medium text-text-secondary">
                                    Batch / Lot No.
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Batch number"
                                    value={line.batchNo}
                                    onChange={(e) => {
                                      const copy = [...lines];
                                      copy[idx] = { ...copy[idx], batchNo: e.target.value };
                                      setLines(copy);
                                    }}
                                    className="h-11 px-3 rounded-lg border border-border bg-surface text-md"
                                  />
                                </div>
                                <div className="flex flex-col gap-1">
                                  <label className="text-xs font-medium text-text-secondary">
                                    Expiry Date
                                  </label>
                                  <CalendarPicker
                                    mode="date"
                                    value={line.expiryDate}
                                    onChange={(val) => {
                                      const copy = [...lines];
                                      copy[idx] = { ...copy[idx], expiryDate: val };
                                      setLines(copy);
                                    }}
                                    placeholder="Select date"
                                    className="w-full"
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        )}

                        {isShort && (
                          <p className="px-2 inline-flex items-center gap-1.5 text-xs font-medium text-warning">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Short by {formatQty(shortBy)} ({formatQty(shortBy)} remaining on PO)
                            </span>
                          </p>
                        )}

                        {isOver && (
                          <p className="px-2 inline-flex items-center gap-1.5 text-xs font-medium text-danger">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {exceedsTolerance
                                ? `Exceeds ${line.overReceiptTolerance}% over-receipt tolerance (max ${formatQty(maxAllowedWithTol)} allowed)`
                                : `You are receiving ${formatQty(overBy)} more than ordered`}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              onClick={handleAddUnlistedItem}
              className="w-full min-h-[44px] h-11 text-md font-medium border-dashed rounded-lg hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"
              icon={<Plus className="w-4 h-4" />}
            >
              Add unlisted item
            </Button>
          </section>
        </div>

        {/* Sticky Right Summary Card */}
        <div className="lg:sticky lg:top-4 self-start lg:max-h-[calc(100vh-32px)] lg:overflow-y-auto">
          <GrnSummaryCard
            totalItems={lines.length}
            receivingNowTotal={receivingNowTotal}
            pendingAfterTotal={pendingAfterTotal}
            poResultLabel={poResultLabel}
            isFullyReceived={isFullyReceived}
            submitting={submitting}
            onConfirmReceipt={() => handleSaveAttempt(true)}
            onSaveDraft={() => handleSaveAttempt(false)}
            onCancel={handleCancelClick}
          />
        </div>
      </div>

      {/* Mobile Sticky Bottom Bar (< 1024px) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3 lg:hidden">
        <div>
          <div className="text-xs text-text-secondary">Receiving Now</div>
          <div className="font-heading text-lg font-bold tabular-nums text-text-primary">
            {formatQty(receivingNowTotal)} ({poResultLabel})
          </div>
        </div>
        <Button
          type="button"
          variant="primary"
          size="lg"
          loading={submitting}
          onClick={() => handleSaveAttempt(true)}
          className="min-h-[44px]"
        >
          Confirm Receipt
        </Button>
      </div>

      {/* Over-Receipt Confirmation Modal */}
      <Modal
        isOpen={overReceiptModalOpen.open}
        onClose={() => setOverReceiptModalOpen({ open: false, shouldPost: true })}
        title="Confirm extra quantity?"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            You are receiving more than the ordered quantity on {overReceiptLines.length}{' '}
            {overReceiptLines.length === 1 ? 'item' : 'items'}. Do you want to proceed?
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOverReceiptModalOpen({ open: false, shouldPost: true })}
            >
              Review Quantities
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={submitting}
              onClick={() => executeSubmit(overReceiptModalOpen.shouldPost)}
            >
              Confirm &amp; Proceed
            </Button>
          </div>
        </div>
      </Modal>

      {/* Cancel Confirmation Modal */}
      <Modal
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        title="Discard unsaved changes?"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            You have unsaved entries on this Goods Received Note. Leaving now will discard them.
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
    </div>
  );
}
