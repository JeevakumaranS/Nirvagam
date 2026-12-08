'use client';

import React from 'react';
import { formatSupplierDisplayName } from '@/lib/formatters';

type VoucherType = 'GRN' | 'INVOICE';

interface PurchaseVoucherPrintDocumentProps {
  documentType: VoucherType;
  business: any;
  doc: any;
}

function formatDate(value?: string | Date | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCurrency(value: unknown): string {
  const amount = Number(value ?? 0);
  return `₹ ${(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function joinParts(parts: Array<string | null | undefined>): string {
  return parts
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(', ');
}

function formatStatus(status?: string | null): string {
  if (!status) return 'Pending';
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function PurchaseVoucherPrintDocument({
  documentType,
  business,
  doc,
}: PurchaseVoucherPrintDocumentProps) {
  const isGrn = documentType === 'GRN';
  const title = isGrn ? 'GOODS RECEIVED NOTE (GRN)' : 'PURCHASE INVOICE / VENDOR BILL';
  const documentNumber = doc.docNo || (isGrn ? doc.grnNumber : doc.invoiceNumber) || '—';
  const companyName = business?.tradeName || business?.legalName || 'NIRVAGAM';
  const branch = doc.branch;
  const supplier = doc.supplier;
  const companyAddress = joinParts([
    business?.addressLine1 || branch?.addressLine1,
    business?.addressLine2 || branch?.addressLine2,
    business?.city || branch?.city,
    business?.state || branch?.state,
    business?.pincode || branch?.pincode,
  ]);
  const supplierAddress = joinParts([
    supplier?.addressLine1 || supplier?.addressStreet,
    supplier?.addressLine2,
    supplier?.city,
    supplier?.state,
    supplier?.pincode,
  ]);
  const items: any[] = doc.items || [];
  const taxRows = [
    ['CGST', doc.cgstAmount],
    ['SGST', doc.sgstAmount],
    ['IGST', doc.igstAmount],
    ['VAT', doc.vatAmount],
  ].filter(([, amount]) => Number(amount || 0) > 0) as Array<[string, number]>;

  return (
    <section className="purchase-print-a4-page w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white border border-slate-200/90 rounded-lg shadow-md p-6 sm:p-[12mm_14mm] flex flex-col justify-between text-[11px] leading-relaxed text-slate-900">
      <div className="space-y-4">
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
              <h1 className="text-base font-bold text-[#0f172a] leading-snug">{companyName}</h1>
              {companyAddress && <p className="text-[10.5px] text-slate-600 mt-0.5">{companyAddress}</p>}
              <div className="flex flex-wrap gap-x-3 text-[10px] text-slate-600 mt-1">
                {(business?.phone || branch?.phone) && <span>{business?.phone || branch?.phone}</span>}
                {(business?.email || branch?.email) && <span>{business?.email || branch?.email}</span>}
                {(branch?.gstin || business?.gstin) && (
                  <span className="font-mono">GSTIN: {branch?.gstin || business.gstin}</span>
                )}
              </div>
            </div>
          </div>
          <div className="sm:text-right print:text-right shrink-0">
            <div className="invoice-template-title text-sm font-bold tracking-[0.1em] uppercase text-[#1d4ed8]">{title}</div>
            <div className="font-mono text-base font-bold text-[#0f172a] mt-1">{documentNumber}</div>
            <div className="text-[10.5px] text-slate-600 mt-0.5">
              {isGrn ? 'Received Date' : 'Invoice Date'}:{' '}
              <span className="font-medium text-slate-800">
                {formatDate(isGrn ? doc.grnDate : doc.invoiceDate)}
              </span>
            </div>
            <span className="mt-1.5 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
              {formatStatus(doc.status)}
            </span>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3.5">
          <div className="invoice-template-card rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#1d4ed8]">Supplier Details</div>
            <div className="text-xs font-bold text-[#0f172a]">{formatSupplierDisplayName(supplier) || '—'}</div>
            {supplierAddress && <p className="text-[10.5px] text-slate-600">{supplierAddress}</p>}
            {supplier?.gstin && <div className="text-[10.5px] font-mono text-slate-700">GSTIN: {supplier.gstin}</div>}
            {(supplier?.phone || supplier?.email) && (
              <div className="text-[10px] text-slate-600">{[supplier.phone, supplier.email].filter(Boolean).join(' · ')}</div>
            )}
          </div>

          <div className="invoice-template-card rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#1d4ed8]">
              {isGrn ? 'Receiving Information' : 'Bill Information'}
            </div>
            <div className="grid grid-cols-[105px_1fr] gap-y-1 text-[10.5px]">
              <span className="text-slate-500">Branch:</span>
              <span className="text-slate-800">{branch?.name || '—'}</span>
              {isGrn ? (
                <>
                  {doc.deliveryDate && (
                    <>
                      <span className="text-slate-500">Delivery Date:</span>
                      <span className="text-slate-800">{formatDate(doc.deliveryDate)}</span>
                    </>
                  )}
                  {doc.purchaseOrderId && (
                    <>
                      <span className="text-slate-500">Purchase Order:</span>
                      <span className="font-mono text-slate-800">{doc.purchaseOrder?.docNo || doc.purchaseOrder?.orderNumber || 'Linked'}</span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span className="text-slate-500">Vendor Bill #:</span>
                  <span className="font-mono text-slate-800">{doc.supplierBillNumber || '—'}</span>
                  <span className="text-slate-500">Due Date:</span>
                  <span className="text-slate-800">{formatDate(doc.dueDate)}</span>
                  <span className="text-slate-500">Mode:</span>
                  <span className="text-slate-800">{formatStatus(doc.mode)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div>
          <table className="invoice-template-table w-full table-fixed border-collapse text-[10px] border border-slate-200">
            <thead>
              <tr className="bg-[#0f172a] text-white text-[9px] uppercase tracking-wider">
                <th className="py-2 px-1.5 text-left w-[28px]">#</th>
                <th className="py-2 px-1.5 text-left">{isGrn ? 'Item Received' : 'Item / Description'}</th>
                {isGrn && <th className="py-2 px-1 text-right w-[54px]">Rejected</th>}
                <th className="py-2 px-1 text-right w-[58px]">Qty</th>
                <th className="py-2 px-1 text-left w-[42px]">Unit</th>
                <th className="py-2 px-1 text-right w-[72px]">{isGrn ? 'Unit Cost' : 'Rate'}</th>
                {!isGrn && <th className="py-2 px-1 text-right w-[48px]">GST %</th>}
                <th className="py-2 px-1.5 text-right w-[82px]">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={isGrn ? 7 : 7} className="py-4 px-3 text-center text-slate-400">
                    No line items recorded.
                  </td>
                </tr>
              ) : (
                items.map((item, index) => {
                  const quantity = Number(item.quantity || 0);
                  const rate = Number(item.unitRate ?? item.unitCost ?? 0);
                  const itemTotal = Number(
                    item.totalAmount ??
                      (isGrn
                        ? Number(item.taxableValue ?? quantity * rate) + Number(item.totalTax || 0)
                        : quantity * rate),
                  );
                  const itemName =
                    item.itemName ||
                    item.variant?.product?.name ||
                    item.description ||
                    'Item';
                  const variantName = item.variant?.name && item.variant.name !== itemName
                    ? ` (${item.variant.name})`
                    : '';
                  const hsn = item.variant?.product?.hsnCode || item.hsnCode;

                  return (
                    <tr key={item.id || index} className="odd:bg-white even:bg-slate-50/40">
                      <td className="py-2 px-1.5 text-slate-500 font-mono align-top">{index + 1}</td>
                      <td className="py-2 px-1.5 align-top">
                        <div className="font-semibold text-slate-900 break-words">{itemName}{variantName}</div>
                        {item.description && item.itemName && (
                          <div className="text-[9px] text-slate-500 mt-0.5">{item.description}</div>
                        )}
                        {hsn && <div className="text-[9px] text-slate-500 mt-0.5">HSN: {hsn}</div>}
                      </td>
                      {isGrn && (
                        <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-700 align-top">
                          {Number(item.rejectedQuantity || 0)}
                        </td>
                      )}
                      <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-800 align-top">{quantity}</td>
                      <td className="py-2 px-1 text-slate-600 uppercase align-top">{item.unit || 'PCS'}</td>
                      <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-800 align-top">
                        {formatCurrency(rate)}
                      </td>
                      {!isGrn && (
                        <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-700 align-top">
                          {Number(item.taxRate || 0)}%
                        </td>
                      )}
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums font-semibold text-slate-900 align-top">
                        {formatCurrency(itemTotal)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <div className="invoice-template-card w-full sm:w-72 print:w-72 rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5 text-[10.5px]">
            <div className="flex justify-between text-slate-600">
              <span>Taxable Amount</span>
              <span className="font-mono tabular-nums text-slate-800">{formatCurrency(doc.taxableAmount ?? doc.totalAmount)}</span>
            </div>
            {Number(doc.discountAmount || 0) > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono tabular-nums text-emerald-700">- {formatCurrency(doc.discountAmount)}</span>
              </div>
            )}
            {taxRows.length > 0 ? (
              taxRows.map(([label, amount]) => (
                <div key={label} className="flex justify-between text-slate-600">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums text-slate-800">{formatCurrency(amount)}</span>
                </div>
              ))
            ) : Number(doc.totalTax || 0) > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>Total Tax</span>
                <span className="font-mono tabular-nums text-slate-800">{formatCurrency(doc.totalTax)}</span>
              </div>
            ) : null}
            {Number(doc.additionalCharges || 0) > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Additional Charges</span>
                <span className="font-mono tabular-nums text-slate-800">{formatCurrency(doc.additionalCharges)}</span>
              </div>
            )}
            {Number(doc.roundOff || 0) !== 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Round Off</span>
                <span className="font-mono tabular-nums text-slate-800">{formatCurrency(doc.roundOff)}</span>
              </div>
            )}
            <div className="flex justify-between items-center border-t-2 border-[#0f172a] pt-2 mt-1">
              <span className="invoice-template-title font-bold text-xs text-[#0f172a]">Grand Total ({doc.currencyCode || 'INR'})</span>
              <span className="font-mono tabular-nums font-bold text-sm text-[#1d4ed8]">
                {formatCurrency(doc.grandTotal ?? doc.totalAmount)}
              </span>
            </div>
            {!isGrn && (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>Paid</span>
                  <span className="font-mono tabular-nums text-slate-800">{formatCurrency(doc.paidAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-600 font-semibold">
                  <span>Balance Due</span>
                  <span className="font-mono tabular-nums text-slate-800">{formatCurrency(doc.balanceAmount)}</span>
                </div>
              </>
            )}
          </div>
        </div>

        {(doc.notes || doc.terms) && (
          <div className="rounded-lg border border-slate-200 p-3 text-[10px]">
            {doc.notes && <p><span className="font-semibold text-slate-700">Notes: </span>{doc.notes}</p>}
            {doc.terms && <p className="mt-1"><span className="font-semibold text-slate-700">Terms: </span>{doc.terms}</p>}
          </div>
        )}
      </div>

      <footer className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row print:flex-row sm:items-end print:items-end justify-between gap-4 text-[10px] text-slate-500">
        <div>
          <div className="font-semibold text-slate-700">Generated by NIRVAGAM ERP</div>
          <div>{[business?.legalName || companyName, business?.website || business?.email].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="text-right">
          {business?.signatureUrl && (
            <img src={business.signatureUrl} alt="Authorized Signature" className="h-9 ml-auto mb-1 object-contain" />
          )}
          <div className="w-40 border-b border-slate-400 mb-1 ml-auto" />
          <div className="font-medium text-slate-600">Authorized Signatory</div>
        </div>
      </footer>
    </section>
  );
}
