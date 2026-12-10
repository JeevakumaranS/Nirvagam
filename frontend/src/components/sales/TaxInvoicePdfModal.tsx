'use client';

import React from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { amountInWordsINR, INDIAN_STATES } from '@/lib/indian-states';
import { AlertTriangle, Download, Printer, QrCode } from 'lucide-react';
import { InvoiceTemplatePrintRoot } from '@/components/invoice-templates/invoice-template-renderer';
import { useInvoiceTemplate } from '@/components/invoice-templates/use-invoice-template';
import { buildFreightChargeRows } from './sales-tax-breakdown';

interface TaxInvoicePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: any | null;
  seller?: {
    name?: string;
    gstin?: string;
    address?: string;
    stateCode?: string;
    pincode?: string;
    city?: string;
    bankDetails?: string;
    declaration?: string;
  };
}

const DOCUMENT_TITLES: Record<string, string> = {
  TAX_INVOICE: 'TAX INVOICE',
  BILL_OF_SUPPLY: 'BILL OF SUPPLY',
  NON_GST: 'NON-GST INVOICE',
  PROFORMA: 'PROFORMA INVOICE',
  QUOTATION: 'QUOTATION',
  ESTIMATE: 'ESTIMATE',
  SALES_ORDER: 'SALES ORDER',
  DELIVERY_CHALLAN: 'DELIVERY CHALLAN',
  CREDIT_NOTE: 'CREDIT NOTE',
  DEBIT_NOTE: 'DEBIT NOTE',
  SALES_RETURN: 'SALES RETURN',
  RECURRING_INVOICE: 'RECURRING INVOICE',
  POS_RECEIPT: 'POS RECEIPT',
};

const DOCUMENT_NUMBER_LABELS: Record<string, string> = {
  TAX_INVOICE: 'Invoice No.',
  BILL_OF_SUPPLY: 'Invoice No.',
  NON_GST: 'Invoice No.',
  PROFORMA: 'Proforma No.',
  QUOTATION: 'Quotation No.',
  ESTIMATE: 'Estimate No.',
  SALES_ORDER: 'Order No.',
  DELIVERY_CHALLAN: 'Challan No.',
  CREDIT_NOTE: 'Credit Note No.',
  DEBIT_NOTE: 'Debit Note No.',
  SALES_RETURN: 'Return No.',
  RECURRING_INVOICE: 'Invoice No.',
  POS_RECEIPT: 'Receipt No.',
};

const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const roundHalfUp = (v: number) =>
  Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

const fmtINR = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n || 0));

const fmtPct = (r: number) => {
  const n = Number(r || 0);
  return Number.isInteger(n) ? `${n}%` : `${Number(n.toFixed(2))}%`;
};

const fmtDateDDMMYYYY = (value: unknown): string => {
  if (!value) return '—';
  const raw = String(value).slice(0, 10);
  const parts = raw.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

function validateGstinField(
  gstinRaw: unknown,
  expectedStateCode: string,
  label: string,
  required: boolean,
): string | null {
  const g = String(gstinRaw || '').trim().toUpperCase();
  if (!g || g.includes('CONFIGURED IN')) {
    return required ? `${label} GSTIN is missing or uses placeholder text.` : null;
  }
  if (!GSTIN_REGEX.test(g)) {
    return `${label} GSTIN "${g}" is invalid (expected 15-character GSTIN format).`;
  }
  if (expectedStateCode && g.slice(0, 2) !== expectedStateCode.padStart(2, '0')) {
    return `${label} GSTIN "${g}" starts with state ${g.slice(0, 2)}, which does not match state code ${expectedStateCode}.`;
  }
  return null;
}

function validatePincodeAndCity(
  pincodeRaw: unknown,
  cityRaw: unknown,
  addressText: unknown,
  stateCode: string,
  label: string,
): string | null {
  const addr = String(addressText || '');
  const pinMatch = addr.match(/\b(\d{6})\b/);
  const pin = String(pincodeRaw || pinMatch?.[1] || '').trim();
  const city = `${String(cityRaw || '')} ${addr}`.toLowerCase();
  if (!pin) return null;
  if (!/^\d{6}$/.test(pin)) {
    return `${label} pincode "${pin}" must be 6 digits.`;
  }
  if ((city.includes('trichy') || city.includes('tiruchirappalli')) && !/^62[01]/.test(pin)) {
    return `${label} pincode "${pin}" is invalid for Trichy (expected 620xxx / 621xxx).`;
  }
  if (stateCode === '33' && !/^6[0-4]/.test(pin)) {
    return `${label} pincode "${pin}" is outside Tamil Nadu (expected 60xxxx–64xxxx).`;
  }
  return null;
}

const SECTION_LABEL_CLS =
  'text-[9px] font-semibold uppercase tracking-[0.06em] text-slate-500';

export function TaxInvoicePdfModal({
  isOpen,
  onClose,
  invoice,
  seller,
}: TaxInvoicePdfModalProps) {
  const isPosReceipt = invoice?.invoiceType === 'POS_RECEIPT';
  const {
    templateId,
    customTemplate,
    loading: templateLoading,
    error: templateError,
  } = useInvoiceTemplate(Boolean(isOpen && invoice && !isPosReceipt));

  if (!invoice) return null;

  const isBillOfSupply =
    invoice.invoiceType === 'BILL_OF_SUPPLY' || invoice.invoiceType === 'NON_GST';
  const isProforma = invoice.invoiceType === 'PROFORMA';
  const isDeliveryChallan = invoice.invoiceType === 'DELIVERY_CHALLAN';
  const deliveryMeta = (invoice.deliveryMetadata || {}) as Record<string, any>;
  const deliveryAck = deliveryMeta.acknowledgement as Record<string, any> | undefined;
  const docTitle =
    DOCUMENT_TITLES[invoice.invoiceType] ||
    String(invoice.invoiceType || 'TAX INVOICE').replace(/_/g, ' ');
  const rawItems: any[] = invoice.items || [];

  const sellerStateCode = String(
    seller?.stateCode || invoice.branch?.stateCode || '33',
  ).padStart(2, '0');
  const sellerStateName =
    INDIAN_STATES.find((s) => s.code === sellerStateCode)?.name || sellerStateCode;
  const posCode = String(
    invoice.placeOfSupplyCode ||
      invoice.customer?.shippingStateCode ||
      invoice.customer?.billingStateCode ||
      sellerStateCode,
  ).padStart(2, '0');
  const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || posCode;
  const isInterState =
    Number(invoice.igstAmount || 0) > 0 || sellerStateCode !== posCode;

  const rawSellerGstin = String(seller?.gstin || invoice.branch?.gstin || '').trim();
  const sellerGstinDisplay =
    rawSellerGstin && !rawSellerGstin.toLowerCase().includes('configured in')
      ? rawSellerGstin.toUpperCase()
      : '';
  const sellerAddress =
    seller?.address ||
    [
      invoice.branch?.addressLine1,
      invoice.branch?.city,
      invoice.branch?.state,
      invoice.branch?.pincode,
    ]
      .filter(Boolean)
      .join(', ');

  const firstCustomerAddress = Array.isArray(invoice.customer?.billingAddresses)
    ? invoice.customer.billingAddresses[0]
    : null;
  const fallbackBillingAddress =
    invoice.customer?.billingAddress ||
    [
      invoice.customer?.billingStreet ||
        firstCustomerAddress?.street ||
        firstCustomerAddress?.addressLine1 ||
        firstCustomerAddress?.address,
      invoice.customer?.billingCity || firstCustomerAddress?.city,
      invoice.customer?.billingState || firstCustomerAddress?.state,
      invoice.customer?.billingPincode || firstCustomerAddress?.pincode,
    ]
      .filter(Boolean)
      .join(', ');
  const displayBillingAddress = (invoice.billingAddress || fallbackBillingAddress || '').trim();
  const rawShippingAddress = (
    invoice.shippingAddress ||
    deliveryMeta.deliveryAddress ||
    invoice.customer?.shippingAddress ||
    ''
  ).trim();
  const showShipTo =
    Boolean(rawShippingAddress) &&
    rawShippingAddress.toLowerCase() !== displayBillingAddress.toLowerCase();

  // Compute item rows at paise precision and expose allocated bill discount per line
  let principalSupplyRate = 0;
  let principalSupplyTaxable = -1;
  const invoiceDiscount = roundHalfUp(Number(invoice.discountAmount || 0));

  const itemRows = rawItems.map((item, idx) => {
    const qty = Number(item.quantity || 0);
    const unitPrice = Number(item.unitPrice || 0);
    const lineDisc = roundHalfUp(Number(item.discountAmount || 0));
    const gstRate = isBillOfSupply ? 0 : Number(item.gstRate || 0);
    const isInclusive = Boolean(
      item.isTaxInclusive ??
        item.variant?.isTaxInclusive ??
        invoice.pricesIncludeTax,
    );
    const preBillDiscTaxable =
      isInclusive && gstRate > 0
        ? roundHalfUp(Math.max(0, qty * unitPrice - lineDisc) / (1 + gstRate / 100))
        : roundHalfUp(Math.max(0, qty * unitPrice - lineDisc));

    const storedTaxable = Number(item.taxableValue ?? 0);
    const computedTaxable =
      storedTaxable > 0 ? roundHalfUp(storedTaxable) : preBillDiscTaxable;

    if (computedTaxable > principalSupplyTaxable) {
      principalSupplyTaxable = computedTaxable;
      principalSupplyRate = gstRate;
    }

    const allocatedBillDisc = roundHalfUp(Math.max(0, preBillDiscTaxable - computedTaxable));
    const totalLineDisc = roundHalfUp(lineDisc + allocatedBillDisc);

    const cgstRate = isInterState ? 0 : gstRate / 2;
    const sgstRate = isInterState ? 0 : gstRate / 2;
    const igstRate = isInterState ? gstRate : 0;
    const cgst = isInterState
      ? 0
      : roundHalfUp(
          item.cgstAmount !== undefined
            ? Number(item.cgstAmount)
            : (computedTaxable * cgstRate) / 100,
        );
    const sgst = isInterState
      ? 0
      : roundHalfUp(
          item.sgstAmount !== undefined
            ? Number(item.sgstAmount)
            : (computedTaxable * sgstRate) / 100,
        );
    const igst = isInterState
      ? roundHalfUp(
          item.igstAmount !== undefined
            ? Number(item.igstAmount)
            : (computedTaxable * igstRate) / 100,
        )
      : 0;
    const cessAmount = roundHalfUp(Number(item.cessAmount || 0));
    const lineTotal = roundHalfUp(computedTaxable + cgst + sgst + igst + cessAmount);

    return {
      key: item.id || idx,
      name: item.variant?.product?.name || item.variant?.name || item.description || 'Item',
      sku: item.variant?.sku || '',
      hsn: item.variant?.product?.hsnCode || item.hsnCode || '—',
      qty,
      unit: item.unitName || item.variant?.product?.unit?.symbol || 'PCS',
      unitPrice,
      isInclusive,
      preBillDiscTaxable,
      disc: totalLineDisc,
      taxable: computedTaxable,
      gstRate,
      cgstRate,
      cgst,
      sgstRate,
      sgst,
      igstRate,
      igst,
      cessAmount,
      lineTotal,
    };
  });

  const allItemsInclusive =
    itemRows.length > 0 && itemRows.every((r) => r.isInclusive);
  const allItemsExclusive =
    itemRows.length > 0 && itemRows.every((r) => !r.isInclusive);
  const rateHeaderLabel = isBillOfSupply
    ? 'Rate'
    : allItemsInclusive
      ? 'Rate (incl.)'
      : allItemsExclusive
        ? 'Rate (excl.)'
        : 'Rate';

  const freightCharges = buildFreightChargeRows(invoice, {
    isInterState,
    isTaxExempt: isBillOfSupply,
    principalSupplyRate,
  });

  const hasAnyCess =
    itemRows.some((r) => r.cessAmount > 0) ||
    freightCharges.some((c) => Number(c.cessAmount || 0) > 0);

  // Build sorted rate-wise Tax Summary (items + charges combined per slab)
  const slabMap = new Map<
    number,
    {
      gstRate: number;
      taxable: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      totalTax: number;
    }
  >();
  const addSlab = (
    rate: number,
    taxable: number,
    cgst: number,
    sgst: number,
    igst: number,
    cess: number,
  ) => {
    const prev = slabMap.get(rate) || {
      gstRate: rate,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0,
    };
    prev.taxable = roundHalfUp(prev.taxable + taxable);
    prev.cgst = roundHalfUp(prev.cgst + cgst);
    prev.sgst = roundHalfUp(prev.sgst + sgst);
    prev.igst = roundHalfUp(prev.igst + igst);
    prev.cess = roundHalfUp(prev.cess + cess);
    prev.totalTax = roundHalfUp(prev.cgst + prev.sgst + prev.igst);
    slabMap.set(rate, prev);
  };
  itemRows.forEach((r) => addSlab(r.gstRate, r.taxable, r.cgst, r.sgst, r.igst, r.cessAmount));
  freightCharges.forEach((c) =>
    addSlab(c.gstRate, c.taxableAmount, c.cgstAmount, c.sgstAmount, c.igstAmount, Number(c.cessAmount || 0)),
  );
  const taxSlabs = Array.from(slabMap.values())
    .filter((s) => s.taxable > 0 || s.totalTax > 0)
    .sort((a, b) => a.gstRate - b.gstRate);

  const itemsSubtotalBeforeDiscount = roundHalfUp(
    itemRows.reduce((s, r) => s + r.preBillDiscTaxable, 0),
  );
  const itemsTaxableAfterDiscount = roundHalfUp(
    itemRows.reduce((s, r) => s + r.taxable, 0),
  );
  const chargesTaxableSum = roundHalfUp(
    freightCharges.reduce((s, c) => s + c.taxableAmount, 0),
  );
  const grossTaxableValue = roundHalfUp(itemsSubtotalBeforeDiscount + chargesTaxableSum);
  const effectiveDiscount = roundHalfUp(
    invoiceDiscount > 0
      ? invoiceDiscount
      : Math.max(0, itemsSubtotalBeforeDiscount - itemsTaxableAfterDiscount),
  );
  const discountPctLabel =
    itemsSubtotalBeforeDiscount > 0 && effectiveDiscount > 0
      ? `${Number(((effectiveDiscount / itemsSubtotalBeforeDiscount) * 100).toFixed(2))}%`
      : '';
  const totalTaxableValue = roundHalfUp(
    taxSlabs.reduce((s, slab) => s + slab.taxable, 0),
  );
  const totalCgst = roundHalfUp(taxSlabs.reduce((s, slab) => s + slab.cgst, 0));
  const totalSgst = roundHalfUp(taxSlabs.reduce((s, slab) => s + slab.sgst, 0));
  const totalIgst = roundHalfUp(taxSlabs.reduce((s, slab) => s + slab.igst, 0));
  const totalCess = roundHalfUp(taxSlabs.reduce((s, slab) => s + slab.cess, 0));
  const totalTax = roundHalfUp(totalCgst + totalSgst + totalIgst);
  const itemsLineTotalSum = roundHalfUp(itemRows.reduce((s, r) => s + r.lineTotal, 0));
  const chargesLineTotalSum = roundHalfUp(
    freightCharges.reduce((s, c) => s + c.totalAmount, 0),
  );
  const rawTotal = roundHalfUp(totalTaxableValue + totalTax + totalCess);
  const grandTotal = roundHalfUp(
    Number(invoice.grandTotal ?? Math.round(rawTotal)),
  );
  const roundOff = roundHalfUp(grandTotal - rawTotal);
  const paidAmount = roundHalfUp(Number(invoice.paidAmount || 0));
  const balanceDue = roundHalfUp(Math.max(0, grandTotal - paidAmount));
  const totalQty = itemRows.reduce((s, r) => s + r.qty, 0);

  // Validation warnings (screen only, never printed)
  const validationWarnings: string[] = [];
  if (!isBillOfSupply) {
    const sellerGstinErr = validateGstinField(
      rawSellerGstin,
      sellerStateCode,
      'Seller',
      true,
    );
    if (sellerGstinErr) validationWarnings.push(sellerGstinErr);
    const buyerGstinErr = validateGstinField(
      invoice.customer?.gstin,
      posCode,
      'Customer',
      false,
    );
    if (buyerGstinErr) validationWarnings.push(buyerGstinErr);
  }
  const sellerPinErr = validatePincodeAndCity(
    seller?.pincode || invoice.branch?.pincode,
    seller?.city || invoice.branch?.city,
    sellerAddress,
    sellerStateCode,
    'Seller',
  );
  if (sellerPinErr) validationWarnings.push(sellerPinErr);
  const buyerPinErr = validatePincodeAndCity(
    invoice.customer?.billingPincode || firstCustomerAddress?.pincode,
    invoice.customer?.billingCity || firstCustomerAddress?.city,
    displayBillingAddress,
    posCode,
    'Customer',
  );
  if (buyerPinErr) validationWarnings.push(buyerPinErr);
  if (
    !isDeliveryChallan &&
    (!displayBillingAddress || displayBillingAddress.trim().length < 10)
  ) {
    validationWarnings.push(
      'Customer billing address appears incomplete (missing street, city, or PIN).',
    );
  }

  const hasIrn = Boolean(invoice.irn && invoice.irnStatus === 'GENERATED');
  const paymentStatusDisplay = invoice.paymentStatus
    ? String(invoice.paymentStatus).replace(/_/g, ' ')
    : '';

  const renderSharedColgroup = () =>
    isInterState ? (
      <colgroup>
        <col style={{ width: '6mm' }} />
        <col style={{ width: '44mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '20mm' }} />
        <col style={{ width: '14mm' }} />
        <col style={{ width: '22mm' }} />
        <col style={{ width: '11mm' }} />
        <col style={{ width: '19mm' }} />
        <col style={{ width: '24mm' }} />
      </colgroup>
    ) : (
      <colgroup>
        <col style={{ width: '6mm' }} />
        <col style={{ width: '38mm' }} />
        <col style={{ width: '14mm' }} />
        <col style={{ width: '14mm' }} />
        <col style={{ width: '18mm' }} />
        <col style={{ width: '13mm' }} />
        <col style={{ width: '18mm' }} />
        <col style={{ width: '9mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '9mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '21mm' }} />
      </colgroup>
    );

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={docTitle}
      maxWidth={isPosReceipt ? '3xl' : '5xl'}
      bodyClassName={
        isPosReceipt
          ? undefined
          : 'bg-slate-100/75 p-4 sm:p-6 print:bg-white print:p-0'
      }
    >
      {!isPosReceipt && templateLoading ? (
        <div className="py-16 text-center text-xs text-text-secondary bg-white rounded-lg border border-slate-200">
          Loading saved invoice template...
        </div>
      ) : !isPosReceipt && templateError ? (
        <div
          role="alert"
          className="py-8 px-4 text-center text-sm text-danger bg-white rounded-lg border border-danger/30"
        >
          Could not load the saved invoice template: {templateError}
        </div>
      ) : (
        <InvoiceTemplatePrintRoot
          templateId={isPosReceipt ? null : templateId}
          customCss={customTemplate?.css}
        >
          <div className="space-y-3 font-sans">
            <div className="flex items-center justify-end gap-2 print:hidden">
              <Button
                size="sm"
                variant="secondary"
                onClick={handlePrint}
                icon={<Printer className="h-3.5 w-3.5" />}
              >
                Print
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={handlePrint}
                icon={<Download className="h-3.5 w-3.5" />}
              >
                Save as PDF
              </Button>
            </div>

            {validationWarnings.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 print:hidden"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>Invoice Data Warnings ({validationWarnings.length})</span>
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                  {validationWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div
              className={`rounded-xl border border-slate-200 bg-white p-5 text-slate-900 text-[11px] space-y-3.5 print:border-0 print:p-0 ${
                isPosReceipt ? '' : 'invoice-template-document-page'
              }`}
            >
              {/* A. Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="invoice-template-title text-base font-extrabold tracking-tight text-slate-900">
                    {docTitle}
                  </div>
                  <div className="text-[13px] font-bold text-slate-900">
                    {seller?.name || invoice.branch?.name || 'Business Name'}
                  </div>
                  <div className="text-[10.5px] text-slate-600">
                    {sellerAddress || 'Business address not configured'}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5 text-[10.5px] text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <span className={SECTION_LABEL_CLS}>GSTIN:</span>
                      {sellerGstinDisplay ? (
                        <strong className="font-mono text-slate-900">
                          {sellerGstinDisplay}
                        </strong>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-900">
                          <AlertTriangle className="h-3 w-3 text-amber-700" />
                          GSTIN missing
                        </span>
                      )}
                    </span>
                    <span>
                      <span className={SECTION_LABEL_CLS}>State: </span>
                      <strong>
                        {sellerStateName} ({sellerStateCode})
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-start gap-3 text-right">
                  {hasIrn && (
                    <div className="flex flex-col items-center rounded border border-slate-300 bg-slate-50 p-1.5 text-[8.5px] text-slate-600">
                      <QrCode className="h-9 w-9 text-slate-800" />
                      <span className="mt-0.5 font-mono">IRN Verified</span>
                    </div>
                  )}
                  <div className="space-y-0.5 text-[10.5px]">
                    <div>
                      <span className={SECTION_LABEL_CLS}>
                        {DOCUMENT_NUMBER_LABELS[invoice.invoiceType] || 'Document No.'}:{' '}
                      </span>
                      <strong className="font-mono text-slate-900">
                        {invoice.invoiceNumber}
                      </strong>
                    </div>
                    <div>
                      <span className={SECTION_LABEL_CLS}>Date: </span>
                      <span className="tabular-nums font-medium">
                        {fmtDateDDMMYYYY(invoice.invoiceDate)}
                      </span>
                    </div>
                    <div>
                      <span className={SECTION_LABEL_CLS}>Due Date: </span>
                      <span className="tabular-nums font-medium">
                        {fmtDateDDMMYYYY(invoice.dueDate)}
                      </span>
                    </div>
                    <div>
                      <span className={SECTION_LABEL_CLS}>Reverse Charge: </span>
                      <span className="font-medium">
                        {invoice.isRcm ? 'Yes' : 'No'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* B. Bill To / Ship To / Place of Supply */}
              <div
                className={`grid grid-cols-1 gap-3 border-b border-slate-300 pb-3 ${
                  showShipTo ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                }`}
              >
                <div className="space-y-0.5">
                  <div className={SECTION_LABEL_CLS}>
                    {isDeliveryChallan ? 'Customer / Consignee' : 'Bill To'}
                  </div>
                  <div className="text-[12px] font-bold text-slate-900">
                    {invoice.customer?.companyName || invoice.customer?.name || 'Customer'}
                  </div>
                  <div className="text-[10.5px] text-slate-600">
                    {isDeliveryChallan
                      ? deliveryMeta.deliveryAddress || displayBillingAddress || '—'
                      : displayBillingAddress || '—'}
                  </div>
                  {invoice.customer?.phone && (
                    <div className="text-[10.5px] text-slate-600">
                      Phone: {invoice.customer.phone}
                    </div>
                  )}
                  <div className="pt-0.5 text-[10.5px]">
                    <span className={SECTION_LABEL_CLS}>GSTIN: </span>
                    <span className="font-mono font-semibold text-slate-800">
                      {invoice.customer?.gstin || 'Unregistered (B2C)'}
                    </span>
                  </div>
                </div>

                {showShipTo && (
                  <div className="space-y-0.5">
                    <div className={SECTION_LABEL_CLS}>Ship To</div>
                    <div className="text-[12px] font-bold text-slate-900">
                      {invoice.customer?.companyName || invoice.customer?.name || 'Customer'}
                    </div>
                    <div className="text-[10.5px] text-slate-600">
                      {rawShippingAddress}
                    </div>
                  </div>
                )}

                {isDeliveryChallan ? (
                  <div className="space-y-0.5 text-[10.5px] text-slate-700">
                    <div className={SECTION_LABEL_CLS}>Transportation Details</div>
                    <div>
                      Reason: <strong>{deliveryMeta.reasonForTransportation || '—'}</strong>
                    </div>
                    <div>
                      Method: <strong>{deliveryMeta.deliveryMethod || '—'}</strong>
                    </div>
                    {deliveryMeta.transporterName && (
                      <div>Transporter: {deliveryMeta.transporterName}</div>
                    )}
                    {deliveryMeta.vehicleNumber && (
                      <div>
                        Vehicle: <span className="font-mono">{deliveryMeta.vehicleNumber}</span>
                      </div>
                    )}
                    {deliveryMeta.ewayBillNumber && (
                      <div>
                        E-Way Bill: <span className="font-mono">{deliveryMeta.ewayBillNumber}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-0.5 sm:text-right text-[10.5px]">
                    <div className={SECTION_LABEL_CLS}>Place of Supply</div>
                    <div className="font-semibold text-slate-900">
                      {posName} ({posCode})
                    </div>
                    <div className="text-slate-600">
                      Supply Type:{' '}
                      <strong>
                        {isInterState
                          ? 'Inter-State (IGST)'
                          : 'Intra-State (CGST + SGST)'}
                      </strong>
                    </div>
                    {paymentStatusDisplay && (
                      <div className="text-slate-600">
                        Payment Status: <strong>{paymentStatusDisplay}</strong>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* C. Items Table */}
              {isDeliveryChallan ? (
                <div className="invoice-table-scroll overflow-x-auto">
                  <table className="invoice-template-table w-full table-fixed border-collapse text-left text-[8pt]">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-700 text-[7.5pt]">
                        <th className="p-[2mm]">#</th>
                        <th className="p-[2mm]">Product</th>
                        <th className="p-[2mm]">HSN</th>
                        <th className="p-[2mm] text-right whitespace-nowrap">Qty</th>
                        <th className="p-[2mm]">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {itemRows.map((row, idx) => (
                        <tr key={row.key}>
                          <td className="p-[2mm] tabular-nums">{idx + 1}</td>
                          <td className="invoice-item-cell p-[2mm] font-medium">{row.name}</td>
                          <td className="p-[2mm] whitespace-nowrap">{row.hsn}</td>
                          <td className="p-[2mm] text-right tabular-nums whitespace-nowrap font-semibold">
                            {row.qty} {row.unit}
                          </td>
                          <td className="p-[2mm] text-slate-600">
                            {deliveryMeta.itemDescriptions?.[rawItems[idx]?.variantId] || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="invoice-table-scroll overflow-x-auto">
                    <table className="invoice-template-table w-full table-fixed border-collapse border border-slate-300 text-left text-[8pt]">
                      {renderSharedColgroup()}
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-800 text-[7.5pt]">
                          <th rowSpan={2} className="border-r border-slate-200 p-[2mm] align-middle">
                            #
                          </th>
                          <th rowSpan={2} className="border-r border-slate-200 p-[2mm] align-middle">
                            Item
                          </th>
                          <th rowSpan={2} className="border-r border-slate-200 p-[2mm] align-middle">
                            HSN
                          </th>
                          <th
                            rowSpan={2}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            Qty
                          </th>
                          <th
                            rowSpan={2}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            {rateHeaderLabel}
                          </th>
                          <th
                            rowSpan={2}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            Disc
                          </th>
                          <th
                            rowSpan={2}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            Taxable
                          </th>
                          {!isBillOfSupply &&
                            (isInterState ? (
                              <th
                                colSpan={2}
                                className="border-b border-r border-slate-200 px-[2mm] py-1 text-center"
                              >
                                IGST
                              </th>
                            ) : (
                              <>
                                <th
                                  colSpan={2}
                                  className="border-b border-r border-slate-200 px-[2mm] py-1 text-center"
                                >
                                  CGST
                                </th>
                                <th
                                  colSpan={2}
                                  className="border-b border-r border-slate-200 px-[2mm] py-1 text-center"
                                >
                                  SGST
                                </th>
                              </>
                            ))}
                          <th rowSpan={2} className="p-[2mm] text-right align-middle">
                            Total
                          </th>
                        </tr>
                        <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-700 text-[7.5pt]">
                          {!isBillOfSupply &&
                            (isInterState ? (
                              <>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  Amt
                                </th>
                              </>
                            ) : (
                              <>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  Amt
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  Amt
                                </th>
                              </>
                            ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {itemRows.map((row, idx) => (
                          <tr key={row.key}>
                            <td className="border-r border-slate-200 p-[2mm] tabular-nums align-top">
                              {idx + 1}
                            </td>
                            <td className="invoice-item-cell border-r border-slate-200 p-[2mm] align-top">
                              <div className="line-clamp-2 font-medium text-slate-900 leading-tight">
                                {row.name}
                              </div>
                              {row.sku && (
                                <div className="mt-0.5 text-[7pt] text-slate-500">
                                  {row.sku}
                                </div>
                              )}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] whitespace-nowrap align-top">
                              {row.hsn}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              {row.qty} {row.unit}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              {fmtINR(row.unitPrice)}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              {fmtINR(row.disc)}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              {fmtINR(row.taxable)}
                            </td>
                            {!isBillOfSupply &&
                              (isInterState ? (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtPct(row.igstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtINR(row.igst)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtPct(row.cgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtINR(row.cgst)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtPct(row.sgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtINR(row.sgst)}
                                  </td>
                                </>
                              ))}
                            <td className="p-[2mm] text-right tabular-nums whitespace-nowrap font-semibold text-slate-900 align-top">
                              {fmtINR(row.lineTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-500">
                    <span>
                      {allItemsInclusive
                        ? `Rate is GST-inclusive. Taxable = Rate ÷ (1 + GST%) − Disc.${
                            effectiveDiscount > 0 && discountPctLabel
                              ? ` Bill discount of ${discountPctLabel} is allocated to items.`
                              : ''
                          }`
                        : `Rate is GST-exclusive. Taxable = Rate × Qty − Disc.${
                            effectiveDiscount > 0 && discountPctLabel
                              ? ` Bill discount of ${discountPctLabel} is allocated to items.`
                              : ''
                          }`}
                    </span>
                    <span className="tabular-nums font-medium text-slate-600">
                      Total Qty: {totalQty}
                    </span>
                  </div>
                </div>
              )}

              {/* D. Extra Charges Table (aligned with Items table via shared colgroup) */}
              {!isDeliveryChallan && freightCharges.length > 0 && (
                <div>
                  <div className={`mb-1 ${SECTION_LABEL_CLS}`}>Extra Charges</div>
                  <div className="invoice-table-scroll overflow-x-auto">
                    <table className="invoice-template-table w-full table-fixed border-collapse border border-slate-300 text-left text-[8pt]">
                      {renderSharedColgroup()}
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-800 text-[7.5pt]">
                          <th colSpan={2} className="border-r border-slate-200 p-[2mm]">
                            Charge
                          </th>
                          <th className="border-r border-slate-200 p-[2mm]">SAC</th>
                          <th className="border-r border-slate-200 p-[2mm] text-right">
                            Qty
                          </th>
                          <th className="border-r border-slate-200 p-[2mm] text-right">
                            Amount
                          </th>
                          <th className="border-r border-slate-200 p-[2mm] text-right">
                            Disc
                          </th>
                          <th className="border-r border-slate-200 p-[2mm] text-right">
                            Taxable
                          </th>
                          {!isBillOfSupply &&
                            (isInterState ? (
                              <>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  IGST %
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  Amt
                                </th>
                              </>
                            ) : (
                              <>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  Amt
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  Amt
                                </th>
                              </>
                            ))}
                          <th className="p-[2mm] text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {freightCharges.map((c) => (
                          <tr key={c.id}>
                            <td
                              colSpan={2}
                              className="border-r border-slate-200 p-[2mm] font-medium text-slate-900 whitespace-nowrap"
                            >
                              {c.label}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] whitespace-nowrap">
                              {c.sacCode}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap text-slate-500">
                              —
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(Number(c.amount ?? c.taxableAmount))}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(Number(c.discountAmount || 0))}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(c.taxableAmount)}
                            </td>
                            {!isBillOfSupply &&
                              (isInterState ? (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtPct(c.igstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(c.igstAmount)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtPct(c.cgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(c.cgstAmount)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtPct(c.sgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(c.sgstAmount)}
                                  </td>
                                </>
                              ))}
                            <td className="p-[2mm] text-right tabular-nums whitespace-nowrap font-semibold text-slate-900">
                              {fmtINR(c.totalAmount)}
                            </td>
                          </tr>
                        ))}
                        {freightCharges.length > 1 && (
                          <tr className="border-t border-slate-300 bg-slate-50 font-semibold">
                            <td colSpan={6} className="border-r border-slate-200 p-[2mm]">
                              Total Extra Charges
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(chargesTaxableSum)}
                            </td>
                            {!isBillOfSupply &&
                              (isInterState ? (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm]" />
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(
                                      freightCharges.reduce((s, c) => s + c.igstAmount, 0),
                                    )}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm]" />
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(
                                      freightCharges.reduce((s, c) => s + c.cgstAmount, 0),
                                    )}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm]" />
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(
                                      freightCharges.reduce((s, c) => s + c.sgstAmount, 0),
                                    )}
                                  </td>
                                </>
                              ))}
                            <td className="p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(chargesLineTotalSum)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Lower Section: Left = Amount in Words + Tax Summary by Rate + Bank/Terms | Right = Totals */}
              {isDeliveryChallan ? (
                <div className="invoice-no-break grid grid-cols-1 gap-4 border-t border-slate-300 pt-3 text-xs sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className={SECTION_LABEL_CLS}>Delivery Instructions</div>
                    <div className="text-slate-700">
                      {deliveryMeta.deliveryInstructions || invoice.notes || '—'}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className={SECTION_LABEL_CLS}>Delivery Acknowledgement</div>
                    {deliveryAck ? (
                      <>
                        <div>
                          Status:{' '}
                          <strong>
                            {String(deliveryAck.deliveryStatus).replace(/_/g, ' ')}
                          </strong>
                        </div>
                        <div>
                          Received By: <strong>{deliveryAck.receivedBy}</strong> (
                          {fmtDateDDMMYYYY(deliveryAck.receivedDate)})
                        </div>
                      </>
                    ) : (
                      <div className="text-slate-500">Pending Acknowledgement</div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="invoice-no-break grid grid-cols-1 gap-5 border-t border-slate-300 pt-3 sm:grid-cols-2">
                  {/* Left: Amount in Words, Tax Summary by Rate, Bank Details, Terms */}
                  <div className="space-y-3">
                    <div>
                      <div className={SECTION_LABEL_CLS}>Amount in Words</div>
                      <div className="mt-0.5 text-[10.5px] font-semibold text-slate-900">
                        {amountInWordsINR(grandTotal)}
                      </div>
                    </div>

                    {!isBillOfSupply && taxSlabs.length > 0 && (
                      <div>
                        <div className={`mb-1 ${SECTION_LABEL_CLS}`}>
                          Tax Summary by Rate
                        </div>
                        <table className="w-full border-collapse border border-slate-300 text-left text-[8pt]">
                          <thead>
                            <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-700 text-[7.5pt]">
                              <th className="border-r border-slate-200 px-2 py-1">Rate</th>
                              <th className="border-r border-slate-200 px-2 py-1 text-right">
                                Taxable
                              </th>
                              {isInterState ? (
                                <th className="border-r border-slate-200 px-2 py-1 text-right">
                                  IGST
                                </th>
                              ) : (
                                <>
                                  <th className="border-r border-slate-200 px-2 py-1 text-right">
                                    CGST
                                  </th>
                                  <th className="border-r border-slate-200 px-2 py-1 text-right">
                                    SGST
                                  </th>
                                </>
                              )}
                              <th className="px-2 py-1 text-right">Total Tax</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {taxSlabs.map((slab) => (
                              <tr key={slab.gstRate}>
                                <td className="border-r border-slate-200 px-2 py-1 tabular-nums">
                                  {fmtPct(slab.gstRate)}
                                </td>
                                <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                  {fmtINR(slab.taxable)}
                                </td>
                                {isInterState ? (
                                  <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(slab.igst)}
                                  </td>
                                ) : (
                                  <>
                                    <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                      {fmtINR(slab.cgst)}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                      {fmtINR(slab.sgst)}
                                    </td>
                                  </>
                                )}
                                <td className="px-2 py-1 text-right tabular-nums whitespace-nowrap font-medium">
                                  {fmtINR(slab.totalTax)}
                                </td>
                              </tr>
                            ))}
                            <tr className="border-t border-slate-300 bg-slate-50 font-semibold">
                              <td className="border-r border-slate-200 px-2 py-1">Total</td>
                              <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                {fmtINR(totalTaxableValue)}
                              </td>
                              {isInterState ? (
                                <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                  {fmtINR(totalIgst)}
                                </td>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(totalCgst)}
                                  </td>
                                  <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(totalSgst)}
                                  </td>
                                </>
                              )}
                              <td className="px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                {fmtINR(totalTax)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {seller?.bankDetails && (
                      <div>
                        <div className={SECTION_LABEL_CLS}>Bank Details</div>
                        <div className="mt-0.5 text-[10px] text-slate-600">
                          {seller.bankDetails}
                        </div>
                      </div>
                    )}
                    {invoice.terms && (
                      <div>
                        <div className={SECTION_LABEL_CLS}>Terms &amp; Conditions</div>
                        <div className="mt-0.5 text-[10px] text-slate-600">
                          {invoice.terms}
                        </div>
                      </div>
                    )}
                    {invoice.notes && (
                      <div>
                        <div className={SECTION_LABEL_CLS}>Notes</div>
                        <div className="mt-0.5 text-[10px] text-slate-600">
                          {invoice.notes}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: Totals Panel */}
                  <div className="space-y-1 text-[10.5px]">
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-600">
                        Items Subtotal (taxable, before discount)
                      </span>
                      <span className="tabular-nums font-medium whitespace-nowrap">
                        {fmtINR(itemsSubtotalBeforeDiscount)}
                      </span>
                    </div>
                    {chargesTaxableSum > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-600">Extra Charges (taxable)</span>
                        <span className="tabular-nums font-medium whitespace-nowrap">
                          {fmtINR(chargesTaxableSum)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 text-slate-800">
                      <span>Gross Taxable Value</span>
                      <span className="tabular-nums font-medium whitespace-nowrap">
                        {fmtINR(grossTaxableValue)}
                      </span>
                    </div>
                    {effectiveDiscount > 0 && (
                      <div className="flex justify-between gap-4 text-emerald-700">
                        <span>
                          Less: Discount{discountPctLabel ? ` (${discountPctLabel} on items)` : ''}
                        </span>
                        <span className="tabular-nums font-medium whitespace-nowrap">
                          −{fmtINR(effectiveDiscount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold text-slate-900">
                      <span>Total Taxable Value</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {fmtINR(totalTaxableValue)}
                      </span>
                    </div>

                    {!isBillOfSupply && !isInterState && (
                      <>
                        {taxSlabs
                          .filter((s) => s.cgst > 0)
                          .map((s) => (
                            <div
                              key={`cgst-${s.gstRate}`}
                              className="flex justify-between gap-4 text-slate-600"
                            >
                              <span>
                                CGST @{fmtPct(s.gstRate / 2)} on {fmtINR(s.taxable)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                {fmtINR(s.cgst)}
                              </span>
                            </div>
                          ))}
                        <div className="flex justify-between gap-4 font-medium text-slate-800">
                          <span>Total CGST</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(totalCgst)}
                          </span>
                        </div>
                        {taxSlabs
                          .filter((s) => s.sgst > 0)
                          .map((s) => (
                            <div
                              key={`sgst-${s.gstRate}`}
                              className="flex justify-between gap-4 text-slate-600"
                            >
                              <span>
                                SGST @{fmtPct(s.gstRate / 2)} on {fmtINR(s.taxable)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                {fmtINR(s.sgst)}
                              </span>
                            </div>
                          ))}
                        <div className="flex justify-between gap-4 font-medium text-slate-800">
                          <span>Total SGST</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(totalSgst)}
                          </span>
                        </div>
                      </>
                    )}

                    {!isBillOfSupply && isInterState && (
                      <>
                        {taxSlabs
                          .filter((s) => s.igst > 0)
                          .map((s) => (
                            <div
                              key={`igst-${s.gstRate}`}
                              className="flex justify-between gap-4 text-slate-600"
                            >
                              <span>
                                IGST @{fmtPct(s.gstRate)} on {fmtINR(s.taxable)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                {fmtINR(s.igst)}
                              </span>
                            </div>
                          ))}
                        <div className="flex justify-between gap-4 font-medium text-slate-800">
                          <span>Total IGST</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(totalIgst)}
                          </span>
                        </div>
                      </>
                    )}

                    {!isBillOfSupply && totalCess > 0 && (
                      <div className="flex justify-between gap-4 font-medium text-slate-800">
                        <span>Total Cess</span>
                        <span className="tabular-nums whitespace-nowrap">
                          {fmtINR(totalCess)}
                        </span>
                      </div>
                    )}

                    {!isBillOfSupply && (
                      <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold text-slate-900">
                        <span>Total Tax</span>
                        <span className="tabular-nums whitespace-nowrap">
                          {fmtINR(totalTax)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between gap-4 text-slate-600">
                      <span>Round off</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {roundOff < 0 ? `−${fmtINR(Math.abs(roundOff))}` : fmtINR(roundOff)}
                      </span>
                    </div>

                    <div className="invoice-template-total flex justify-between gap-4 rounded bg-slate-100 px-2 py-1.5 text-[12.5px] font-bold text-slate-900 border border-slate-300">
                      <span>{isProforma ? 'ESTIMATED TOTAL' : 'GRAND TOTAL'}</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {fmtINR(grandTotal)}
                      </span>
                    </div>

                    <div className="flex justify-between gap-4 text-slate-600">
                      <span>Paid</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {fmtINR(paidAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 font-bold text-slate-900">
                      <span>BALANCE DUE</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {fmtINR(balanceDue)}
                      </span>
                    </div>

                    <div className="pt-1 text-right text-[9px] text-slate-500 tabular-nums">
                      Check: {fmtINR(totalTaxableValue)} + {fmtINR(totalTax)}
                      {totalCess > 0 ? ` + ${fmtINR(totalCess)}` : ''}
                      {roundOff !== 0
                        ? ` ${roundOff < 0 ? '−' : '+'} ${fmtINR(Math.abs(roundOff))}`
                        : ''}{' '}
                      = {fmtINR(grandTotal)} · Items ({fmtINR(itemsLineTotalSum)})
                      {chargesLineTotalSum > 0
                        ? ` + Charges (${fmtINR(chargesLineTotalSum)})`
                        : ''}
                      {roundOff !== 0
                        ? ` ${roundOff < 0 ? '−' : '+'} ${fmtINR(Math.abs(roundOff))}`
                        : ''}{' '}
                      = {fmtINR(grandTotal)}
                    </div>
                  </div>
                </div>
              )}

              {/* G. Footer */}
              <div className="invoice-no-break flex flex-wrap items-end justify-between gap-4 border-t border-slate-300 pt-3 text-[9.5px] text-slate-500">
                <span className="max-w-lg">
                  {seller?.declaration ||
                    (isBillOfSupply
                      ? 'Supply of exempted/nil-rated goods or services. No GST charged.'
                      : 'Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.')}
                </span>
                <div className="flex items-end gap-6 shrink-0">
                  <span>Page 1 of 1</span>
                  <div className="text-right">
                    <div className="h-7" />
                    <span className="border-t border-slate-300 pt-1 font-semibold text-slate-800">
                      Authorised Signatory
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </InvoiceTemplatePrintRoot>
      )}
    </Modal>
  );
}
