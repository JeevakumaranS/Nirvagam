'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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

  useEffect(() => {
    if (isOpen) {
      setCountedCashInput('');
      setError('');
      setPrintingSummary(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!printingSummary) return;
    const styleEl = document.createElement('style');
    styleEl.id = 'pos-shift-summary-page-style';
    if (settings.paperSize === '58mm') {
      styleEl.textContent = '@media print { @page { size: 58mm auto; margin: 2mm; } }';
    } else if (settings.paperSize === 'A4') {
      styleEl.textContent = '@media print { @page { size: A4; margin: 10mm; } }';
    } else {
      styleEl.textContent = '@media print { @page { size: 80mm auto; margin: 2mm; } }';
    }
    document.head.appendChild(styleEl);

    const onAfterPrint = () => setPrintingSummary(false);
    window.addEventListener('afterprint', onAfterPrint);
    const raf = window.requestAnimationFrame(() => {
      window.print();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('afterprint', onAfterPrint);
      styleEl.remove();
    };
  }, [printingSummary, settings.paperSize]);

  const summary = useMemo(() => {
    const openedMs = shift ? new Date(shift.openedAt).getTime() : 0;
    const shiftBills = bills.filter((b) =>
      b.shiftId && shift?.id
        ? b.shiftId === shift.id
        : new Date(b.createdAt).getTime() >= openedMs,
    );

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
    setCountedCashInput('');
    setError('');
    onConfirmCloseShift(countedCash);
  };

  const handlePrint = () => {
    setPrintingSummary(true);
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title="Close Shift — End of Day" maxWidth="xl">
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="space-y-3.5">
          {/* Shift Header */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-surface-secondary/40 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-sm text-text-primary truncate">
                {settings.storeName || 'POS Register'}
              </div>
              <div className="text-text-secondary mt-0.5">
                Cashier: <span className="font-semibold text-text-primary">{shift?.cashierName || '—'}</span>
              </div>
            </div>
            <div className="text-right font-mono shrink-0">
              <div className="text-text-secondary">
                Opened: {shift ? new Date(shift.openedAt).toLocaleTimeString() : '—'}
              </div>
              <div className="text-text-primary font-semibold mt-0.5">
                Bills: {summary.billCount} • Refunds: {summary.refundCount}
              </div>
            </div>
          </div>

          {/* Key Totals */}
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/50">
              <div className="text-text-tertiary">Opening Cash</div>
              <div className="text-base font-bold font-mono tabular-nums text-text-primary mt-0.5">
                ₹{summary.openingCash.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-success/25 bg-success/5">
              <div className="text-text-tertiary">Total Sales</div>
              <div className="text-base font-bold font-mono tabular-nums text-success mt-0.5">
                ₹{summary.totalSales.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-danger/25 bg-danger/5">
              <div className="text-text-tertiary">Total Refunds</div>
              <div className="text-base font-bold font-mono tabular-nums text-danger mt-0.5">
                ₹{summary.totalRefunds.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Payment Breakdown */}
          <div className="p-3.5 rounded-xl border border-border bg-surface space-y-2 text-xs">
            <div className="font-semibold text-text-primary">Payment Mode Breakdown</div>
            <div className="space-y-1.5 pt-1 border-t border-border/60">
              <div className="flex justify-between">
                <span className="text-text-secondary">Cash Sales (net)</span>
                <span className="font-mono font-semibold tabular-nums">₹{summary.cashSales.toFixed(2)}</span>
              </div>
              {summary.cashRefunds > 0 && (
                <div className="flex justify-between">
                  <span className="text-text-secondary">Cash Refunds</span>
                  <span className="font-mono font-semibold tabular-nums text-danger">
                    -₹{summary.cashRefunds.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-text-secondary">UPI Sales</span>
                <span className="font-mono font-semibold tabular-nums">₹{summary.upiSales.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Card Sales</span>
                <span className="font-mono font-semibold tabular-nums">₹{summary.cardSales.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">Customer Credit / Balance Due</span>
                <span className="font-mono font-semibold tabular-nums text-warning">
                  ₹{summary.partialBalanceDue.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Drawer Cash Reconciliation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
            <div className="p-3.5 rounded-xl border border-border bg-surface-secondary/60 flex flex-col justify-center">
              <div className="text-xs font-medium text-text-secondary">Expected Cash in Drawer</div>
              <div className="text-2xl font-extrabold font-mono tabular-nums text-text-primary mt-1">
                ₹{summary.expectedCash.toFixed(2)}
              </div>
              <div className="text-[11px] text-text-tertiary mt-1">
                Opening + Cash Sales − Cash Refunds
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-border bg-surface space-y-2 flex flex-col justify-center">
              <Input
                label="Counted Cash (₹) *"
                type="number"
                min="0"
                max="10000000"
                step="0.01"
                placeholder="Enter physical cash"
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
                className="h-10 rounded-lg text-sm font-mono font-bold placeholder:text-xs"
              />
              {hasCounted && (
                <div
                  className={`px-2.5 py-2 rounded-lg border text-xs font-semibold flex justify-between items-center ${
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
                  <span className="font-mono tabular-nums">
                    {difference >= 0 ? `+₹${difference.toFixed(2)}` : `-₹${Math.abs(difference).toFixed(2)}`}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
          <Button
            type="button"
            variant="secondary"
            onClick={handlePrint}
            icon={<Printer className="w-4 h-4" />}
            className="min-h-[42px]"
          >
            Print Shift Summary
          </Button>
          <div className="flex items-center gap-2 ml-auto">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-[42px]">
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              icon={<Lock className="w-4 h-4" />}
              className="min-h-[42px] bg-danger text-white hover:bg-danger/90 border-danger"
            >
              Confirm Close Shift
            </Button>
          </div>
        </div>
        </form>
      </Modal>

      {printingSummary &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="pos-receipt-print-root" className="hidden print:block">
            <div className="pos-receipt-printable w-full bg-white text-black font-mono text-[11px] leading-relaxed">
              <div className="text-center border-b border-dashed border-gray-400 pb-2 mb-2">
                <div className="text-sm font-extrabold uppercase break-words">
                  {settings.storeName || 'POS Register'}
                </div>
                <div className="text-[10px] font-bold uppercase mt-0.5">
                  Shift Summary — End of Day
                </div>
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
                <div>Cashier: {shift?.cashierName || '—'}</div>
                <div>
                  Opened: {shift ? new Date(shift.openedAt).toLocaleString('en-GB') : '—'}
                </div>
                <div>
                  Closed: {new Date().toLocaleString('en-GB')}
                </div>
                <div>
                  Bills: {summary.billCount} • Refunds: {summary.refundCount}
                </div>
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
                <div className="flex justify-between">
                  <span>Opening Cash</span>
                  <span className="tabular-nums">₹{summary.openingCash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Sales</span>
                  <span className="tabular-nums">₹{summary.totalSales.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Refunds</span>
                  <span className="tabular-nums">₹{summary.totalRefunds.toFixed(2)}</span>
                </div>
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
                <div className="font-bold">Payment Mode Breakdown:</div>
                <div className="flex justify-between">
                  <span>Cash Sales (net)</span>
                  <span className="tabular-nums">₹{summary.cashSales.toFixed(2)}</span>
                </div>
                {summary.cashRefunds > 0 && (
                  <div className="flex justify-between">
                    <span>Cash Refunds</span>
                    <span className="tabular-nums">-₹{summary.cashRefunds.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>UPI Sales</span>
                  <span className="tabular-nums">₹{summary.upiSales.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Card Sales</span>
                  <span className="tabular-nums">₹{summary.cardSales.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer Credit / Due</span>
                  <span className="tabular-nums">₹{summary.partialBalanceDue.toFixed(2)}</span>
                </div>
              </div>

              <div className="space-y-0.5 text-[10px]">
                <div className="flex justify-between font-bold text-xs">
                  <span>Expected Cash</span>
                  <span className="tabular-nums">₹{summary.expectedCash.toFixed(2)}</span>
                </div>
                {hasCounted && (
                  <>
                    <div className="flex justify-between">
                      <span>Counted Cash</span>
                      <span className="tabular-nums">₹{countedCash.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>
                        {difference < 0
                          ? 'Cash Short'
                          : difference === 0
                          ? 'Exact Match'
                          : 'Cash Excess'}
                      </span>
                      <span className="tabular-nums">
                        {difference >= 0
                          ? `+₹${difference.toFixed(2)}`
                          : `-₹${Math.abs(difference).toFixed(2)}`}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
