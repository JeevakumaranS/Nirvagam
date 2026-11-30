'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { round2 } from '@/services/pos/calculations';
import { PosBill, PosPaymentMode } from '@/services/pos/types';

interface ReturnScreenProps {
  isOpen: boolean;
  onClose: () => void;
  bills: PosBill[];
  onProcessReturn: (payload: {
    originalBill: PosBill;
    returnItems: Array<{ productId: string; qty: number }>;
    refundMode: PosPaymentMode;
    reason?: string;
  }) => Promise<PosBill>;
  onPrintRefundReceipt: (refundBill: PosBill) => void;
}

export function ReturnScreen({
  isOpen,
  onClose,
  bills,
  onProcessReturn,
  onPrintRefundReceipt,
}: ReturnScreenProps) {
  const [query, setQuery] = useState('');
  const [selectedBillId, setSelectedBillId] = useState<string>('');
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({});
  const [refundMode, setRefundMode] = useState<PosPaymentMode>('CASH');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedBillId('');
      setReturnQtys({});
      setRefundMode('CASH');
      setReason('');
      setError('');
    }
  }, [isOpen]);

  const matchingBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    const saleBills = bills.filter((b) => !b.isRefund);
    if (!q) return saleBills.slice(0, 8);
    return saleBills.filter(
      (b) =>
        b.billNumber.toLowerCase().includes(q) ||
        (b.customerPhone || '').toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q),
    );
  }, [bills, query]);

  const selectedBill = useMemo(
    () => matchingBills.find((b) => b.id === selectedBillId) || bills.find((b) => b.id === selectedBillId) || null,
    [matchingBills, bills, selectedBillId],
  );

  const refundTotal = useMemo(() => {
    if (!selectedBill) return 0;
    let total = 0;
    for (const item of selectedBill.items) {
      const qty = Number(returnQtys[item.productId] || 0);
      if (qty > 0) {
        const unitNet = item.qty > 0 ? item.lineTotal / item.qty : item.rate;
        const lineSub = unitNet * qty;
        total += lineSub + (lineSub * item.taxRate) / 100;
      }
    }
    return Math.round(round2(total));
  }, [selectedBill, returnQtys]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBill) return;
    const returnItems: Array<{ productId: string; qty: number }> = [];

    for (const item of selectedBill.items) {
      const raw = returnQtys[item.productId];
      if (!raw || raw.trim() === '') continue;
      const qty = Number(raw);
      const maxReturnable = round2(item.qty - (item.returnedQty || 0));
      if (Number.isNaN(qty) || qty < 0) {
        setError(`Enter a valid return quantity for ${item.name}.`);
        return;
      }
      if (qty > maxReturnable) {
        setError(`Return quantity for ${item.name} cannot exceed ${maxReturnable}.`);
        return;
      }
      if (qty > 0) {
        returnItems.push({ productId: item.productId, qty });
      }
    }

    if (!returnItems.length) {
      setError('Enter a return quantity for at least one item.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const refundBill = await onProcessReturn({
        originalBill: selectedBill,
        returnItems,
        refundMode,
        reason,
      });
      onClose();
      onPrintRefundReceipt(refundBill);
    } catch (err: any) {
      setError(err.message || 'Could not process return');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Sales Return / Refund" maxWidth="2xl">
      <div className="space-y-4">
        <div className="relative">
          <Input
            label="Search Past Bill"
            placeholder="Enter bill number (e.g. INV-1001) or customer phone..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            prefixIcon={<Search className="w-4 h-4" />}
            autoFocus
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
          {matchingBills.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setSelectedBillId(b.id);
                setReturnQtys({});
                setError('');
              }}
              className={`min-h-[56px] p-2.5 rounded-xl border text-left text-xs transition-colors ${
                b.id === selectedBillId
                  ? 'border-accent bg-accent/10'
                  : 'border-border bg-surface-secondary/40 hover:bg-surface-secondary'
              }`}
            >
              <div className="flex justify-between font-bold">
                <span className="font-mono text-text-primary">{b.billNumber}</span>
                <span className="font-mono text-accent">₹{b.grandTotal.toFixed(2)}</span>
              </div>
              <div className="text-[11px] text-text-secondary mt-0.5">
                {b.customerName} {b.customerPhone ? `• ${b.customerPhone}` : ''}
              </div>
            </button>
          ))}
        </div>

        {selectedBill && (
          <form onSubmit={handleSubmit} className="space-y-4 border-t border-border pt-3">
            <div className="text-xs font-semibold text-text-primary">
              Items in {selectedBill.billNumber}
            </div>
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-surface-secondary text-text-tertiary uppercase text-[10px]">
                  <tr>
                    <th className="text-left px-3 py-2">Product</th>
                    <th className="text-right px-3 py-2">Sold</th>
                    <th className="text-right px-3 py-2">Returnable</th>
                    <th className="text-right px-3 py-2">Return Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {selectedBill.items.map((item) => {
                    const returnable = round2(item.qty - (item.returnedQty || 0));
                    return (
                      <tr key={item.productId}>
                        <td className="px-3 py-2 font-medium text-text-primary">{item.name}</td>
                        <td className="px-3 py-2 text-right font-mono">{item.qty}</td>
                        <td className="px-3 py-2 text-right font-mono text-text-secondary">{returnable}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max={returnable}
                            step="1"
                            disabled={returnable <= 0}
                            value={returnQtys[item.productId] ?? ''}
                            placeholder="0"
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw !== '') {
                                const n = Number(raw);
                                if (Number.isNaN(n) || n < 0 || n > returnable) return;
                              }
                              setReturnQtys((prev) => ({ ...prev, [item.productId]: raw }));
                              if (error) setError('');
                            }}
                            className="w-20 h-9 px-2 rounded-lg border border-border bg-surface text-right font-mono text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Refund Mode"
                value={refundMode}
                onChange={(e) => setRefundMode(e.target.value as PosPaymentMode)}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
              </Select>
              <Input
                label="Reason (Optional)"
                maxLength={120}
                placeholder="e.g. Damaged pack, wrong item"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <div>
                <div className="text-[11px] text-text-secondary">Refund Total</div>
                <div className="text-2xl font-extrabold font-mono text-danger">₹{refundTotal.toFixed(2)}</div>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={onClose} className="min-h-[44px]">
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  loading={submitting}
                  icon={<RotateCcw className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  Process Refund & Print
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
