'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { sendToThermalPrinter } from '@/services/pos/hardware';
import { PosBill, PosSettings } from '@/services/pos/types';

interface ReceiptPreviewProps {
  isOpen: boolean;
  onClose: () => void;
  bill: PosBill | null;
  settings: PosSettings;
}

function ReceiptSheet({
  bill,
  settings,
  widthClass,
  forPrint = false,
}: {
  bill: PosBill;
  settings: PosSettings;
  widthClass: string;
  forPrint?: boolean;
}) {
  const storeName = (bill.storeName || settings.storeName || '').trim();
  const storeAddress = (bill.storeAddress || settings.storeAddress || '').trim();
  const storePhone = (bill.storePhone ?? settings.storePhone ?? '').trim();
  const gstin = (bill.gstin ?? settings.gstin ?? '').trim();
  const receiptDate = new Date(bill.createdAt);
  const dateStr = receiptDate.toLocaleDateString('en-GB');
  const timeStr = receiptDate.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return (
    <div
      className={`pos-receipt-printable w-full ${forPrint ? '' : `${widthClass} rounded shadow-sm p-4`} bg-white text-black font-mono text-[11px] leading-relaxed`}
    >
      <div className="text-center border-b border-dashed border-gray-400 pb-2 mb-2">
        {storeName && (
          <div className="text-base font-extrabold uppercase tracking-wide break-words">
            {storeName}
          </div>
        )}
        {storeAddress && <div className="text-[10px] break-words">{storeAddress}</div>}
        {storePhone && <div className="text-[10px]">Phone: {storePhone}</div>}
        {gstin && <div className="text-[10px]">GSTIN: {gstin}</div>}
        {bill.isRefund && (
          <div className="mt-1 font-bold uppercase text-xs border border-black inline-block px-2 py-0.5">
            CREDIT NOTE / REFUND
          </div>
        )}
      </div>

      <div className="text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
        <div className="text-center font-bold uppercase tracking-wide mb-1.5">
          {settings.receiptHeader || 'Tax Invoice'}
        </div>
        <div className="grid grid-cols-2 gap-2 items-start">
          <div className="space-y-0.5 text-left min-w-0 break-words">
            <div>Bill #: {bill.billNumber}</div>
            {bill.cashierName && <div>Cashier: {bill.cashierName}</div>}
            <div>
              Customer: {bill.customerName}
              {bill.customerPhone ? ` (${bill.customerPhone})` : ''}
            </div>
          </div>
          <div className="space-y-0.5 text-right">
            <div>Date: {dateStr}</div>
            <div>Time: {timeStr}</div>
          </div>
        </div>
        {bill.originalBillNumber && (
          <div className="mt-1">Original Bill: {bill.originalBillNumber}</div>
        )}
        {bill.refundReason && <div>Reason: {bill.refundReason}</div>}
      </div>

      <table className="w-full table-fixed text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
        <thead>
          <tr className="border-b border-gray-300">
            <th className="text-left py-1 w-[42%]">Item</th>
            <th className="text-right py-1 w-[12%]">Qty</th>
            <th className="text-right py-1 w-[22%]">Rate</th>
            <th className="text-right py-1 w-[24%]">Amt</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, idx) => {
            const lineAmt = item.qty * item.rate;
            return (
              <tr key={`${item.productId}-${idx}`} className="align-top">
                <td className="py-1 pr-1 break-words">{item.name}</td>
                <td className="text-right py-1 whitespace-nowrap tabular-nums">{item.qty}</td>
                <td className="text-right py-1 whitespace-nowrap tabular-nums">
                  ₹{item.rate.toFixed(2)}
                </td>
                <td className="text-right py-1 whitespace-nowrap tabular-nums">
                  ₹{lineAmt.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">₹{bill.subtotal.toFixed(2)}</span>
        </div>
        {bill.discountTotal > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span className="tabular-nums">-₹{bill.discountTotal.toFixed(2)}</span>
          </div>
        )}
        {(() => {
          const activeSlabs = (bill.gstSlabs || []).filter(
            (s) => s.rate > 0 && s.taxAmount > 0,
          );
          const fmtRate = (r: number) => Number(r.toFixed(2));

          if (bill.isInterState) {
            return (
              <>
                {activeSlabs.length > 0 && (
                  <div className="pt-0.5 space-y-0.5">
                    {activeSlabs.map((slab) => (
                      <div key={slab.rate} className="flex justify-between">
                        <span>GST {fmtRate(slab.rate)}% (IGST)</span>
                        <span className="tabular-nums">₹{slab.igstAmount.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex justify-between pt-0.5">
                  <span>Total IGST</span>
                  <span className="tabular-nums">
                    ₹{(bill.igstTotal ?? bill.taxTotal).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Total GST</span>
                  <span className="tabular-nums">₹{bill.taxTotal.toFixed(2)}</span>
                </div>
              </>
            );
          }

          return (
            <>
              {activeSlabs.length > 0 && (
                <div className="pt-0.5 space-y-0.5">
                  {activeSlabs.map((slab) => {
                    const half = fmtRate(slab.rate / 2);
                    return (
                      <div key={slab.rate} className="flex justify-between">
                        <span>
                          GST {fmtRate(slab.rate)}% ({half}% + {half}%)
                        </span>
                        <span className="tabular-nums">₹{slab.taxAmount.toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="flex justify-between pt-0.5">
                <span>Total CGST</span>
                <span className="tabular-nums">₹{(bill.cgstTotal ?? 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Total SGST</span>
                <span className="tabular-nums">₹{(bill.sgstTotal ?? 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Total GST</span>
                <span className="tabular-nums">₹{bill.taxTotal.toFixed(2)}</span>
              </div>
            </>
          );
        })()}
        <div className="flex justify-between">
          <span>Round Off</span>
          <span className="tabular-nums">
            {bill.roundOff >= 0
              ? `+₹${bill.roundOff.toFixed(2)}`
              : `-₹${Math.abs(bill.roundOff).toFixed(2)}`}
          </span>
        </div>
        <div className="flex justify-between text-xs font-bold border-t border-gray-400 pt-1 mt-1">
          <span>{bill.isRefund ? 'REFUND TOTAL' : 'GRAND TOTAL'}</span>
          <span className="tabular-nums">₹{bill.grandTotal.toFixed(2)}</span>
        </div>
      </div>

      <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
        {bill.payments.length > 0 && (
          <div className="font-semibold">Payment Breakdown:</div>
        )}
        {bill.payments.map((p) => (
          <div key={p.id} className="flex justify-between">
            <span>
              {p.mode}
              {p.referenceId ? ` (${p.referenceId})` : ''}
            </span>
            <span className="tabular-nums">₹{p.amount.toFixed(2)}</span>
          </div>
        ))}
        {bill.totalPaid > 0 && (
          <div className="flex justify-between font-semibold border-t border-gray-300 pt-0.5 mt-0.5">
            <span>Total Paid</span>
            <span className="tabular-nums">₹{bill.totalPaid.toFixed(2)}</span>
          </div>
        )}
        {bill.changeReturned > 0 && (
          <div className="flex justify-between font-bold">
            <span>Change Returned</span>
            <span className="tabular-nums">₹{bill.changeReturned.toFixed(2)}</span>
          </div>
        )}
        {bill.balanceDue > 0 && (
          <div className="flex justify-between font-bold">
            <span>Balance Due</span>
            <span className="tabular-nums">₹{bill.balanceDue.toFixed(2)}</span>
          </div>
        )}
      </div>

      {settings.receiptFooter?.trim() && (
        <div className="text-center text-[10px] pt-1 whitespace-pre-line break-words">
          {settings.receiptFooter.trim()}
        </div>
      )}
    </div>
  );
}

export function ReceiptPreview({ isOpen, onClose, bill, settings }: ReceiptPreviewProps) {
  useEffect(() => {
    if (!isOpen || !bill) return;
    const styleEl = document.createElement('style');
    styleEl.id = 'pos-receipt-page-style';
    if (settings.paperSize === '58mm') {
      styleEl.textContent = '@media print { @page { size: 58mm auto; margin: 2mm; } }';
    } else if (settings.paperSize === 'A4') {
      styleEl.textContent = '@media print { @page { size: A4; margin: 10mm; } }';
    } else {
      styleEl.textContent = '@media print { @page { size: 80mm auto; margin: 2mm; } }';
    }
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  }, [isOpen, bill, settings.paperSize]);

  if (!isOpen || !bill) return null;

  const widthClass =
    settings.paperSize === '58mm'
      ? 'max-w-[240px]'
      : settings.paperSize === 'A4'
      ? 'max-w-[680px]'
      : 'max-w-[320px]';

  const handlePrint = async () => {
    await sendToThermalPrinter(bill, settings);
    window.requestAnimationFrame(() => {
      window.print();
    });
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Receipt Preview (${settings.paperSize})`}
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="max-h-[65vh] overflow-y-auto flex justify-center bg-surface-secondary/50 p-4 rounded-xl border border-border">
            <ReceiptSheet bill={bill} settings={settings} widthClass={widthClass} />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-[44px]">
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handlePrint}
              icon={<Printer className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Print Receipt
            </Button>
          </div>
        </div>
      </Modal>

      {typeof document !== 'undefined' &&
        createPortal(
          <div id="pos-receipt-print-root" className="hidden print:block">
            <ReceiptSheet bill={bill} settings={settings} widthClass={widthClass} forPrint />
          </div>,
          document.body,
        )}
    </>
  );
}
