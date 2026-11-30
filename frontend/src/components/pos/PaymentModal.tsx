'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Plus,
  Printer,
  QrCode,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { round2 } from '@/services/pos/calculations';
import { PosBill, PosCustomer, PosPaymentLine, PosPaymentMode } from '@/services/pos/types';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  grandTotal: number;
  customer: PosCustomer;
  onConfirmPayment: (
    payments: PosPaymentLine[],
    totalPaid: number,
    changeReturned: number,
    balanceDue: number,
  ) => Promise<PosBill>;
  onPrintReceipt: (bill: PosBill) => void;
  onNewBill: () => void;
}

export function PaymentModal({
  isOpen,
  onClose,
  grandTotal,
  customer,
  onConfirmPayment,
  onPrintReceipt,
  onNewBill,
}: PaymentModalProps) {
  const [activeMode, setActiveMode] = useState<PosPaymentMode>('CASH');
  const [amountInput, setAmountInput] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [splitLines, setSplitLines] = useState<PosPaymentLine[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedBill, setCompletedBill] = useState<PosBill | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveMode('CASH');
      setAmountInput(String(grandTotal));
      setReferenceInput('');
      setSplitLines([]);
      setError('');
      setCompletedBill(null);
    }
  }, [isOpen, grandTotal]);

  useEffect(() => {
    if (!isOpen || !completedBill) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onNewBill();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, completedBill, onNewBill]);

  const parsedCurrent = useMemo(() => {
    if (amountInput.trim() === '') return 0;
    const n = Number(amountInput);
    return Number.isFinite(n) ? n : NaN;
  }, [amountInput]);

  const splitSum = useMemo(
    () => round2(splitLines.reduce((s, l) => s + l.amount, 0)),
    [splitLines],
  );

  // If user already added split lines, total paid is splitSum + current valid input (if > 0)
  const effectiveLines: PosPaymentLine[] = useMemo(() => {
    const list = [...splitLines];
    if (!Number.isNaN(parsedCurrent) && parsedCurrent > 0) {
      list.push({
        id: 'current-line',
        mode: activeMode,
        amount: round2(parsedCurrent),
        referenceId: activeMode !== 'CASH' && referenceInput.trim() ? referenceInput.trim() : undefined,
      });
    }
    return list;
  }, [splitLines, parsedCurrent, activeMode, referenceInput]);

  const totalPaid = useMemo(
    () => round2(effectiveLines.reduce((s, l) => s + l.amount, 0)),
    [effectiveLines],
  );

  const remaining = round2(Math.max(0, grandTotal - totalPaid));
  const changeToReturn = useMemo(() => {
    const hasCash = effectiveLines.some((l) => l.mode === 'CASH');
    if (!hasCash || totalPaid <= grandTotal) return 0;
    return round2(totalPaid - grandTotal);
  }, [effectiveLines, totalPaid, grandTotal]);

  const isPartial = totalPaid > 0 && totalPaid < grandTotal;
  const maxAllowedCurrent =
    activeMode === 'CASH' ? 1000000 : Math.max(0, round2(grandTotal - splitSum));
  const isInvalidNumber =
    amountInput.trim() !== '' &&
    (Number.isNaN(parsedCurrent) ||
      parsedCurrent < 0 ||
      parsedCurrent > 1000000 ||
      (activeMode !== 'CASH' && parsedCurrent > maxAllowedCurrent));
  const canConfirm =
    !submitting &&
    !isInvalidNumber &&
    totalPaid > 0 &&
    (!isPartial || !customer.isWalkIn);

  const handleAddSplitLine = () => {
    if (Number.isNaN(parsedCurrent) || parsedCurrent <= 0) {
      setError('Enter a positive amount before adding a split payment line.');
      return;
    }
    if (activeMode !== 'CASH' && parsedCurrent > maxAllowedCurrent) {
      setError(`${activeMode} amount cannot exceed remaining ₹${maxAllowedCurrent.toFixed(2)}.`);
      return;
    }
    if (parsedCurrent > 1000000) {
      setError('Payment amount cannot exceed ₹10,00,000.');
      return;
    }
    setError('');
    const newLine: PosPaymentLine = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode: activeMode,
      amount: round2(parsedCurrent),
      referenceId: activeMode !== 'CASH' && referenceInput.trim() ? referenceInput.trim() : undefined,
    };
    const nextLines = [...splitLines, newLine];
    setSplitLines(nextLines);
    const nextSum = round2(nextLines.reduce((s, l) => s + l.amount, 0));
    const nextRem = round2(Math.max(0, grandTotal - nextSum));
    setAmountInput(nextRem > 0 ? String(nextRem) : '');
    setReferenceInput('');
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInvalidNumber) {
      setError('Enter a valid non-negative numeric amount.');
      return;
    }
    if (totalPaid <= 0) {
      setError('Payment amount must be greater than zero.');
      return;
    }
    if (isPartial && customer.isWalkIn) {
      setError('Partial payment requires selecting a named customer (not Walk-in Customer).');
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      const bill = await onConfirmPayment(
        effectiveLines,
        totalPaid,
        changeToReturn,
        remaining,
      );
      setCompletedBill(bill);
    } catch (err: any) {
      setError(err.message || 'Payment failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={completedBill ? onNewBill : onClose}
      title={completedBill ? 'Payment Complete' : 'Collect Payment'}
      maxWidth="lg"
    >
      {completedBill ? (
        <div className="space-y-5 text-center py-2">
          <div className="w-14 h-14 rounded-full bg-success/15 text-success flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-text-tertiary">
              Bill Number
            </div>
            <div className="text-2xl font-extrabold font-mono text-text-primary mt-0.5">
              {completedBill.billNumber}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-left">
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/60">
              <div className="text-xs text-text-tertiary">Bill Total</div>
              <div className="text-lg font-bold font-mono">₹{completedBill.grandTotal.toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/60">
              <div className="text-xs text-text-tertiary">Amount Paid</div>
              <div className="text-lg font-bold font-mono text-success">₹{completedBill.totalPaid.toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/60 col-span-2 sm:col-span-1">
              <div className="text-xs text-text-tertiary">
                {completedBill.balanceDue > 0 ? 'Balance Due' : 'Change Returned'}
              </div>
              <div
                className={`text-lg font-bold font-mono ${
                  completedBill.balanceDue > 0 ? 'text-warning' : 'text-accent'
                }`}
              >
                ₹{(completedBill.balanceDue > 0 ? completedBill.balanceDue : completedBill.changeReturned).toFixed(2)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => onPrintReceipt(completedBill)}
              icon={<Printer className="w-4 h-4" />}
              className="min-h-[48px] text-sm font-semibold"
            >
              Print Receipt
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={onNewBill}
              className="min-h-[48px] text-sm font-bold"
            >
              New Bill (Enter)
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-4">
          {/* Top Grand Total & Remaining */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-surface-secondary border border-border">
              <div className="text-xs font-medium text-text-secondary">Bill Total</div>
              <div className="text-3xl font-extrabold font-mono text-text-primary mt-0.5">
                ₹{grandTotal.toFixed(2)}
              </div>
            </div>
            <div
              className={`p-3.5 rounded-xl border ${
                remaining === 0 && totalPaid > 0
                  ? 'bg-success/10 border-success/40'
                  : 'bg-surface-secondary border-border'
              }`}
            >
              <div className="text-xs font-medium text-text-secondary">Remaining</div>
              <div
                className={`text-3xl font-extrabold font-mono mt-0.5 ${
                  remaining === 0 && totalPaid > 0 ? 'text-success' : 'text-warning'
                }`}
              >
                ₹{remaining.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Payment Method Tabs */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'CASH', label: 'Cash', icon: Banknote },
                { id: 'UPI', label: 'UPI', icon: QrCode },
                { id: 'CARD', label: 'Card', icon: CreditCard },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = activeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveMode(m.id)}
                  className={`min-h-[48px] rounded-xl border font-semibold text-sm flex items-center justify-center gap-2 transition-all ${
                    active
                      ? 'bg-accent text-white border-accent shadow-subtle'
                      : 'bg-surface text-text-primary border-border hover:bg-surface-secondary'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Amount Input + Mode Specific Fields */}
          <div className="space-y-3 p-3.5 rounded-xl border border-border bg-surface-secondary/40">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  {activeMode === 'CASH' ? 'Amount Received (₹) *' : `${activeMode} Amount (₹) *`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={maxAllowedCurrent}
                  value={amountInput}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw !== '') {
                      const n = Number(raw);
                      if (Number.isNaN(n) || n < 0 || n > maxAllowedCurrent) return;
                    }
                    setAmountInput(raw);
                    if (error) setError('');
                  }}
                  placeholder="0.00"
                  className="w-full min-h-[48px] px-3 rounded-xl border border-border bg-surface text-xl font-bold font-mono text-text-primary focus:outline-none focus:border-accent"
                  autoFocus
                />
              </div>

              {activeMode === 'CASH' ? (
                <div className="flex flex-col justify-center p-3 rounded-xl border border-border bg-surface">
                  <div className="text-xs text-text-secondary">Change to Return</div>
                  <div className="text-2xl font-extrabold font-mono text-accent mt-0.5">
                    ₹{changeToReturn.toFixed(2)}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1">
                    Reference / Transaction ID (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={referenceInput}
                    onChange={(e) => setReferenceInput(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                    placeholder={activeMode === 'UPI' ? 'e.g. UPI-12345678' : 'e.g. AUTH-9821'}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-border bg-surface text-sm font-mono text-text-primary focus:outline-none focus:border-accent"
                  />
                </div>
              )}
            </div>

            {activeMode === 'CASH' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAmountInput(String(Math.max(0, round2(grandTotal - splitSum))))}
                  className="min-h-[44px] px-3.5 rounded-xl border border-accent/40 bg-accent/10 text-accent text-xs font-bold hover:bg-accent/15"
                >
                  Exact (₹{Math.max(0, round2(grandTotal - splitSum))})
                </button>
                {[100, 200, 500, 2000].map((denom) => (
                  <button
                    key={denom}
                    type="button"
                    onClick={() => setAmountInput(String(denom))}
                    className="min-h-[44px] px-4 rounded-xl border border-border bg-surface hover:bg-surface-secondary text-xs font-mono font-bold text-text-primary"
                  >
                    ₹{denom}
                  </button>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddSplitLine}
                className="min-h-[44px] px-3.5 rounded-xl border border-border bg-surface hover:bg-surface-secondary text-xs font-semibold text-accent flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add Split Payment Line</span>
              </button>
            </div>
          </div>

          {/* Split Payment Lines */}
          {splitLines.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-text-secondary">Added Payment Lines</div>
              {splitLines.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-accent">{line.mode}</span>
                    {line.referenceId && (
                      <span className="font-mono text-text-tertiary">({line.referenceId})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm">₹{line.amount.toFixed(2)}</span>
                    <button
                      type="button"
                      onClick={() => setSplitLines((prev) => prev.filter((x) => x.id !== line.id))}
                      aria-label="Remove payment line"
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-danger hover:bg-danger/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Partial Payment Warning */}
          {isPartial && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                customer.isWalkIn
                  ? 'bg-danger/10 border-danger/40 text-danger'
                  : 'bg-warning/10 border-warning/40 text-warning'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {customer.isWalkIn ? (
                  <>
                    <strong>Partial payment blocked for Walk-in Customer.</strong> Select a named
                    customer in the bill panel to record the remaining ₹{remaining.toFixed(2)} balance.
                  </>
                ) : (
                  <>
                    <strong>Partial payment:</strong> Balance due of{' '}
                    <span className="font-mono font-bold">₹{remaining.toFixed(2)}</span> will be
                    recorded against <strong>{customer.name}</strong>.
                  </>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger font-medium">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-[48px]">
              Cancel (Esc)
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={!canConfirm}
              className="min-h-[48px] px-6 text-sm font-bold bg-success hover:bg-success/90"
            >
              Confirm Payment
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
