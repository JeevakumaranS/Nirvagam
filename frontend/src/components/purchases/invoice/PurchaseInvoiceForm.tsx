'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Download,
  Info,
  Link2,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  calculatePurchaseDocument,
  PurchaseCalculationCharge,
  PurchaseCalculationLine,
} from '@nirvagam/shared';
import { apiFetch } from '@/lib/api';
import { generateUuidV7 } from '@/lib/uuidv7';
import { formatSupplierDisplayName } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Modal } from '@/components/ui/modal';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useToast } from '@/components/ui/toast';
import { SupplierSelect } from './SupplierSelect';
import {
  INVOICE_ITEMS_GRID,
  InvoiceLineItem,
  LineItemRow,
  VariantOption,
} from './LineItemRow';
import { SummaryCard } from './SummaryCard';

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

function diffDaysBetween(fromIso: string, toIso: string): number | null {
  if (!fromIso || !toIso) return null;
  const a = new Date(`${fromIso}T00:00:00`).getTime();
  const b = new Date(`${toIso}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function formatPurchaseDate(value?: string | Date | null) {
  return value ? new Date(value).toLocaleDateString() : '—';
}

interface PurchaseInvoiceFormProps {
  initialMode?: 'DIRECT' | 'AGAINST_PO_GRN';
  prefill?: any;
  suppliers: any[];
  products: any[];
  branchStateCode: string;
  taxRegime?: 'GST' | 'VAT';
  onClose: () => void;
  onSaved: () => void;
}

export function PurchaseInvoiceForm({
  initialMode = 'DIRECT',
  prefill,
  suppliers: initialSuppliers,
  products,
  branchStateCode,
  taxRegime = 'GST',
  onClose,
  onSaved,
}: PurchaseInvoiceFormProps) {
  const { toast } = useToast();
  const [suppliersList, setSuppliersList] = useState<any[]>(initialSuppliers);
  useEffect(() => setSuppliersList(initialSuppliers), [initialSuppliers]);
  const [productsList, setProductsList] = useState<any[]>(products);
  useEffect(() => setProductsList(products), [products]);

  const [clientDocId] = useState<string>(() => prefill?.id || generateUuidV7());
  const [mode, setMode] = useState<'DIRECT' | 'AGAINST_PO_GRN'>(initialMode);
  const [supplierId, setSupplierId] = useState('');
  const [supplierBillNumber, setSupplierBillNumber] = useState('');
  const [docDate, setDocDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [dueDateTouched, setDueDateTouched] = useState(false);
  const [postImmediately, setPostImmediately] = useState(true);
  const [notes, setNotes] = useState('');

  const [lines, setLines] = useState<InvoiceLineItem[]>([
    { itemName: '', unit: '', quantity: '', unitRate: '', taxRate: '18' },
  ]);
  const [charges, setCharges] = useState<
    Array<{ name: string; amount: string; allocationMethod?: 'VALUE' | 'QUANTITY' | 'WEIGHT' }>
  >([]);
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<'PERCENT' | 'AMOUNT'>('PERCENT');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState('');
  const [showExtras, setShowExtras] = useState(false);

  const [availableCharges, setAvailableCharges] = useState<any[]>([]);
  const [availableUnits, setAvailableUnits] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const [supplierMetrics, setSupplierMetrics] = useState<any[]>([]);
  const [linkedOrder, setLinkedOrder] = useState<any>(null);
  const [linkedGrns, setLinkedGrns] = useState<any[]>([]);

  const [pendingInvoiceFile, setPendingInvoiceFile] = useState<File | null>(null);
  const [billFileError, setBillFileError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [savedInvoiceId, setSavedInvoiceId] = useState<string | null>(null);
  const [savedInvoiceStatus, setSavedInvoiceStatus] = useState('');
  const [savedBalance, setSavedBalance] = useState(0);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK_TRANSFER' | 'UPI' | 'CHEQUE'>('BANK_TRANSFER');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    supplier?: string;
    billNumber?: string;
    billDate?: string;
    dueDate?: string;
    lineErrors: Record<number, string>;
  }>({ lineErrors: {} });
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

  const supplierSectionRef = useRef<HTMLDivElement>(null);
  const billNumberInputRef = useRef<HTMLInputElement>(null);
  const itemsSectionRef = useRef<HTMLDivElement>(null);

  const isLinkedInvoice = Boolean(
    prefill?.purchaseOrderId || prefill?.grnIds?.length,
  );

  const defaultTaxRate = useMemo(() => {
    const def = taxRates.find((r) => r.isDefault) || taxRates[0];
    return def ? String(def.rate) : '18';
  }, [taxRates]);

  const variants: VariantOption[] = useMemo(() => {
    const list: VariantOption[] = [];
    for (const p of productsList) {
      for (const v of p.variants || []) {
        const displayName = v.name && v.name !== 'Standard' ? `${p.name} — ${v.name}` : p.name;
        const unitSym = p.unit?.symbol || '';
        const price = Number(v.purchasePrice || 0);
        list.push({
          id: v.id,
          name: displayName,
          sublabel: [v.sku, unitSym, price > 0 ? `Last: ₹${price.toLocaleString('en-IN')}` : '']
            .filter(Boolean)
            .join(' · '),
          label: `${p.name} — ${v.name} (${v.sku})`,
          purchasePrice: price,
          taxRate: Number(v.taxRate?.rate ?? 18),
          isTaxInclusive: Boolean(v.isTaxInclusive ?? p.isTaxInclusive),
          unit: unitSym,
        });
      }
    }
    return list;
  }, [productsList]);

  const mergedSuppliers = useMemo(() => {
    const map = new Map<string, any>();
    for (const s of suppliersList) map.set(s.id, s);
    for (const m of supplierMetrics) map.set(m.id, { ...map.get(m.id), ...m });
    return Array.from(map.values());
  }, [supplierMetrics, suppliersList]);

  const selectedSupplier = useMemo(
    () => mergedSuppliers.find((s) => s.id === supplierId),
    [mergedSuppliers, supplierId],
  );

  const activeUnitsList = useMemo(() => {
    const active = availableUnits.filter((u) => u.isActive !== false);
    return active.length ? active : DEFAULT_UNITS;
  }, [availableUnits]);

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

  useEffect(() => {
    if (prefill) {
      setMode(initialMode);
      setSupplierId(prefill.supplierId || '');
      if (prefill.items?.length) {
        setLines(
          prefill.items.map((i: any) => {
            const matched = variants.find((v) => v.id === i.variantId);
            return {
              variantId: i.variantId,
              itemName: i.itemName || matched?.label || '',
              unit: i.unit || matched?.unit || 'PCS',
              quantity: String(i.quantity || ''),
              unitRate: String(i.unitRate ?? matched?.purchasePrice ?? ''),
              taxRate: String(i.taxRate ?? matched?.taxRate ?? defaultTaxRate),
              isTaxInclusive: i.isTaxInclusive ?? matched?.isTaxInclusive ?? false,
              purchaseOrderItemId: i.purchaseOrderItemId,
              grnItemId: i.grnItemId,
            };
          }),
        );
      }
    }
  }, [prefill, initialMode, variants, defaultTaxRate]);

  useEffect(() => {
    if (!prefill?.purchaseOrderId && !prefill?.grnIds?.length) return;
    let active = true;
    Promise.all([
      prefill?.purchaseOrderId
        ? apiFetch(`/purchases/orders/${prefill.purchaseOrderId}`).catch(() => null)
        : Promise.resolve(null),
      ...(prefill?.grnIds || []).map((id: string) =>
        apiFetch(`/purchases/grns/${id}`).catch(() => null),
      ),
    ]).then(([order, ...grns]) => {
      if (!active) return;
      setLinkedOrder(order);
      setLinkedGrns(grns.filter(Boolean));
    });
    return () => {
      active = false;
    };
  }, [prefill]);

  // Auto-fill Due Date from supplier creditPeriodDays + Bill Date unless manually edited
  useEffect(() => {
    if (dueDateTouched) return;
    if (selectedSupplier && docDate) {
      const days = Number(selectedSupplier.creditPeriodDays ?? 30);
      setDueDate(addDaysToIso(docDate, days));
    }
  }, [selectedSupplier, docDate, dueDateTouched]);

  const dueDaysHelper = useMemo(() => {
    const diff = diffDaysBetween(docDate, dueDate);
    if (diff === null) return '';
    if (diff === 0) return 'Due today';
    if (diff > 0) return `Due in ${diff} day${diff === 1 ? '' : 's'}`;
    return `${Math.abs(diff)} day${Math.abs(diff) === 1 ? '' : 's'} overdue`;
  }, [docDate, dueDate]);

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

  const isDirty = useMemo(() => {
    if (savedInvoiceId) return false;
    return Boolean(
      supplierId ||
        supplierBillNumber.trim() ||
        notes.trim() ||
        pendingInvoiceFile ||
        charges.length > 0 ||
        Number(invoiceDiscountValue || 0) > 0 ||
        lines.some((l) => l.itemName || l.quantity || l.unitRate),
    );
  }, [
    savedInvoiceId,
    supplierId,
    supplierBillNumber,
    notes,
    pendingInvoiceFile,
    charges,
    invoiceDiscountValue,
    lines,
  ]);

  const handleSelectBillFile = (file?: File | null) => {
    if (!file) return;
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExts = ['pdf', 'jpg', 'jpeg', 'png'];
    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      setBillFileError('Only PDF, JPG, or PNG files are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setBillFileError('File size must be 5 MB or smaller.');
      return;
    }
    setBillFileError(null);
    setPendingInvoiceFile(file);
    setFieldErrors((prev) => ({ ...prev, billNumber: undefined }));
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
        const unitSym = created.unit?.symbol || '';
        const taxRateVal = String(createdVariant.taxRate?.rate ?? defaultTaxRate);
        setLines((prev) => {
          const copy = [...prev];
          if (copy[addItemModalRowIdx]) {
            copy[addItemModalRowIdx] = {
              ...copy[addItemModalRowIdx],
              variantId: createdVariant.id,
              itemName: `${created.name} — ${createdVariant.name} (${createdVariant.sku})`,
              unit: unitSym || copy[addItemModalRowIdx].unit,
              unitRate: price > 0 ? String(price) : copy[addItemModalRowIdx].unitRate,
              taxRate: taxRateVal,
              isTaxInclusive: false,
            };
          }
          return copy;
        });
      }
      toast({ type: 'success', title: 'Item created', message: `${created.name} added to catalog.` });
      setAddItemModalRowIdx(null);
    } catch (err: any) {
      toast({ type: 'error', title: 'Could not create item', message: err.message });
    } finally {
      setCreatingItem(false);
    }
  };

  const addEmptyRow = () => {
    setLines((prev) => [
      ...prev,
      { itemName: '', unit: '', quantity: '', unitRate: '', taxRate: defaultTaxRate },
    ]);
  };

  const validateAndSubmit = async (shouldPost: boolean) => {
    setSubmitAttempted(true);
    const nextErrors: {
      supplier?: string;
      billNumber?: string;
      billDate?: string;
      dueDate?: string;
      lineErrors: Record<number, string>;
    } = { lineErrors: {} };

    if (!supplierId) {
      nextErrors.supplier = 'Please select a supplier.';
    }
    if (!docDate) {
      nextErrors.billDate = 'Please select the bill date.';
    }
    if (dueDate && docDate && dueDate < docDate) {
      nextErrors.dueDate = 'Due date cannot be earlier than bill date.';
    }
    if (!supplierBillNumber.trim() && !pendingInvoiceFile) {
      nextErrors.billNumber =
        'Enter the supplier’s bill number or attach the bill PDF/image.';
    }

    const activeRows = lines
      .map((l, idx) => ({ l, idx }))
      .filter(({ l }) => l.itemName || l.quantity || l.unitRate);

    if (activeRows.length === 0) {
      nextErrors.lineErrors[0] = 'Add at least one item with quantity and rate.';
    } else {
      for (const { l, idx } of activeRows) {
        if (!l.itemName.trim()) {
          nextErrors.lineErrors[idx] = 'Select an item';
        } else if (Number(l.quantity || 0) <= 0) {
          nextErrors.lineErrors[idx] = 'Enter a quantity';
        } else if (Number(l.unitRate || 0) <= 0) {
          nextErrors.lineErrors[idx] = 'Enter a rate';
        } else if (!l.unit) {
          nextErrors.lineErrors[idx] = 'Select a unit';
        }
      }
    }

    setFieldErrors(nextErrors);

    const hasErrors =
      Boolean(
        nextErrors.supplier ||
          nextErrors.billDate ||
          nextErrors.dueDate ||
          nextErrors.billNumber,
      ) || Object.keys(nextErrors.lineErrors).length > 0;

    if (hasErrors) {
      if (nextErrors.supplier || nextErrors.billDate || nextErrors.dueDate) {
        supplierSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (nextErrors.billNumber) {
        billNumberInputRef.current?.focus();
        billNumberInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    const validItems = lines.filter((l) => l.itemName.trim() && Number(l.quantity) > 0);
    setSubmitting(true);
    try {
      const effectiveBillNumber =
        supplierBillNumber.trim() || `BILL-${Date.now().toString().slice(-6)}`;
      const saved = await apiFetch('/purchases/invoices', {
        method: 'POST',
        body: JSON.stringify({
          id: clientDocId,
          chainId: prefill?.chainId,
          supplierId,
          mode,
          purchaseOrderId: prefill?.purchaseOrderId,
          grnIds: prefill?.grnIds,
          supplierBillNumber: effectiveBillNumber,
          invoiceDate: docDate,
          dueDate: dueDate || undefined,
          pricesIncludeTax: false,
          invoiceDiscountType,
          invoiceDiscountValue: invoiceDiscountValue || '0',
          roundOff: calculation?.roundOff || '0',
          post: isLinkedInvoice ? true : shouldPost,
          notes: notes || undefined,
          items: validItems,
          charges,
        }),
      });

      if (pendingInvoiceFile) {
        const form = new FormData();
        form.append('file', pendingInvoiceFile);
        const token = localStorage.getItem('nirvagam_access_token');
        const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
        const uploadRes = await fetch(`${base}/purchases/attachments/INVOICE/${saved.id}`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        });
        if (uploadRes.ok) {
          const atts = await apiFetch(`/purchases/attachments/INVOICE/${saved.id}`);
          setAttachments(Array.isArray(atts) ? atts : []);
        }
        setPendingInvoiceFile(null);
      }

      const balance = Number(saved.balanceAmount ?? saved.grandTotal ?? 0);
      setSavedInvoiceId(saved.id);
      setSavedInvoiceStatus(saved.status);
      setSavedBalance(balance);
      setPaymentAmount(balance > 0 ? balance.toFixed(2) : '');
      toast({
        type: 'success',
        title: shouldPost ? 'Purchase invoice saved' : 'Saved as draft',
        message: 'View invoice details below or record a payment.',
        duration: 5000,
      });
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Could not save invoice',
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!savedInvoiceId) return;
    setPaymentSubmitting(true);
    try {
      const res = await apiFetch(`/purchases/invoices/${savedInvoiceId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(paymentAmount),
          paymentMode,
          paymentDate: new Date().toISOString().slice(0, 10),
        }),
      });
      const nextBalance = Number(res.balanceAmount ?? 0);
      setSavedBalance(nextBalance);
      setSavedInvoiceStatus(res.status || savedInvoiceStatus);
      setPaymentAmount(nextBalance > 0 ? nextBalance.toFixed(2) : '');
      toast({
        type: 'success',
        title: 'Payment recorded',
        message: nextBalance <= 0 ? 'Invoice fully settled.' : `Remaining balance: ₹${nextBalance.toFixed(2)}`,
      });
      if (nextBalance <= 0) onSaved();
    } catch (err: any) {
      toast({ type: 'error', title: 'Payment failed', message: err.message });
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleCancelClick = () => {
    if (isDirty) setCancelConfirmOpen(true);
    else onClose();
  };

  if (savedInvoiceId) {
    return (
      <div className="mx-auto max-w-[900px] space-y-6 pb-10">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/20 p-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-lg font-semibold text-text-primary">
                Purchase Invoice Saved ({savedInvoiceStatus})
              </h1>
              <p className="text-sm text-text-secondary mt-0.5">
                {savedBalance > 0
                  ? `Remaining payable balance: ₹${savedBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                  : 'This invoice is fully paid.'}
              </p>
            </div>
          </div>
          <Button type="button" variant="secondary" onClick={onSaved}>
            Back to Invoices
          </Button>
        </div>

        {savedBalance > 0 && savedInvoiceStatus === 'POSTED' && (
          <form onSubmit={handleRecordPayment} className="rounded-xl border border-border bg-surface p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-text-primary">Record Payment (Optional)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Payment Amount (₹)"
                type="number"
                min="0.01"
                max={savedBalance}
                step="0.01"
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
              />
              <SearchableSelect
                label="Payment Method"
                value={paymentMode}
                onChange={(val) => setPaymentMode(val as any)}
                options={[
                  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                  { value: 'CASH', label: 'Cash' },
                  { value: 'UPI', label: 'UPI' },
                  { value: 'CHEQUE', label: 'Cheque' },
                ]}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={onSaved}>
                Pay Later
              </Button>
              <Button type="submit" variant="primary" loading={paymentSubmitting}>
                Record Payment
              </Button>
            </div>
          </form>
        )}

        {attachments.length > 0 && (
          <div className="rounded-xl border border-border bg-surface p-5 shadow-sm space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">Attached Supplier Bill</h3>
            {attachments.map((att) => (
              <div key={att.id} className="flex items-center justify-between text-sm py-1.5">
                <span className="inline-flex items-center gap-2 text-text-primary">
                  <Paperclip className="w-4 h-4 text-text-tertiary" />
                  {att.fileName}
                </span>
                <a
                  href={`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/purchases/attachments/file/${att.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> View
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const dueDateError =
    fieldErrors.dueDate ||
    (dueDate && docDate && dueDate < docDate
      ? 'Due date cannot be earlier than bill date.'
      : undefined);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-24">
      {/* Header & Mode Switch */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleCancelClick}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface-secondary transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="font-heading text-2xl font-bold text-text-primary leading-tight">
              New Purchase Invoice
            </h1>
            <p className="mt-0.5 text-sm text-text-secondary">
              Record a supplier bill to add stock and track what you owe.
            </p>
          </div>
        </div>

        {!isLinkedInvoice && (
          <div
            role="radiogroup"
            aria-label="Purchase mode"
            className="inline-flex rounded-xl border border-border bg-surface-secondary/60 p-1"
          >
            {[
              {
                id: 'DIRECT' as const,
                title: 'Direct Purchase',
                desc: 'Bill received directly without a PO',
              },
              {
                id: 'AGAINST_PO_GRN' as const,
                title: 'Against Purchase Order',
                desc: 'Match against an existing order or GRN',
              },
            ].map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`min-h-[40px] rounded-lg px-3.5 py-2 text-left transition-all ${
                    active
                      ? 'bg-surface shadow-sm text-text-primary'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="text-[11px] text-text-tertiary hidden sm:block">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isLinkedInvoice && (
        <div className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm flex items-center gap-2 text-accent">
          <Link2 className="w-4 h-4 shrink-0" />
          <span>
            Linked to {linkedOrder?.orderNumber ? `Order ${linkedOrder.orderNumber}` : 'Purchase Order'}
            {linkedGrns.length ? ` · ${linkedGrns.map((g) => g.grnNumber).join(', ')}` : ''}
          </span>
        </div>
      )}

      {/* Main 2-Column Layout (70% Left / 30% Sticky Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(320px,3fr)] lg:items-start">
        {/* Left Column */}
        <div className="space-y-6">
          {/* Card 1: Supplier & Bill Details */}
          <section
            ref={supplierSectionRef}
            className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-5"
          >
            <div className="flex items-center gap-2.5 border-b border-border pb-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                1
              </span>
              <h2 className="text-base font-semibold text-text-primary">Supplier &amp; Bill Details</h2>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 items-start">
              <div className="sm:col-span-2">
                <SupplierSelect
                  suppliers={mergedSuppliers}
                  value={supplierId}
                  autoFocus={!isLinkedInvoice}
                  disabled={isLinkedInvoice}
                  error={fieldErrors.supplier}
                  onChange={(id) => {
                    setSupplierId(id);
                    setFieldErrors((prev) => ({ ...prev, supplier: undefined }));
                  }}
                  onSupplierCreated={(created) =>
                    setSuppliersList((prev) => [created, ...prev])
                  }
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1.5">
                  Supplier&apos;s Bill Number <span className="text-danger">*</span>
                </label>
                <input
                  ref={billNumberInputRef}
                  type="text"
                  value={supplierBillNumber}
                  onChange={(e) => {
                    setSupplierBillNumber(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, billNumber: undefined }));
                  }}
                  placeholder="e.g. INV-2026-0412"
                  className={`w-full h-[42px] px-3 rounded-lg border bg-surface text-sm text-text-primary placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent ${
                    fieldErrors.billNumber ? 'border-danger' : 'border-border'
                  }`}
                />
                <p className="mt-1 text-xs text-text-tertiary">
                  Number printed on the bill you received
                </p>
                {fieldErrors.billNumber && (
                  <p className="mt-1 text-xs text-danger font-medium">{fieldErrors.billNumber}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1.5">
                  Attach Supplier Bill (Optional)
                </label>
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    handleSelectBillFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`flex h-[42px] cursor-pointer items-center justify-between rounded-lg border border-dashed px-3 text-sm transition-colors ${
                    isDraggingFile
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border bg-surface-secondary/30 text-text-secondary hover:border-accent'
                  }`}
                >
                  <span
                    title={
                      pendingInvoiceFile
                        ? pendingInvoiceFile.name
                        : 'Click or drop PDF, JPG, PNG (max 5 MB)'
                    }
                    className="truncate inline-flex items-center gap-2"
                  >
                    <Upload className="w-4 h-4 shrink-0 text-text-tertiary" />
                    <span
                      title={
                        pendingInvoiceFile
                          ? pendingInvoiceFile.name
                          : 'Click or drop PDF, JPG, PNG (max 5 MB)'
                      }
                      className="truncate"
                    >
                      {pendingInvoiceFile
                        ? pendingInvoiceFile.name
                        : 'Upload PDF, JPG, PNG'}
                    </span>
                  </span>
                  {pendingInvoiceFile && (
                    <button
                      type="button"
                      aria-label="Remove attached bill"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setPendingInvoiceFile(null);
                        setBillFileError(null);
                      }}
                      className="ml-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-tertiary hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => {
                      handleSelectBillFile(e.target.files?.[0]);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                {billFileError && (
                  <p className="mt-1 text-xs text-danger font-medium">{billFileError}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1.5">
                  Bill Date <span className="text-danger">*</span>
                </label>
                <CalendarPicker
                  mode="date"
                  value={docDate}
                  onChange={(val) => {
                    setDocDate(val);
                    setFieldErrors((prev) => ({
                      ...prev,
                      billDate: undefined,
                      dueDate: undefined,
                    }));
                  }}
                  placeholder="Select bill date"
                  className="w-full"
                />
                {fieldErrors.billDate && (
                  <p className="mt-1 text-xs text-danger font-medium">{fieldErrors.billDate}</p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary mb-1.5">
                  <span>Due Date</span>
                  <span title="Auto-calculated from the supplier's payment terms">
                    <Info className="w-3.5 h-3.5 text-text-tertiary" />
                  </span>
                </label>
                <CalendarPicker
                  mode="date"
                  value={dueDate}
                  min={docDate || undefined}
                  onChange={(val) => {
                    setDueDate(val);
                    setDueDateTouched(true);
                    setFieldErrors((prev) => ({ ...prev, dueDate: undefined }));
                  }}
                  placeholder="Select due date"
                  className="w-full"
                />
                {dueDateError ? (
                  <p className="mt-1 text-xs text-danger font-medium">{dueDateError}</p>
                ) : (
                  dueDaysHelper && (
                    <p className="mt-1 text-xs text-text-tertiary">{dueDaysHelper}</p>
                  )
                )}
              </div>
            </div>

            {!isLinkedInvoice && (
              <div className="rounded-lg border border-border/80 bg-surface-secondary/40 px-4 py-3">
                <div className="flex items-start gap-3">
                  <Switch
                    checked={postImmediately}
                    onChange={setPostImmediately}
                    aria-label="Update stock and accounts now"
                  />
                  <div>
                    <div className="text-sm font-medium text-text-primary">
                      Update stock and accounts now
                    </div>
                    <p className="text-xs text-text-tertiary mt-0.5">
                      Turn off to save as a draft and finalize later.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Card 2: Items Purchased */}
          <section
            ref={itemsSectionRef}
            className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  2
                </span>
                <h2 className="text-base font-semibold text-text-primary">Items Purchased</h2>
              </div>
              <span className="text-xs text-text-tertiary">
                {lines.length} {lines.length === 1 ? 'item added' : 'items added'}
              </span>
            </div>

            {lines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 px-4 text-center space-y-3">
                <p className="text-sm text-text-secondary">
                  No items yet. Click &apos;Add another item&apos; to start.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {/* Desktop Fixed Header */}
                <div
                  className={`hidden ${INVOICE_ITEMS_GRID} px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary bg-surface-secondary/40 rounded-t-lg border-b border-border`}
                >
                  <div>Item</div>
                  <div className="text-center">Qty</div>
                  <div>Unit</div>
                  <div className="text-right">Rate (₹)</div>
                  <div>GST %</div>
                  <div className="text-right">Amount (₹)</div>
                  <div />
                </div>

                <div className="divide-y divide-border/70">
                  {lines.map((line, idx) => (
                    <LineItemRow
                      key={idx}
                      index={idx}
                      line={line}
                      variants={variants}
                      units={activeUnitsList}
                      taxRates={taxRates}
                      defaultTaxRate={defaultTaxRate}
                      readOnly={isLinkedInvoice}
                      canDelete={!isLinkedInvoice && lines.length > 1}
                      isLastRow={idx === lines.length - 1}
                      errorMessage={fieldErrors.lineErrors[idx] || null}
                      submitAttempted={submitAttempted}
                      onChange={(updated) => {
                        const copy = [...lines];
                        copy[idx] = updated;
                        setLines(copy);
                        if (fieldErrors.lineErrors[idx]) {
                          setFieldErrors((prev) => {
                            const next = { ...prev.lineErrors };
                            delete next[idx];
                            return { ...prev, lineErrors: next };
                          });
                        }
                      }}
                      onRemove={() => {
                        setLines(lines.filter((_, i) => i !== idx));
                      }}
                      onAddNextRow={addEmptyRow}
                      onAddNewItem={() => openAddItemModal(idx)}
                    />
                  ))}
                </div>
              </div>
            )}

            {!isLinkedInvoice && (
              <button
                type="button"
                onClick={addEmptyRow}
                className="w-full h-11 rounded-lg border border-dashed border-accent/45 bg-accent/5 hover:bg-accent/10 hover:border-accent text-sm font-semibold text-accent flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Plus className="w-4 h-4" />
                <span>Add another item</span>
              </button>
            )}
          </section>

          {/* Card 3: Discount & Extra Charges (Collapsible) */}
          <section className="rounded-xl border border-border bg-surface shadow-sm">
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
                  <h2 className="text-base font-semibold text-text-primary">
                    Add discount or extra charges (optional)
                  </h2>
                  <p className="text-xs text-text-tertiary">
                    Bill-level discount, freight, packing, or internal notes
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
                    Overall Bill Discount
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={invoiceDiscountValue}
                      onChange={(e) => setInvoiceDiscountValue(e.target.value)}
                      className="flex-1 h-[42px] px-3 rounded-lg border border-border bg-surface text-right text-sm font-mono tabular-nums text-text-primary placeholder:text-text-tertiary/60 focus:outline-none focus:ring-2 focus:ring-accent/35 focus:border-accent"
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
                      Extra Charges (Freight, Packing, etc.)
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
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
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_160px_44px] gap-2 items-center">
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
                              amount: e.target.value.replace(/[^0-9.]/g, ''),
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
                    Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Any delivery remarks or notes for your reference..."
                    className="w-full rounded-lg border border-border bg-surface p-3 text-sm text-text-primary placeholder:text-text-tertiary/60 focus:outline-none focus:ring-2 focus:ring-accent/35 focus:border-accent"
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Sticky Summary Card */}
        <div className="lg:sticky lg:top-4 self-start lg:max-h-[calc(100vh-32px)] lg:overflow-y-auto">
          <SummaryCard
            calculation={calculation as any}
            subtotalAmount={subtotalAmount}
            discountAmount={discountAmount}
            charges={charges}
            submitting={submitting}
            isLinkedInvoice={isLinkedInvoice}
            onSavePrimary={() => validateAndSubmit(postImmediately)}
            onSaveDraft={() => validateAndSubmit(false)}
            onCancel={handleCancelClick}
          />
        </div>
      </div>

      {/* Mobile Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3 lg:hidden">
        <div>
          <div className="text-[11px] text-text-secondary">Total Payable</div>
          <div className="text-lg font-bold font-mono tabular-nums text-text-primary">
            ₹{Number(calculation?.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <Button
          type="button"
          variant="primary"
          loading={submitting}
          onClick={() => validateAndSubmit(postImmediately)}
          className="h-11 px-5 text-sm font-semibold rounded-lg"
        >
          Save Purchase Invoice
        </Button>
      </div>

      {/* Unsaved Changes Cancel Confirmation */}
      <Modal
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        title="Discard unsaved changes?"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            You have unsaved entries on this purchase invoice. Leaving now will discard them.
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
              label="Purchase Price (₹)"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={newItemForm.purchasePrice}
              onChange={(e) =>
                setNewItemForm((f) => ({
                  ...f,
                  purchasePrice: e.target.value.replace(/[^0-9.]/g, ''),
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
