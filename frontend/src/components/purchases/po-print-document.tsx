'use client';

import React from 'react';
import { clsx } from 'clsx';
import { CheckCircle2, Clock, FileText, XCircle } from 'lucide-react';
import { formatSupplierDisplayName } from '@/lib/formatters';

export interface PoPrintDocumentProps {
  business: any;
  doc: any;
  orderDetail?: any;
  prDetail?: any;
  conversionTrail?: any;
}

function formatDate(value?: string | Date | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatCurrency(value: unknown): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `₹ ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function joinParts(parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
    .join(', ');
}

function formatStatusLabel(status?: string | null): string {
  if (!status) return 'Pending';
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

type StageTone = 'completed' | 'current' | 'pending' | 'rejected';

function isRejectedStatus(status?: string | null): boolean {
  const s = String(status || '').toUpperCase();
  return s === 'REJECTED' || s === 'CANCELLED' || s === 'VOID';
}

function isCompletedStatus(status?: string | null): boolean {
  const s = String(status || '').toUpperCase();
  return ['APPROVED', 'CONVERTED', 'COMPLETED', 'CLOSED', 'POSTED', 'RECEIVED', 'FULLY_RECEIVED', 'PAID'].includes(s);
}

function getStageStyles(tone: StageTone) {
  switch (tone) {
    case 'completed':
      return {
        card: 'border-emerald-300 bg-emerald-50/50',
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        dot: 'bg-emerald-600 text-white',
        label: 'text-emerald-800',
      };
    case 'current':
      return {
        card: 'border-blue-400 bg-blue-50/60 ring-1 ring-blue-500/30',
        badge: 'bg-blue-100 text-blue-800 border-blue-200',
        dot: 'bg-blue-600 text-white',
        label: 'text-blue-800',
      };
    case 'rejected':
      return {
        card: 'border-red-300 bg-red-50/60',
        badge: 'bg-red-100 text-red-800 border-red-200',
        dot: 'bg-red-600 text-white',
        label: 'text-red-800',
      };
    default:
      return {
        card: 'border-slate-200 bg-slate-50/70',
        badge: 'bg-slate-100 text-slate-600 border-slate-200',
        dot: 'bg-slate-300 text-slate-600',
        label: 'text-slate-600',
      };
  }
}

export function PoPrintDocument({
  business,
  doc,
  orderDetail,
  prDetail,
  conversionTrail,
}: PoPrintDocumentProps) {
  const po = { ...doc, ...(orderDetail || {}) };
  const poNumber = po.docNo || po.orderNumber || '—';
  const companyName = business?.tradeName || business?.legalName || 'NIRVAGAM';
  const branch = po.branch || doc?.branch;
  const supplier = po.supplier || doc?.supplier;

  const companyAddress = joinParts([
    business?.addressLine1 || branch?.addressLine1,
    business?.addressLine2 || branch?.addressLine2,
    business?.city || branch?.city,
    business?.state || branch?.state,
    business?.pincode || branch?.pincode,
  ]);

  const deliveryAddress = joinParts([
    branch?.name,
    branch?.addressLine1,
    branch?.addressLine2,
    branch?.city,
    branch?.state,
    branch?.pincode,
  ]);

  const supplierAddress = joinParts([
    supplier?.addressLine1 || supplier?.addressStreet,
    supplier?.addressLine2,
    supplier?.city,
    supplier?.state,
    supplier?.pincode,
  ]);

  const supplierContact = [supplier?.phone || supplier?.mobile, supplier?.email]
    .filter(Boolean)
    .join(' · ');

  const companyContact = [
    business?.phone || branch?.phone,
    business?.email || branch?.email,
  ]
    .filter(Boolean)
    .join(' · ');

  const companyGstin = branch?.gstin || business?.gstin;
  const items: any[] = po.items || doc?.items || [];

  const taxableAmount = Number(po.taxableAmount ?? 0);
  const discountAmount = Number(po.discountAmount ?? 0);
  const cgstAmount = Number(po.cgstAmount ?? 0);
  const sgstAmount = Number(po.sgstAmount ?? 0);
  const igstAmount = Number(po.igstAmount ?? 0);
  const vatAmount = Number(po.vatAmount ?? 0);
  const totalTax = Number(po.totalTax ?? 0);
  const additionalCharges = Number(po.additionalCharges ?? 0);
  const roundOff = Number(po.roundOff ?? 0);
  const grandTotal = Number(po.grandTotal ?? po.totalAmount ?? 0);
  const hasTaxBreakdown = cgstAmount > 0 || sgstAmount > 0 || igstAmount > 0 || vatAmount > 0;

  // Stage computations for Page 2
  const prRecord = conversionTrail?.purchaseRequest || prDetail || null;
  const poRecord = conversionTrail?.purchaseOrder || po;
  const grnRecords: any[] = conversionTrail?.grns || [];
  const invoiceRecords: any[] = conversionTrail?.invoices || [];

  const prTone: StageTone = !prRecord
    ? 'pending'
    : isRejectedStatus(prRecord.status)
      ? 'rejected'
      : 'completed';

  const poTone: StageTone = isRejectedStatus(poRecord?.status || po.status)
    ? 'rejected'
    : grnRecords.length > 0 || invoiceRecords.length > 0 || isCompletedStatus(poRecord?.status || po.status)
      ? 'completed'
      : 'current';

  const grnTone: StageTone =
    grnRecords.length === 0
      ? 'pending'
      : grnRecords.every((g) => isRejectedStatus(g.status))
        ? 'rejected'
        : invoiceRecords.length > 0 || grnRecords.every((g) => isCompletedStatus(g.status))
          ? 'completed'
          : 'current';

  const invTone: StageTone =
    invoiceRecords.length === 0
      ? 'pending'
      : invoiceRecords.every((inv) => isRejectedStatus(inv.status))
        ? 'rejected'
        : invoiceRecords.every((inv) => isCompletedStatus(inv.status))
          ? 'completed'
          : 'current';

  const poStatusTone = isRejectedStatus(po.status)
    ? 'bg-red-50 text-red-700 border-red-200'
    : isCompletedStatus(po.status)
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-blue-50 text-blue-700 border-blue-200';

  const convertedBy =
    po.createdBy?.name ||
    po.createdByName ||
    prRecord?.createdBy?.name ||
    prRecord?.requesterName ||
    null;

  const department =
    po.department ||
    prRecord?.department ||
    null;

  const conversionDateTime = po.createdAt || po.orderDate;

  return (
    <div className="po-print-a4-root space-y-6 print:space-y-0 text-slate-900">
      {/* ================================================================== */}
      {/* PAGE 1 — PURCHASE ORDER                                            */}
      {/* ================================================================== */}
      <section className="po-print-a4-page w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white border border-slate-200/90 rounded-lg shadow-md p-6 sm:p-[12mm_14mm] flex flex-col justify-between text-[11px] leading-relaxed">
        <div className="space-y-4">
          {/* Header */}
          <header className="flex flex-col sm:flex-row print:flex-row sm:items-start print:items-start justify-between gap-4 border-b-2 border-[#0f172a] pb-4">
            <div className="flex items-start gap-3 min-w-0">
              {business?.logoUrl ? (
                <img
                  src={business.logoUrl}
                  alt={companyName}
                  className="h-11 w-11 rounded-lg object-contain border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="h-11 w-11 rounded-lg bg-[#0f172a] text-white flex items-center justify-center shrink-0"
                >
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 19V5l8 7 8-7v14" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8]">
                  NIRVAGAM ERP
                </div>
                <h1 className="text-base font-bold text-[#0f172a] leading-snug">
                  {companyName}
                </h1>
                {companyAddress && (
                  <p className="text-[10.5px] text-slate-600 mt-0.5 max-w-md">
                    {companyAddress}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-600 mt-1">
                  {companyContact && <span>{companyContact}</span>}
                  {companyGstin && (
                    <span className="font-mono font-medium text-slate-700">
                      GSTIN: {companyGstin}
                    </span>
                  )}
                  {business?.pan && (
                    <span className="font-mono text-slate-600">PAN: {business.pan}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="sm:text-right print:text-right shrink-0">
              <div className="invoice-template-title text-sm font-bold tracking-[0.12em] uppercase text-[#1d4ed8]">
                PURCHASE ORDER
              </div>
              <div className="font-mono text-base font-bold text-[#0f172a] mt-1">
                {poNumber}
              </div>
              <div className="text-[10.5px] text-slate-600 mt-0.5">
                Order Date: <span className="font-medium text-slate-800">{formatDate(po.orderDate)}</span>
              </div>
              <div className="mt-1.5 inline-flex items-center">
                <span className={clsx('rounded-full border px-2.5 py-0.5 text-[10px] font-semibold', poStatusTone)}>
                  {formatStatusLabel(po.status)}
                </span>
              </div>
            </div>
          </header>

          {/* Supplier Details & Order Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3.5 po-print-avoid-break">
            {/* Supplier Details */}
            <div className="invoice-template-card rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#1d4ed8]">
                Supplier Details
              </div>
              <div className="text-xs font-bold text-[#0f172a]">
                {formatSupplierDisplayName(supplier) || '—'}
              </div>
              {supplierAddress && (
                <p className="text-[10.5px] text-slate-600">{supplierAddress}</p>
              )}
              {supplier?.gstin && (
                <div className="text-[10.5px] font-mono text-slate-700">
                  GSTIN: {supplier.gstin}
                </div>
              )}
              {supplierContact && (
                <div className="text-[10px] text-slate-600">{supplierContact}</div>
              )}
            </div>

            {/* Order Information */}
            <div className="invoice-template-card rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#1d4ed8]">
                Order Information
              </div>
              <div className="grid grid-cols-[112px_1fr] gap-y-1 text-[10.5px]">
                <span className="text-slate-500">Expected Delivery:</span>
                <span className="font-medium text-slate-800">
                  {po.expectedDate ? formatDate(po.expectedDate) : 'Not specified'}
                </span>

                <span className="text-slate-500">Delivery Address:</span>
                <span className="text-slate-800">{deliveryAddress || '—'}</span>

                {(po.notes || po.terms) && (
                  <>
                    <span className="text-slate-500">Notes / Terms:</span>
                    <span className="text-slate-700 break-words">
                      {[po.notes, po.terms].filter(Boolean).join(' — ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Items Ordered Table */}
          <div>
            <table className="invoice-template-table w-full table-fixed border-collapse text-[10.5px] border border-slate-200">
              <thead>
                <tr className="bg-[#0f172a] text-white text-[9.5px] uppercase tracking-wider">
                  <th className="py-2 px-2 text-left w-[34px]">S.No</th>
                  <th className="py-2 px-2 text-left w-[32%]">Item</th>
                  <th className="py-2 px-2 text-left w-[68px]">HSN</th>
                  <th className="py-2 px-2 text-right w-[52px]">Qty</th>
                  <th className="py-2 px-2 text-left w-[52px]">Unit</th>
                  <th className="py-2 px-2 text-right w-[78px]">Rate</th>
                  <th className="py-2 px-2 text-right w-[50px]">GST %</th>
                  <th className="py-2 px-2 text-right w-[86px]">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-4 px-3 text-center text-slate-400">
                      No line items recorded.
                    </td>
                  </tr>
                ) : (
                  items.map((item: any, idx: number) => {
                    const itemTitle =
                      item.itemName ||
                      item.variant?.product?.name ||
                      item.description ||
                      'Item';
                    const variantLabel =
                      item.variant?.name && item.variant.name !== itemTitle
                        ? item.variant.name
                        : null;
                    const itemCode = item.variant?.sku || item.variant?.product?.sku || null;
                    const hsn = item.variant?.product?.hsnCode || item.hsnCode || '—';
                    const unit = item.unit || 'PCS';
                    const qty = Number(item.quantity ?? 0);
                    const rate = Number(item.unitRate ?? item.unitCost ?? 0);
                    const taxRate = Number(item.taxRate ?? 0);
                    const rowTotal = Number(item.totalAmount ?? qty * rate);

                    return (
                      <tr key={item.id || idx} className="odd:bg-white even:bg-slate-50/40">
                        <td className="py-2 px-2 text-slate-500 font-mono align-top">{idx + 1}</td>
                        <td className="py-2 px-2 align-top">
                          <div className="font-semibold text-slate-900 break-words">
                            {itemTitle}
                            {variantLabel ? ` (${variantLabel})` : ''}
                          </div>
                          {itemCode && (
                            <div className="text-[9.5px] font-mono text-slate-500 mt-0.5">
                              Code: {itemCode}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-600 align-top">{hsn}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-800 align-top">
                          {qty}
                        </td>
                        <td className="py-2 px-2 text-slate-600 uppercase align-top">{unit}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-800 align-top">
                          {formatCurrency(rate)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 align-top">
                          {taxRate}%
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 align-top">
                          {formatCurrency(rowTotal)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Calculation Summary */}
          <div className="flex justify-end po-print-avoid-break">
            <div className="invoice-template-card w-full sm:w-72 print:w-72 rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5 text-[10.5px]">
              <div className="flex justify-between text-slate-600">
                <span>Taxable Amount</span>
                <span className="font-mono tabular-nums font-medium text-slate-800">
                  {formatCurrency(taxableAmount)}
                </span>
              </div>

              {discountAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    - {formatCurrency(discountAmount)}
                  </span>
                </div>
              )}

              {hasTaxBreakdown ? (
                <>
                  {cgstAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>CGST</span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {formatCurrency(cgstAmount)}
                      </span>
                    </div>
                  )}
                  {sgstAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>SGST</span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {formatCurrency(sgstAmount)}
                      </span>
                    </div>
                  )}
                  {igstAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>IGST</span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {formatCurrency(igstAmount)}
                      </span>
                    </div>
                  )}
                  {vatAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>VAT</span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {formatCurrency(vatAmount)}
                      </span>
                    </div>
                  )}
                </>
              ) : totalTax > 0 ? (
                <div className="flex justify-between text-slate-600">
                  <span>Total Tax (GST)</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {formatCurrency(totalTax)}
                  </span>
                </div>
              ) : null}

              {additionalCharges > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Extra Charges</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {formatCurrency(additionalCharges)}
                  </span>
                </div>
              )}

              {roundOff !== 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Rounding</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {roundOff > 0 ? `+ ${formatCurrency(roundOff)}` : `- ${formatCurrency(Math.abs(roundOff))}`}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center border-t-2 border-[#0f172a] pt-2 mt-1">
                <span className="invoice-template-title font-bold text-xs text-[#0f172a]">
                  Grand Total ({po.currencyCode || 'INR'})
                </span>
                <span className="font-mono tabular-nums font-bold text-sm text-[#1d4ed8]">
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Page 1 */}
        <footer className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row print:flex-row sm:items-end print:items-end justify-between gap-4 text-[10px] text-slate-500 po-print-avoid-break">
          <div className="space-y-0.5">
            <div className="font-semibold text-slate-700">Generated by NIRVAGAM ERP</div>
            <div>
              {[business?.legalName || companyName, business?.website || business?.email]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>

          <div className="font-medium text-slate-600">Page 1 of 2</div>

          <div className="text-right">
            {business?.signatureUrl && (
              <img
                src={business.signatureUrl}
                alt="Authorized Signature"
                className="h-9 ml-auto mb-1 object-contain"
              />
            )}
            <div className="w-40 border-b border-slate-400 mb-1 ml-auto" />
            <div className="font-medium text-slate-700">Authorized Signatory</div>
          </div>
        </footer>
      </section>

      {/* ================================================================== */}
      {/* PAGE 2 — DOCUMENT CONVERSION TRAIL                                 */}
      {/* ================================================================== */}
      <section className="po-print-a4-page w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white border border-slate-200/90 rounded-lg shadow-md p-6 sm:p-[12mm_14mm] flex flex-col justify-between text-[11px] leading-relaxed">
        <div className="space-y-6">
          {/* Page 2 Header */}
          <header className="flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-3 border-b-2 border-[#0f172a] pb-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8]">
                {companyName}
              </div>
              <h2 className="text-lg font-bold text-[#0f172a] mt-0.5">
                Document Conversion Trail
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Procurement Flow for <span className="font-mono font-semibold text-slate-800">{poNumber}</span>
              </p>
            </div>
            <div className="sm:text-right print:text-right">
              <span className={clsx('inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold', poStatusTone)}>
                {formatStatusLabel(po.status)}
              </span>
              <div className="text-[10px] text-slate-500 mt-1">
                4-Stage Procurement Lifecycle
              </div>
            </div>
          </header>

          {/* Horizontal 4-Stage Procurement Timeline */}
          <div className="space-y-2.5 po-print-avoid-break">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Procurement Timeline
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 print:grid-cols-4 gap-3 items-stretch">
              {/* Stage 1: Purchase Request (PR) */}
              {(() => {
                const st = getStageStyles(prTone);
                return (
                  <div className={clsx('rounded-lg border p-3.5 flex flex-col justify-between space-y-2', st.card)}>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={clsx('h-5 w-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold', st.dot)}>
                          {prTone === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : prTone === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            '1'
                          )}
                        </span>
                        <span className={clsx('rounded-full border px-2 py-0.5 text-[9.5px] font-semibold', st.badge)}>
                          {prRecord ? formatStatusLabel(prRecord.status) : 'Not Created'}
                        </span>
                      </div>
                      <div className={clsx('text-[10.5px] font-bold uppercase tracking-wide', st.label)}>
                        1. Purchase Request (PR)
                      </div>
                    </div>

                    {prRecord ? (
                      <div className="space-y-0.5 pt-1 border-t border-slate-200/70">
                        <div className="font-mono font-bold text-xs text-slate-900">
                          {prRecord.docNo || prRecord.requestNumber}
                        </div>
                        <div className="text-[10px] text-slate-600">
                          {formatDate(prRecord.requestDate)}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10.5px] text-slate-500 italic pt-1 border-t border-slate-200/70">
                        Not Created
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Stage 2: Purchase Order (PO) */}
              {(() => {
                const st = getStageStyles(poTone);
                return (
                  <div className={clsx('rounded-lg border p-3.5 flex flex-col justify-between space-y-2', st.card)}>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={clsx('h-5 w-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold', st.dot)}>
                          {poTone === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : poTone === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <FileText className="w-3 h-3" />
                          )}
                        </span>
                        <span className={clsx('rounded-full border px-2 py-0.5 text-[9.5px] font-semibold', st.badge)}>
                          {formatStatusLabel(poRecord?.status || po.status)}
                        </span>
                      </div>
                      <div className={clsx('text-[10.5px] font-bold uppercase tracking-wide', st.label)}>
                        2. Purchase Order (PO)
                      </div>
                    </div>

                    <div className="space-y-0.5 pt-1 border-t border-slate-200/70">
                      <div className="font-mono font-bold text-xs text-slate-900">
                        {poRecord?.docNo || poRecord?.orderNumber || poNumber}
                      </div>
                      <div className="text-[10px] text-slate-600">
                        {formatDate(poRecord?.orderDate || po.orderDate)}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Stage 3: Goods Received (GRN) */}
              {(() => {
                const st = getStageStyles(grnTone);
                return (
                  <div className={clsx('rounded-lg border p-3.5 flex flex-col justify-between space-y-2', st.card)}>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={clsx('h-5 w-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold', st.dot)}>
                          {grnTone === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : grnTone === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                        </span>
                        <span className={clsx('rounded-full border px-2 py-0.5 text-[9.5px] font-semibold', st.badge)}>
                          {grnRecords.length > 0
                            ? formatStatusLabel(grnRecords[grnRecords.length - 1].status)
                            : 'Pending'}
                        </span>
                      </div>
                      <div className={clsx('text-[10.5px] font-bold uppercase tracking-wide', st.label)}>
                        3. Goods Received (GRN)
                      </div>
                    </div>

                    {grnRecords.length > 0 ? (
                      <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                        {grnRecords.map((g: any) => (
                          <div key={g.id} className="text-[10px]">
                            <div className="font-mono font-bold text-slate-900">
                              {g.docNo || g.grnNumber}
                            </div>
                            <div className="text-slate-600">
                              {formatDate(g.grnDate)} · {formatStatusLabel(g.status)}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[10.5px] text-slate-500 italic pt-1 border-t border-slate-200/70">
                        Not Created
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Stage 4: Purchase Invoice */}
              {(() => {
                const st = getStageStyles(invTone);
                return (
                  <div className={clsx('rounded-lg border p-3.5 flex flex-col justify-between space-y-2', st.card)}>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={clsx('h-5 w-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold', st.dot)}>
                          {invTone === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : invTone === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                        </span>
                        <span className={clsx('rounded-full border px-2 py-0.5 text-[9.5px] font-semibold', st.badge)}>
                          {invoiceRecords.length > 0
                            ? formatStatusLabel(invoiceRecords[invoiceRecords.length - 1].status)
                            : 'Pending'}
                        </span>
                      </div>
                      <div className={clsx('text-[10.5px] font-bold uppercase tracking-wide', st.label)}>
                        4. Purchase Invoice
                      </div>
                    </div>

                    {invoiceRecords.length > 0 ? (
                      <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                        {invoiceRecords.map((inv: any) => (
                          <div key={inv.id} className="text-[10px]">
                            <div className="font-mono font-bold text-slate-900">
                              {inv.docNo || inv.invoiceNumber}
                            </div>
                            <div className="text-slate-600">
                              {formatDate(inv.invoiceDate)} · {formatStatusLabel(inv.status)}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[10.5px] text-slate-500 italic pt-1 border-t border-slate-200/70">
                        Not Created
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-[10px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                Current Stage
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                Pending / Not Created
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
                Rejected / Cancelled
              </span>
            </div>
          </div>

          {/* Conversion Details Section */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 space-y-3 po-print-avoid-break">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#1d4ed8] border-b border-slate-200 pb-2">
              Conversion Details
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-8 gap-y-3 text-[11px]">
              <div>
                <div className="text-[10px] uppercase tracking-wide text-slate-500">
                  PR Document Number
                </div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {prRecord ? prRecord.docNo || prRecord.requestNumber : 'Not Created'}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-wide text-slate-500">
                  PO Document Number
                </div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {poNumber}
                </div>
              </div>

              {convertedBy && (
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">
                    Converted By
                  </div>
                  <div className="font-medium text-slate-900 mt-0.5">{convertedBy}</div>
                </div>
              )}

              {department && (
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">
                    Department
                  </div>
                  <div className="font-medium text-slate-900 mt-0.5">{department}</div>
                </div>
              )}

              {conversionDateTime && (
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">
                    Conversion Date &amp; Time
                  </div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {formatDateTime(conversionDateTime)}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[10px] uppercase tracking-wide text-slate-500">
                  Current Status
                </div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatStatusLabel(po.status)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Page 2 */}
        <footer className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500 po-print-avoid-break">
          <div>
            {[companyName, branch?.name, branch?.city].filter(Boolean).join(' · ')} · Generated by NIRVAGAM ERP
          </div>
          <div className="font-medium text-slate-600">Page 2 of 2</div>
        </footer>
      </section>
    </div>
  );
}
