'use client';

import React from 'react';
import { Printer, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { amountInWordsINR } from '@/lib/indian-states';
import {
  computePrintDocumentData,
  fmtINR,
  PrintSellerInfo,
} from './sales-print-utils';

interface PosReceiptPrintViewProps {
  data: ReturnType<typeof computePrintDocumentData>;
  invoice: any;
  seller?: PrintSellerInfo;
  onPrint: () => void;
}

function formatReceiptDateTime(value: unknown, fallbackDate: string): string {
  if (!value) return fallbackDate;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return fallbackDate;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const datePart = `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
  const hours = d.getHours();
  const minutes = d.getMinutes();
  if (hours === 0 && minutes === 0) return datePart;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${datePart}, ${String(h12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${ampm}`;
}

export function PosReceiptPrintView({
  data,
  invoice,
  seller,
  onPrint,
}: PosReceiptPrintViewProps) {
  const {
    config,
    displayDocNumber,
    invoiceDateFormatted,
    sellerStateCode,
    sellerStateName,
    posCode,
    posName,
    isInterState,
    sellerGstinDisplay,
    sellerAddress,
    displayBillingAddress,
    itemRows,
    freightCharges,
    groupedUnitQtySummary,
    itemsSubtotalBeforeDiscount,
    chargesTaxableSum,
    effectiveDiscount,
    totalTaxableValue,
    totalCgst,
    totalSgst,
    totalIgst,
    totalTax,
    grandTotal,
    roundOff,
    paidAmount,
    balanceDue,
  } = data;

  const companyName = seller?.name || invoice?.branch?.name || 'Company';
  const customerName = invoice?.customer?.name || 'Walk-in Customer';
  const customerPhone = invoice?.customer?.phone;
  const customerGstin = String(invoice?.customer?.gstin || '').trim();
  const sellerPhone = seller?.phone || invoice?.branch?.phone;
  const sellerEmail = seller?.email || invoice?.branch?.email;

  const isCancelled =
    invoice?.documentStatus === 'CANCELLED' ||
    invoice?.status === 'CANCELLED' ||
    Boolean(invoice?.cancelledAt);

  const dateTimeDisplay = formatReceiptDateTime(
    invoice?.createdAt || invoice?.invoiceDate,
    invoiceDateFormatted,
  );
  const placeOfSupplyDisplay = posName
    ? `${posCode ? `${posCode} - ` : ''}${posName}`
    : posCode || '';
  const sellerStateDisplay = sellerStateName
    ? `${sellerStateCode ? `${sellerStateCode} - ` : ''}${sellerStateName}`
    : sellerStateCode || '';
  const supplyTypeDisplay = isInterState
    ? 'Inter-state (IGST)'
    : 'Intra-state (CGST + SGST)';

  const paymentsList = Array.isArray(invoice?.payments) ? invoice.payments : [];
  const paymentModeLabel =
    paymentsList[0]?.mode ||
    invoice?.paymentMode ||
    (paidAmount > 0 ? 'CASH' : 'UNPAID');

  const totalQtyFallback = itemRows.reduce((s, r) => s + Number(r.qty || 0), 0);

  return (
    <div className="pos-modal-print-root font-sans">
      {/* Sticky Action Bar (hidden in print) */}
      <div className="sticky top-0 z-10 mb-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur print:hidden">
        <span className="text-[12px] font-medium text-slate-600">
          80mm POS Thermal Receipt
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={onPrint}
            icon={<Printer className="h-3.5 w-3.5" />}
          >
            Print
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={onPrint}
            icon={<Download className="h-3.5 w-3.5" />}
          >
            Save as PDF
          </Button>
        </div>
      </div>

      {/* Compact 80mm (~302px) Thermal Receipt — no nested scrollbars */}
      <div className="pos-receipt-printable mx-auto w-full max-w-[302px] rounded-lg border border-slate-200 bg-white p-3.5 text-[10.5px] leading-snug text-slate-900 shadow-sm">
        {/* Header */}
        <div className="border-b border-dashed border-slate-300 pb-2.5 text-center">
          {seller?.logoUrl && (
            <img
              src={seller.logoUrl}
              alt={`${companyName} logo`}
              className="mx-auto mb-1.5 h-10 w-10 object-contain"
            />
          )}
          <div className="text-[14px] font-bold tracking-tight text-slate-900 break-words">
            {companyName}
          </div>
          {sellerAddress && (
            <div className="mt-0.5 text-[9.5px] text-slate-600 break-words">
              {sellerAddress}
            </div>
          )}
          {(sellerPhone || sellerEmail) && (
            <div className="mt-0.5 text-[9.5px] text-slate-600 break-words">
              {[sellerPhone && `Ph: ${sellerPhone}`, sellerEmail]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          {sellerGstinDisplay && (
            <div className="mt-0.5 font-mono text-[9.5px] font-semibold text-slate-800">
              GSTIN: {sellerGstinDisplay}
            </div>
          )}
          {sellerStateDisplay && (
            <div className="text-[9.5px] text-slate-600">
              State: {sellerStateDisplay}
            </div>
          )}
        </div>

        {/* Receipt Meta */}
        <div className="border-b border-dashed border-slate-300 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
              POS RECEIPT
            </span>
            {isCancelled ? (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-rose-700">
                CANCELLED
              </span>
            ) : (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-700">
                {balanceDue <= 0.005 && paidAmount > 0
                  ? 'PAID'
                  : paidAmount > 0
                    ? 'PARTIAL'
                    : 'UNPAID'}
              </span>
            )}
          </div>
          <div className="mt-1 space-y-0.5 text-[9.5px]">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Receipt No:</span>
              <span className="font-mono font-semibold text-slate-900">
                {displayDocNumber}
              </span>
            </div>
            {dateTimeDisplay && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Date:</span>
                <span className="text-right font-medium text-slate-900">
                  {dateTimeDisplay}
                </span>
              </div>
            )}
            {placeOfSupplyDisplay && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Place of Supply:</span>
                <span className="text-right font-medium text-slate-900">
                  {placeOfSupplyDisplay}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Supply Type:</span>
              <span className="text-right font-medium text-slate-900">
                {supplyTypeDisplay}
              </span>
            </div>
          </div>
        </div>

        {/* Bill To */}
        <div className="border-b border-dashed border-slate-300 py-2 text-[9.5px]">
          <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
            Bill To
          </div>
          <div className="text-[10.5px] font-semibold text-slate-900 break-words">
            {customerName}
          </div>
          {customerPhone && (
            <div className="text-slate-600">Ph: {customerPhone}</div>
          )}
          {displayBillingAddress && displayBillingAddress !== '—' && (
            <div className="text-slate-600 break-words">
              {displayBillingAddress}
            </div>
          )}
          {customerGstin && (
            <div className="font-mono text-[9.5px] text-slate-700">
              GSTIN: {customerGstin}
            </div>
          )}
        </div>

        {/* Items Table: # Item | Qty | Rate | Amount */}
        <div className="border-b border-dashed border-slate-300 py-2">
          <div
            className="grid items-center border-b border-slate-300 pb-1 text-[9px] font-bold uppercase tracking-wide text-slate-600"
            style={{
              gridTemplateColumns: 'minmax(0, 1fr) 46px 54px 60px',
              columnGap: '4px',
            }}
          >
            <div className="text-left"># Item</div>
            <div className="text-right">Qty</div>
            <div className="text-right">Rate</div>
            <div className="text-right">Amount</div>
          </div>

          <div className="divide-y divide-dotted divide-slate-200">
            {itemRows.map((row, idx) => {
              const effectiveRate = row.baseRate > 0 ? row.baseRate : row.unitPrice;
              const gstLabel =
                config.showTaxColumns && Number.isFinite(row.gstRate)
                  ? `GST ${row.gstRate}%`
                  : '';
              const metaParts = [
                row.sku && `SKU: ${row.sku}`,
                row.hsn && row.hsn !== '—' && `HSN: ${row.hsn}`,
                gstLabel,
              ].filter(Boolean);

              return (
                <div
                  key={`${row.key}-${idx}`}
                  className="pos-receipt-row py-1.5"
                >
                  <div
                    className="grid items-start"
                    style={{
                      gridTemplateColumns: 'minmax(0, 1fr) 46px 54px 60px',
                      columnGap: '4px',
                    }}
                  >
                    <div className="min-w-0 pr-0.5">
                      <div className="text-[10px] font-semibold text-slate-900 break-words leading-tight">
                        {idx + 1}. {row.name}
                      </div>
                      {metaParts.length > 0 && (
                        <div className="mt-0.5 text-[8.5px] text-slate-500 break-words">
                          {metaParts.join(' · ')}
                        </div>
                      )}
                      {row.disc > 0 && (
                        <div className="mt-0.5 text-[8.5px] text-emerald-700 tabular-nums">
                          Disc: −{fmtINR(row.disc)}
                          {row.discPct > 0 ? ` (${row.discPct}%)` : ''}
                        </div>
                      )}
                    </div>
                    <div className="text-right text-[9.5px] font-medium tabular-nums whitespace-nowrap text-slate-800">
                      {row.qty} {row.unit}
                    </div>
                    <div className="text-right text-[9.5px] tabular-nums whitespace-nowrap text-slate-800">
                      {fmtINR(effectiveRate)}
                    </div>
                    <div className="text-right text-[10px] font-semibold tabular-nums whitespace-nowrap text-slate-900">
                      {fmtINR(row.lineTotal)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {freightCharges.length > 0 && (
            <div className="mt-1.5 border-t border-dotted border-slate-300 pt-1.5 space-y-0.5">
              {freightCharges.map((ch, idx) => (
                <div
                  key={`${ch.label}-${idx}`}
                  className="pos-receipt-row flex items-baseline justify-between gap-2 text-[9.5px] tabular-nums"
                >
                  <span className="text-slate-700 break-words">
                    {ch.label}
                    {config.showTaxColumns ? ` (${ch.gstRate}% GST)` : ''}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-medium text-slate-900">
                    {fmtINR(ch.totalAmount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Basket Check Block (for quick exit/gate verification) */}
        <div className="pos-receipt-totals border-b border-dashed border-slate-300 py-2">
          <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-900 tabular-nums">
              <span>Total Items: {itemRows.length}</span>
              <span>
                Total Qty: {groupedUnitQtySummary || totalQtyFallback}
              </span>
            </div>
          </div>
        </div>

        {/* Totals Block */}
        <div className="pos-receipt-totals border-b border-dashed border-slate-300 py-2 space-y-1 text-[10px] tabular-nums">
          <div className="flex justify-between gap-2 text-slate-600">
            <span>Items Subtotal (Taxable)</span>
            <span>{fmtINR(itemsSubtotalBeforeDiscount)}</span>
          </div>
          {chargesTaxableSum > 0 && (
            <div className="flex justify-between gap-2 text-slate-600">
              <span>Extra Charges (Taxable)</span>
              <span>{fmtINR(chargesTaxableSum)}</span>
            </div>
          )}
          {effectiveDiscount > 0 && (
            <div className="flex justify-between gap-2 text-emerald-700">
              <span>Discount</span>
              <span>−{fmtINR(effectiveDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between gap-2 font-medium text-slate-800">
            <span>Taxable Value</span>
            <span>{fmtINR(totalTaxableValue)}</span>
          </div>
          {config.showTaxColumns && (
            <>
              {isInterState ? (
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>IGST Total</span>
                  <span>{fmtINR(totalIgst)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between gap-2 text-slate-600">
                    <span>CGST Total</span>
                    <span>{fmtINR(totalCgst)}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-600">
                    <span>SGST Total</span>
                    <span>{fmtINR(totalSgst)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between gap-2 font-medium text-slate-800">
                <span>Total Tax</span>
                <span>{fmtINR(totalTax)}</span>
              </div>
            </>
          )}
          {Math.abs(roundOff) >= 0.005 && (
            <div className="flex justify-between gap-2 text-slate-600">
              <span>Round off</span>
              <span>
                {roundOff < 0
                  ? `−${fmtINR(Math.abs(roundOff))}`
                  : fmtINR(roundOff)}
              </span>
            </div>
          )}
          <div className="mt-1 flex justify-between gap-2 border-t border-slate-300 pt-1.5 text-[13px] font-bold text-slate-900">
            <span>GRAND TOTAL</span>
            <span>{fmtINR(grandTotal)}</span>
          </div>
          <div className="text-[9px] leading-snug text-slate-600">
            {amountInWordsINR(grandTotal)}
          </div>
        </div>

        {/* Payment Details */}
        <div className="pos-receipt-totals border-b border-dashed border-slate-300 py-2 space-y-0.5 text-[9.5px] tabular-nums">
          <div className="flex justify-between gap-2 text-slate-600">
            <span>Payment Mode</span>
            <span className="font-medium text-slate-900">
              {String(paymentModeLabel).replace(/_/g, ' ')}
            </span>
          </div>
          <div className="flex justify-between gap-2 text-slate-600">
            <span>Paid Amount</span>
            <span className="font-medium text-slate-900">
              {fmtINR(paidAmount)}
            </span>
          </div>
          <div className="flex justify-between gap-2 font-semibold text-slate-900">
            <span>Balance Due</span>
            <span>{fmtINR(balanceDue)}</span>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-2 text-center text-[9px] text-slate-500 space-y-1">
          {seller?.declaration && <p>{seller.declaration}</p>}
          <p className="font-medium text-slate-700">
            Thank you for your business!
          </p>
        </div>
      </div>
    </div>
  );
}
