'use client';

import React, { useMemo, useState } from 'react';
import { Lock, Printer } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { round2 } from '@/services/pos/calculations';
import { PosBill, PosSettings, PosShift } from '@/services/pos/types';

interface ShiftCloseScreenProps {
  isOpen: boolean;
  onClose: () => void;
  shift: PosShift | null;
  bills: PosBill[];
  settings: PosSettings;
  onConfirmCloseShift: (countedCash: number) => void;
}

export function ShiftCloseScreen({
  isOpen,
  onClose,
  shift,
  bills,
  settings,
  onConfirmCloseShift,
}: ShiftCloseScreenProps) {
  const [countedCashInput, setCountedCashInput] = useState('');
  const [error, setError] = useState('');
  const [printingSummary, setPrintingSummary] = useState(false);

  const summary = useMemo(() => {
    const openedMs = shift ? new Date(shift.openedAt).getTime() : 0;
    const shiftBills = bills.filter((b) => new Date(b.createdAt).getTime() >= openedMs);

    let totalSales = 0;
    let totalRefunds = 0;
    let cashSales = 0;
    let cashRefunds = 0;
    let upiSales = 0;
    let cardSales = 0;
    let partialBalanceDue = 0;

    for (const b of shiftBills) {
      if (b.isRefund) {
        totalRefunds += b.grandTotal;
        for (const p of b.payments) {
          if (p.mode === 'CASH') cashRefunds += p.amount;
        }
      } else {
        totalSales += b.grandTotal;
        partialBalanceDue += b.balanceDue || 0;
        for (const p of b.payments) {
          const effective = p.mode === 'CASH' ? Math.max(0, p.amount - b.changeReturned) : p.amount;
          if (p.mode === 'CASH') cashSales += effective;
          if (p.mode === 'UPI') upiSales += effective;
          if (p.mode === 'CARD') cardSales += effective;
        }
      }
    }

    const openingCash = shift?.openingCash || 0;
    const expectedCash = round2(openingCash + cashSales - cashRefunds);

    return {
      openingCash: round2(openingCash),
      totalSales: round2(totalSales),
      totalRefunds: round2(totalRefunds),
      cashSales: round2(cashSales),
      cashRefunds: round2(cashRefunds),
      upiSales: round2(upiSales),
      cardSales: round2(cardSales),
      partialBalanceDue: round2(partialBalanceDue),
      expectedCash,
      billCount: shiftBills.filter((b) => !b.isRefund).length,
      refundCount: shiftBills.filter((b) => b.isRefund).length,
    };
  }, [bills, shift]);

  const countedCash = Number(countedCashInput);
  const hasCounted =
    countedCashInput.trim() !== '' &&
    !Number.isNaN(countedCash) &&
    countedCash >= 0 &&
    countedCash <= 10000000;
  const difference = hasCounted ? round2(countedCash - summary.expectedCash) : 0;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasCounted) {
      setError('Enter a valid counted cash amount between ₹0 and ₹1,00,00,000.');
      return;
    }
    onConfirmCloseShift(countedCash);
  };

  const handlePrint = () => {
    setPrintingSummary(true);
    setTimeout(() => {
      window.print();
      setPrintingSummary(false);
    }, 60);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Close Shift — End of Day" maxWidth="lg">
      <form onSubmit={handleConfirm} className="space-y-4">
        <div className={printingSummary ? 'pos-receipt-printable space-y-3' : 'space-y-3'}>
          <div className="flex items-center justify-between text-xs text-text-secondary border-b border-border pb-2">
            <div>
              <div className="font-bold text-sm text-text-primary">{settings.storeName}</div>
              <div>Cashier: {shift?.cashierName}</div>
            </div>
            <div className="text-right font-mono">
              <div>Opened: {shift ? new Date(shift.openedAt).toLocaleTimeString() : '—'}</div>
              <div>Bills: {summary.billCount} • Refunds: {summary.refundCount}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/50">
              <div className="text-text-tertiary">Opening Cash</div>
              <div className="text-base font-bold font-mono mt-0.5">₹{summary.openingCash.toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/50">
              <div className="text-text-tertiary">Total Sales</div>
              <div className="text-base font-bold font-mono text-success mt-0.5">₹{summary.totalSales.toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/50">
              <div className="text-text-tertiary">Total Refunds</div>
              <div className="text-base font-bold font-mono text-danger mt-0.5">₹{summary.totalRefunds.toFixed(2)}</div>
            </div>
          </div>

          <div className="p-3 rounded-xl border border-border bg-surface space-y-1.5 text-xs">
            <div className="font-semibold text-text-primary mb-1">Payment Mode Breakdown</div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Cash Sales (net)</span>
              <span className="font-mono font-medium">₹{summary.cashSales.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">UPI Sales</span>
              <span className="font-mono font-medium">₹{summary.upiSales.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Card Sales</span>
              <span className="font-mono font-medium">₹{summary.cardSales.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Customer Credit / Balance Due</span>
              <span className="font-mono font-medium text-warning">₹{summary.partialBalanceDue.toFixed(2)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="p-3.5 rounded-xl border border-border bg-surface-secondary/60">
              <div className="text-xs text-text-secondary">Expected Cash in Drawer</div>
              <div className="text-2xl font-extrabold font-mono text-text-primary mt-1">
                ₹{summary.expectedCash.toFixed(2)}
              </div>
              <div className="text-[11px] text-text-tertiary mt-0.5">
                Opening + Cash Sales − Cash Refunds
              </div>
            </div>

            <div className="space-y-2">
              <Input
                label="Counted Cash (₹) *"
                type="number"
                min="0"
                max="10000000"
                step="0.01"
                placeholder="Enter physical drawer cash"
                value={countedCashInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw !== '') {
                    const n = Number(raw);
                    if (Number.isNaN(n) || n < 0 || n > 10000000) return;
                  }
                  setCountedCashInput(raw);
                  if (error) setError('');
                }}
                error={error}
              />
              {hasCounted && (
                <div
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex justify-between items-center ${
                    difference < 0
                      ? 'bg-danger/10 border-danger/40 text-danger'
                      : difference === 0
                      ? 'bg-success/10 border-success/40 text-success'
                      : 'bg-warning/10 border-warning/40 text-warning'
                  }`}
                >
                  <span>
                    {difference < 0 ? 'Cash Short' : difference === 0 ? 'Exact Match' : 'Cash Excess'}
                  </span>
                  <span className="font-mono text-sm">
                    {difference >= 0 ? `+₹${difference.toFixed(2)}` : `-₹${Math.abs(difference).toFixed(2)}`}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2 pt-3 border-t border-border">
          <Button
            type="button"
            variant="secondary"
            onClick={handlePrint}
            icon={<Printer className="w-4 h-4" />}
            className="min-h-[44px]"
          >
            Print Shift Summary
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-[44px]">
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              icon={<Lock className="w-4 h-4" />}
              className="min-h-[44px]"
            >
              Confirm Close Shift
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
