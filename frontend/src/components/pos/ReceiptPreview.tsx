'use client';

import React from 'react';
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

export function ReceiptPreview({ isOpen, onClose, bill, settings }: ReceiptPreviewProps) {
  if (!bill) return null;

  const widthClass =
    settings.paperSize === '58mm'
      ? 'max-w-[240px]'
      : settings.paperSize === 'A4'
      ? 'max-w-[680px]'
      : 'max-w-[320px]';

  const handlePrint = async () => {
    await sendToThermalPrinter(bill, settings);
    window.print();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Receipt Preview (${settings.paperSize})`} maxWidth="lg">
      <div className="space-y-4">
        <div className="max-h-[65vh] overflow-y-auto flex justify-center bg-surface-secondary/50 p-4 rounded-xl border border-border">
          <div
            className={`pos-receipt-printable w-full ${widthClass} bg-white text-black p-4 rounded shadow-sm font-mono text-[11px] leading-relaxed`}
          >
            <div className="text-center border-b border-dashed border-gray-400 pb-2 mb-2">
              <div className="text-sm font-bold uppercase">{settings.storeName}</div>
              {settings.receiptHeader && <div className="text-[10px]">{settings.receiptHeader}</div>}
              <div className="text-[10px]">{settings.storeAddress}</div>
              <div className="text-[10px]">Ph: {settings.storePhone} • GSTIN: {settings.gstin}</div>
              {bill.isRefund && (
                <div className="mt-1 font-bold uppercase text-xs border border-black inline-block px-2 py-0.5">
                  CREDIT NOTE / REFUND
                </div>
              )}
            </div>

            <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Bill #: {bill.billNumber}</span>
                <span>{new Date(bill.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier: {bill.cashierName}</span>
                <span>{new Date(bill.createdAt).toLocaleTimeString()}</span>
              </div>
              <div>
                Customer: {bill.customerName}
                {bill.customerPhone ? ` (${bill.customerPhone})` : ''}
              </div>
              {bill.originalBillNumber && (
                <div>Original Bill: {bill.originalBillNumber}</div>
              )}
              {bill.refundReason && <div>Reason: {bill.refundReason}</div>}
            </div>

            <table className="w-full text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
              <thead>
                <tr className="border-b border-gray-300">
                  <th className="text-left py-1">Item</th>
                  <th className="text-right py-1">Qty</th>
                  <th className="text-right py-1">Rate</th>
                  <th className="text-right py-1">Amt</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`}>
                    <td className="py-1 pr-1">{item.name}</td>
                    <td className="text-right py-1">{item.qty}</td>
                    <td className="text-right py-1">{item.rate.toFixed(2)}</td>
                    <td className="text-right py-1">{item.lineTotal.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{bill.subtotal.toFixed(2)}</span>
              </div>
              {bill.discountTotal > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span>-₹{bill.discountTotal.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Tax (GST)</span>
                <span>₹{bill.taxTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Round Off</span>
                <span>{bill.roundOff >= 0 ? `+₹${bill.roundOff.toFixed(2)}` : `-₹${Math.abs(bill.roundOff).toFixed(2)}`}</span>
              </div>
              <div className="flex justify-between text-xs font-bold border-t border-gray-400 pt-1 mt-1">
                <span>{bill.isRefund ? 'REFUND TOTAL' : 'GRAND TOTAL'}</span>
                <span>₹{bill.grandTotal.toFixed(2)}</span>
              </div>
            </div>

            <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
              {bill.payments.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span>
                    {p.mode}
                    {p.referenceId ? ` (${p.referenceId})` : ''}
                  </span>
                  <span>₹{p.amount.toFixed(2)}</span>
                </div>
              ))}
              {bill.changeReturned > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Change Returned</span>
                  <span>₹{bill.changeReturned.toFixed(2)}</span>
                </div>
              )}
              {bill.balanceDue > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Balance Due</span>
                  <span>₹{bill.balanceDue.toFixed(2)}</span>
                </div>
              )}
            </div>

            <div className="text-center text-[10px] pt-1">
              {settings.receiptFooter}
            </div>
          </div>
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
  );
}
