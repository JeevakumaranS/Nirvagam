'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RotateCcw, Search } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { round2 } from '@/services/pos/calculations';
import { PosService } from '@/services/pos/pos.service';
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
  const [remoteBills, setRemoteBills] = useState<PosBill[]>([]);
  const [selectedBillId, setSelectedBillId] = useState<string>('');
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({});
  const [refundMode, setRefundMode] = useState<PosPaymentMode>('CASH');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setRemoteBills([]);
      setSelectedBillId('');
      setReturnQtys({});
      setRefundMode('CASH');
      setReason('');
      setError('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const q = query.trim();
    if (q.length < 2) {
      setRemoteBills([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const found = await PosService.searchSaleBills(q);
        if (active) setRemoteBills(found);
      } catch {
        if (active) setRemoteBills([]);
      }
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, query]);

  const matchingBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    const saleBills = bills.filter((b) => !b.isRefund);
    if (!q) return saleBills.slice(0, 12);
    const localMatches = saleBills.filter(
      (b) =>
        b.billNumber.toLowerCase().includes(q) ||
        (b.customerPhone || '').toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q),
    );
    const seen = new Set(localMatches.map((b) => b.id));
    const merged = [...localMatches];
    for (const rb of remoteBills) {
      if (!seen.has(rb.id)) {
        seen.add(rb.id);
        merged.push(rb);
      }
    }
    return merged;
  }, [bills, remoteBills, query]);

  const selectedBill = useMemo(
    () =>
      matchingBills.find((b) => b.id === selectedBillId) ||
      bills.find((b) => b.id === selectedBillId) ||
      remoteBills.find((b) => b.id === selectedBillId) ||
      null,
    [matchingBills, bills, remoteBills, selectedBillId],
  );

  const refundSummary = useMemo(() => {
    if (!selectedBill) return { taxable: 0, tax: 0, total: 0 };
    let taxable = 0;
    let tax = 0;
    let total = 0;
    for (const item of selectedBill.items) {
      const qty = Number(returnQtys[item.productId] || 0);
      if (qty > 0) {
        const unitInclusive =
          item.qty > 0
            ? item.lineTotal / item.qty
            : item.rate * (1 + (item.taxRate || 0) / 100);
        const lineInclusive = round2(unitInclusive * qty);
        const lineTaxable =
          item.taxRate > 0
            ? round2(lineInclusive / (1 + item.taxRate / 100))
            : lineInclusive;
        const lineTax = round2(lineInclusive - lineTaxable);
        taxable = round2(taxable + lineTaxable);
        tax = round2(tax + lineTax);
        total = round2(total + lineInclusive);
      }
    }
    return {
      taxable,
      tax,
      total: Math.round(total),
    };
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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={selectedBill ? `Sales Return — ${selectedBill.billNumber}` : 'Sales Return / Refund'}
      headerLeft={
        selectedBill ? (
          <button
            type="button"
            onClick={() => {
              setSelectedBillId('');
              setReturnQtys({});
              setError('');
            }}
            aria-label="Back to bills"
            className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        ) : undefined
      }
      maxWidth={selectedBill ? '3xl' : '2xl'}
      panelClassName={
        selectedBill
          ? 'h-auto max-h-[88vh]'
          : 'h-auto max-h-[85vh] max-w-[720px]'
      }
    >
      {!selectedBill ? (
        <div className="space-y-3.5">
          <div className="relative w-full">
            <Input
              label="Search Past Bill"
              placeholder="Enter bill number (e.g. INV-1001) or customer phone..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              prefixIcon={<Search className="w-4 h-4" />}
              autoFocus
            />
          </div>

          {matchingBills.length === 0 ? (
            <div className="py-8 text-center text-xs text-text-tertiary">
              No matching sales bills found.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {matchingBills.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setSelectedBillId(b.id);
                    setReturnQtys({});
                    setError('');
                  }}
                  className="h-full min-h-[60px] p-2.5 rounded-xl border border-border bg-surface-secondary/40 hover:bg-surface-secondary hover:border-accent/60 text-left text-xs flex flex-col justify-between transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className="font-mono text-text-primary truncate">{b.billNumber}</span>
                    <span className="font-mono text-accent shrink-0">₹{b.grandTotal.toFixed(2)}</span>
                  </div>
                  <div className="text-[11px] text-text-secondary mt-1 truncate">
                    {b.customerName} {b.customerPhone ? `• ${b.customerPhone}` : ''}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Bill Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border text-xs">
            <div>
              <div className="font-bold text-text-primary">
                {selectedBill.customerName}
                {selectedBill.customerPhone ? ` (${selectedBill.customerPhone})` : ''}
              </div>
              <div className="text-[11px] text-text-tertiary font-mono">
                {new Date(selectedBill.createdAt).toLocaleDateString('en-GB')} • Bill Total: ₹
                {selectedBill.grandTotal.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Item List Table */}
          <div className="rounded-xl border border-border overflow-x-auto max-h-[38vh] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-secondary text-text-tertiary uppercase text-[10px] sticky top-0">
                <tr>
                  <th className="text-left px-3 py-2">Product</th>
                  <th className="text-right px-3 py-2">Sold</th>
                  <th className="text-right px-3 py-2">Returnable</th>
                  <th className="text-right px-3 py-2">Unit Price</th>
                  <th className="text-right px-3 py-2">Return Qty</th>
                  <th className="text-right px-3 py-2">Return Amt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {selectedBill.items.map((item) => {
                  const returnable = round2(item.qty - (item.returnedQty || 0));
                  const unitInclusive =
                    item.qty > 0
                      ? item.lineTotal / item.qty
                      : item.rate * (1 + (item.taxRate || 0) / 100);
                  const qtyNum = Number(returnQtys[item.productId] || 0);
                  const lineAmt =
                    !Number.isNaN(qtyNum) && qtyNum > 0
                      ? round2(unitInclusive * qtyNum)
                      : 0;
                  return (
                    <tr key={item.productId}>
                      <td className="px-3 py-2 font-medium text-text-primary">
                        <div>{item.name}</div>
                        <div className="text-[10px] font-mono text-text-tertiary">
                          GST {item.taxRate}%
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{item.qty}</td>
                      <td className="px-3 py-2 text-right font-mono text-text-secondary">
                        {returnable}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        ₹{unitInclusive.toFixed(2)}
                      </td>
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
                      <td className="px-3 py-2 text-right font-mono font-semibold text-text-primary">
                        ₹{lineAmt.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <Select
              label="Refund Mode"
              value={refundMode}
              onChange={(e) => setRefundMode(e.target.value as PosPaymentMode)}
              className="h-11 rounded-lg text-sm px-3"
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
              className="h-9 text-sm placeholder:text-xs"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <div>
              <div className="text-[11px] text-text-secondary">
                Refund Total (Taxable ₹{refundSummary.taxable.toFixed(2)} + GST ₹
                {refundSummary.tax.toFixed(2)})
              </div>
              <div className="text-2xl font-extrabold font-mono text-danger">
                ₹{refundSummary.total.toFixed(2)}
              </div>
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
    </Modal>
  );
}
