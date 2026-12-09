"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Plus,
  Printer,
  QrCode,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { round2 } from "@/services/pos/calculations";
import {
  PosBill,
  PosCustomer,
  PosPaymentLine,
  PosPaymentMode,
} from "@/services/pos/types";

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

const ceilToStep = (value: number, step: number) =>
  Math.ceil(value / step) * step;

const nextStepAbove = (value: number, step: number) =>
  value % step === 0 ? value + step : ceilToStep(value, step);

function getCashSuggestions(target: number): number[] {
  if (!Number.isFinite(target) || target <= 0) return [];
  if (target <= 100) {
    return [10, 20, 50, 100, 200, 500].filter((v) => v > target).slice(0, 3);
  }
  if (target >= 5000) {
    const s1 = nextStepAbove(target, 100);
    const s2 = nextStepAbove(s1, 1000);
    const s3 = nextStepAbove(s2, 5000);
    return Array.from(new Set([s1, s2, s3]))
      .filter((v) => v > target)
      .slice(0, 3);
  }
  const s1 = nextStepAbove(target, 50);
  const s2 = nextStepAbove(s1, 100);
  const s3 = nextStepAbove(s2, 500);
  return Array.from(new Set([s1, s2, s3]))
    .filter((v) => v > target)
    .slice(0, 3);
}

const MODE_META: Record<
  PosPaymentMode,
  { label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  CASH: { label: "Cash", Icon: Banknote },
  UPI: { label: "UPI", Icon: QrCode },
  CARD: { label: "Card", Icon: CreditCard },
};

export function PaymentModal({
  isOpen,
  onClose,
  grandTotal,
  customer,
  onConfirmPayment,
  onPrintReceipt,
  onNewBill,
}: PaymentModalProps) {
  const [activeMode, setActiveMode] = useState<PosPaymentMode>("CASH");
  const [amountInput, setAmountInput] = useState("");
  const [referenceInput, setReferenceInput] = useState("");
  const [splitLines, setSplitLines] = useState<PosPaymentLine[]>([]);
  const [splitAmountInputs, setSplitAmountInputs] = useState<
    Record<string, string>
  >({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completedBill, setCompletedBill] = useState<PosBill | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      submitLockRef.current = false;
      setActiveMode("CASH");
      setAmountInput(String(grandTotal));
      setReferenceInput("");
      setSplitLines([]);
      setSplitAmountInputs({});
      setError("");
      setCompletedBill(null);
    }
  }, [isOpen, grandTotal]);

  useEffect(() => {
    if (!isOpen || !completedBill) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onNewBill();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, completedBill, onNewBill]);

  const parsedCurrent = useMemo(() => {
    if (amountInput.trim() === "") return 0;
    const n = Number(amountInput);
    return Number.isFinite(n) ? n : NaN;
  }, [amountInput]);

  const isSplitActive = splitLines.length > 0;

  const splitSumOtherThanActive = useMemo(
    () =>
      round2(
        splitLines
          .filter((l) => l.mode !== activeMode)
          .reduce((s, l) => s + l.amount, 0),
      ),
    [splitLines, activeMode],
  );

  // In single-payment mode, effectiveLines comes from the primary input.
  // Once split payment is active, splitLines is the single source of truth (no duplicate rows).
  const effectiveLines: PosPaymentLine[] = useMemo(() => {
    if (isSplitActive) {
      return splitLines.filter((l) => l.amount > 0);
    }
    if (!Number.isNaN(parsedCurrent) && parsedCurrent > 0) {
      return [
        {
          id: "current-line",
          mode: activeMode,
          amount: round2(parsedCurrent),
          referenceId:
            activeMode !== "CASH" && referenceInput.trim()
              ? referenceInput.trim()
              : undefined,
        },
      ];
    }
    return [];
  }, [isSplitActive, splitLines, parsedCurrent, activeMode, referenceInput]);

  const totalCash = useMemo(
    () =>
      round2(
        effectiveLines
          .filter((l) => l.mode === "CASH")
          .reduce((s, l) => s + l.amount, 0),
      ),
    [effectiveLines],
  );
  const totalUpi = useMemo(
    () =>
      round2(
        effectiveLines
          .filter((l) => l.mode === "UPI")
          .reduce((s, l) => s + l.amount, 0),
      ),
    [effectiveLines],
  );
  const totalCard = useMemo(
    () =>
      round2(
        effectiveLines
          .filter((l) => l.mode === "CARD")
          .reduce((s, l) => s + l.amount, 0),
      ),
    [effectiveLines],
  );
  const totalPaid = round2(totalCash + totalUpi + totalCard);
  const nonCashTotal = round2(totalUpi + totalCard);
  const cashNeeded = round2(Math.max(0, grandTotal - nonCashTotal));

  const remaining = round2(Math.max(0, grandTotal - totalPaid));
  const changeToReturn =
    totalCash > cashNeeded ? round2(totalCash - cashNeeded) : 0;

  const isPartial = totalPaid > 0 && totalPaid < grandTotal;
  const maxPaymentAmount = Math.max(1000000, grandTotal);
  const maxAllowedCurrent =
    activeMode === "CASH"
      ? maxPaymentAmount
      : Math.max(
          0,
          round2(grandTotal - (isSplitActive ? splitSumOtherThanActive : 0)),
        );
  const isInvalidNumber =
    amountInput.trim() !== "" &&
    (Number.isNaN(parsedCurrent) ||
      parsedCurrent < 0 ||
      parsedCurrent > maxPaymentAmount ||
      (activeMode !== "CASH" && parsedCurrent > maxAllowedCurrent));
  const canConfirm =
    !submitting &&
    !isInvalidNumber &&
    totalPaid > 0 &&
    nonCashTotal <= grandTotal &&
    (!isPartial || !customer.isWalkIn);

  const updateSplitAmountWithAutoRemaining = (
    targetId: string,
    nextRaw: string,
    val: number,
  ) => {
    const rounded = round2(val);
    const otherRows = splitLines.filter((x) => x.id !== targetId);
    const autoRow = otherRows[otherRows.length - 1];
    const editedLine = splitLines.find((x) => x.id === targetId);
    const fixedSum = round2(
      otherRows
        .filter((x) => x.id !== autoRow?.id)
        .reduce((s, x) => s + x.amount, 0),
    );
    const shouldSkipAutoZeroForCashOverage =
      editedLine?.mode === "CASH" && rounded > round2(grandTotal - fixedSum);

    let autoVal: number | null = null;
    if (autoRow && !shouldSkipAutoZeroForCashOverage) {
      autoVal = round2(Math.max(0, grandTotal - fixedSum - rounded));
    }

    setSplitAmountInputs((prev) => {
      const next = { ...prev, [targetId]: nextRaw };
      if (autoRow && autoVal !== null) {
        next[autoRow.id] = autoVal > 0 ? String(autoVal) : "0";
      }
      return next;
    });

    setSplitLines((prev) =>
      prev.map((x) => {
        if (x.id === targetId) return { ...x, amount: rounded };
        if (autoRow && autoVal !== null && x.id === autoRow.id) {
          return { ...x, amount: autoVal };
        }
        return x;
      }),
    );

    if (editedLine?.mode === activeMode) {
      setAmountInput(nextRaw);
    } else if (autoRow?.mode === activeMode && autoVal !== null) {
      setAmountInput(autoVal > 0 ? String(autoVal) : "");
    }
  };

  const syncPrimaryAmount = (raw: string) => {
    setAmountInput(raw);
    if (error) setError("");
    if (!isSplitActive) return;
    const num = raw.trim() === "" ? 0 : Number(raw);
    if (Number.isNaN(num) || num < 0) return;
    const matching = splitLines.find((l) => l.mode === activeMode);
    if (matching) {
      updateSplitAmountWithAutoRemaining(matching.id, raw, num);
    }
  };

  const nextAvailableSplitMode = useMemo(() => {
    const used = new Set(
      isSplitActive ? splitLines.map((l) => l.mode) : [activeMode],
    );
    return (
      (["CASH", "UPI", "CARD"] as PosPaymentMode[]).find((m) => !used.has(m)) ??
      null
    );
  }, [isSplitActive, splitLines, activeMode]);

  const handleAddSplitLine = () => {
    setError("");
    if (!isSplitActive) {
      const primaryAmt =
        !Number.isNaN(parsedCurrent) && parsedCurrent > 0
          ? round2(parsedCurrent)
          : 0;
      const nextMode =
        (["CASH", "UPI", "CARD"] as PosPaymentMode[]).find(
          (m) => m !== activeMode,
        ) ?? "UPI";
      const remAfterPrimary = Math.max(0, round2(grandTotal - primaryAmt));
      const primaryLine: PosPaymentLine = {
        id: `pay-${Date.now()}-1`,
        mode: activeMode,
        amount: primaryAmt,
        referenceId:
          activeMode !== "CASH" && referenceInput.trim()
            ? referenceInput.trim()
            : undefined,
      };
      const secondLine: PosPaymentLine = {
        id: `pay-${Date.now()}-2`,
        mode: nextMode,
        amount: remAfterPrimary,
      };
      setSplitLines([primaryLine, secondLine]);
      setSplitAmountInputs({
        [primaryLine.id]: primaryAmt > 0 ? String(primaryAmt) : "",
        [secondLine.id]: remAfterPrimary > 0 ? String(remAfterPrimary) : "",
      });
      return;
    }

    if (!nextAvailableSplitMode) return;
    const rem = Math.max(0, round2(grandTotal - totalPaid));
    const newLine: PosPaymentLine = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode: nextAvailableSplitMode,
      amount: rem,
    };
    setSplitLines((prev) => [...prev, newLine]);
    setSplitAmountInputs((prev) => ({
      ...prev,
      [newLine.id]: rem > 0 ? String(rem) : "",
    }));
  };

  const handleRemoveSplitLine = (lineId: string) => {
    setError("");
    setSplitLines((prev) => {
      const remainingLines = prev.filter((x) => x.id !== lineId);
      if (remainingLines.length <= 1) {
        const sole = remainingLines[0];
        if (sole) {
          setActiveMode(sole.mode);
          setAmountInput(sole.amount > 0 ? String(sole.amount) : "");
          setReferenceInput(sole.referenceId || "");
        }
        setSplitAmountInputs({});
        return [];
      }
      return remainingLines;
    });
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    if (isInvalidNumber) {
      setError("Enter a valid non-negative numeric amount.");
      return;
    }
    if (totalPaid <= 0) {
      setError("Payment amount must be greater than zero.");
      return;
    }
    if (isPartial && customer.isWalkIn) {
      setError(
        "Partial payment requires selecting a named customer (not Walk-in Customer).",
      );
      return;
    }
    try {
      submitLockRef.current = true;
      setSubmitting(true);
      setError("");
      const bill = await onConfirmPayment(
        effectiveLines,
        totalPaid,
        changeToReturn,
        remaining,
      );
      setCompletedBill(bill);
    } catch (err: any) {
      setError(err.message || "Payment failed");
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={completedBill ? onNewBill : onClose}
      title={completedBill ? "Payment Complete" : "Collect Payment"}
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
              <div className="text-lg font-bold font-mono">
                ₹{completedBill.grandTotal.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/60">
              <div className="text-xs text-text-tertiary">Amount Paid</div>
              <div className="text-lg font-bold font-mono text-success">
                ₹{completedBill.totalPaid.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-border bg-surface-secondary/60 col-span-2 sm:col-span-1">
              <div className="text-xs text-text-tertiary">
                {completedBill.balanceDue > 0
                  ? "Balance Due"
                  : "Change Returned"}
              </div>
              <div
                className={`text-lg font-bold font-mono ${
                  completedBill.balanceDue > 0 ? "text-warning" : "text-accent"
                }`}
              >
                ₹
                {(completedBill.balanceDue > 0
                  ? completedBill.balanceDue
                  : completedBill.changeReturned
                ).toFixed(2)}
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
              <div className="text-xs font-medium text-text-secondary">
                Bill Total
              </div>
              <div className="text-3xl font-extrabold font-mono text-text-primary mt-0.5">
                ₹{grandTotal.toFixed(2)}
              </div>
            </div>
            <div
              className={`p-3.5 rounded-xl border ${
                remaining === 0 && totalPaid > 0
                  ? "bg-success/10 border-success/40"
                  : "bg-surface-secondary border-border"
              }`}
            >
              <div className="text-xs font-medium text-text-secondary">
                Remaining
              </div>
              <div
                className={`text-3xl font-extrabold font-mono mt-0.5 ${
                  remaining === 0 && totalPaid > 0
                    ? "text-success"
                    : "text-warning"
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
                { id: "CASH", label: "Cash", icon: Banknote },
                { id: "UPI", label: "UPI", icon: QrCode },
                { id: "CARD", label: "Card", icon: CreditCard },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = activeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setActiveMode(m.id);
                    if (isSplitActive) {
                      const existing = splitLines.find((l) => l.mode === m.id);
                      if (existing) {
                        setAmountInput(
                          existing.amount > 0 ? String(existing.amount) : "",
                        );
                        setReferenceInput(existing.referenceId || "");
                      }
                    }
                  }}
                  className={`min-h-[48px] rounded-xl border font-semibold text-sm flex items-center justify-center gap-2 transition-all ${
                    active
                      ? "bg-accent text-white border-accent shadow-subtle"
                      : "bg-surface text-text-primary border-border hover:bg-surface-secondary"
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
                  {activeMode === "CASH"
                    ? "Amount Received (₹) *"
                    : `${activeMode} Amount (₹) *`}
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
                    if (raw !== "") {
                      const n = Number(raw);
                      if (Number.isNaN(n) || n < 0 || n > maxAllowedCurrent)
                        return;
                    }
                    syncPrimaryAmount(raw);
                  }}
                  placeholder="0.00"
                  className="w-full min-h-[48px] px-3 rounded-xl border border-border bg-surface text-xl font-bold font-mono text-text-primary focus:outline-none focus:border-accent"
                  autoFocus
                />
              </div>

              {activeMode === "CASH" ? (
                <div className="flex flex-col justify-center p-3 rounded-xl border border-border bg-surface">
                  <div className="text-xs text-text-secondary">
                    Change to Return
                  </div>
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
                    onChange={(e) => {
                      const refVal = e.target.value.replace(
                        /[^a-zA-Z0-9_-]/g,
                        "",
                      );
                      setReferenceInput(refVal);
                      if (isSplitActive) {
                        setSplitLines((prev) =>
                          prev.map((l) =>
                            l.mode === activeMode
                              ? {
                                  ...l,
                                  referenceId: refVal.trim() || undefined,
                                }
                              : l,
                          ),
                        );
                      }
                    }}
                    placeholder={
                      activeMode === "UPI"
                        ? "e.g. UPI-12345678"
                        : "e.g. AUTH-9821"
                    }
                    className="w-full min-h-[48px] px-3 rounded-xl border border-border bg-surface text-sm font-mono text-text-primary focus:outline-none focus:border-accent"
                  />
                </div>
              )}
            </div>

            {activeMode === "CASH" && (
              <div className="flex flex-wrap gap-2">
                {(() => {
                  const exactCash = Math.max(
                    0,
                    round2(
                      grandTotal -
                        (isSplitActive ? splitSumOtherThanActive : 0),
                    ),
                  );
                  const suggestions = getCashSuggestions(exactCash);
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => syncPrimaryAmount(String(exactCash))}
                        className="min-h-[44px] px-3.5 rounded-xl border border-accent/40 bg-accent/10 text-accent text-xs font-bold hover:bg-accent/15"
                      >
                        Exact (₹{exactCash.toLocaleString("en-IN")})
                      </button>
                      {suggestions.map((denom) => (
                        <button
                          key={denom}
                          type="button"
                          onClick={() => syncPrimaryAmount(String(denom))}
                          className="min-h-[44px] px-4 rounded-xl border border-border bg-surface hover:bg-surface-secondary text-xs font-mono font-bold text-text-primary"
                        >
                          ₹{denom.toLocaleString("en-IN")}
                        </button>
                      ))}
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Split Payment Breakdown */}
          {isSplitActive && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-text-secondary">
                Split Payment
              </div>
              <div className="divide-y divide-border rounded-xl border border-border bg-surface overflow-hidden">
                {splitLines.map((line, idx) => {
                  const meta = MODE_META[line.mode];
                  const Icon = meta.Icon;
                  const rawInput =
                    splitAmountInputs[line.id] ??
                    (line.amount > 0 ? String(line.amount) : "");

                  return (
                    <div
                      key={line.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <select
                          value={line.mode}
                          onChange={(e) => {
                            const nextMode = e.target.value as PosPaymentMode;
                            if (nextMode === line.mode) return;
                            const conflictRow = splitLines.find(
                              (other) =>
                                other.id !== line.id && other.mode === nextMode,
                            );
                            const nextReference =
                              nextMode === "CASH"
                                ? undefined
                                : line.referenceId;
                            setSplitLines((prev) =>
                              prev.map((x) => {
                                if (x.id === line.id) {
                                  return {
                                    ...x,
                                    mode: nextMode,
                                    referenceId: nextReference,
                                  };
                                }
                                if (conflictRow && x.id === conflictRow.id) {
                                  return {
                                    ...x,
                                    mode: line.mode,
                                    referenceId:
                                      line.mode === "CASH"
                                        ? undefined
                                        : x.referenceId,
                                  };
                                }
                                return x;
                              }),
                            );
                            if (activeMode === line.mode) {
                              setActiveMode(nextMode);
                              setAmountInput(
                                line.amount > 0 ? String(line.amount) : "",
                              );
                              setReferenceInput(nextReference || "");
                            } else if (
                              conflictRow &&
                              activeMode === conflictRow.mode
                            ) {
                              setActiveMode(line.mode);
                              setAmountInput(
                                conflictRow.amount > 0
                                  ? String(conflictRow.amount)
                                  : "",
                              );
                              setReferenceInput(
                                line.mode === "CASH"
                                  ? ""
                                  : conflictRow.referenceId || "",
                              );
                            }
                          }}
                          aria-label="Select payment method"
                          className="h-7 pr-1.5 bg-transparent font-semibold text-xs text-text-primary focus:outline-none cursor-pointer"
                        >
                          {(["CASH", "UPI", "CARD"] as PosPaymentMode[]).map(
                            (m) => (
                              <option key={m} value={m}>
                                {MODE_META[m].label}
                              </option>
                            ),
                          )}
                        </select>
                        {line.referenceId && (
                          <span className="font-mono text-[11px] text-text-tertiary truncate">
                            ({line.referenceId})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="relative flex items-center">
                          <span className="pointer-events-none absolute left-2.5 text-xs font-mono text-text-tertiary">
                            ₹
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={rawInput}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const nextRaw = e.target.value;
                              if (
                                nextRaw !== "" &&
                                !/^\d*\.?\d{0,2}$/.test(nextRaw)
                              )
                                return;
                              const val =
                                nextRaw === "" || nextRaw === "."
                                  ? 0
                                  : Number(nextRaw);
                              if (Number.isNaN(val) || val > maxPaymentAmount) return;
                              updateSplitAmountWithAutoRemaining(
                                line.id,
                                nextRaw,
                                val,
                              );
                              if (error) setError("");
                            }}
                            placeholder="0.00"
                            aria-label={`${meta.label} amount`}
                            className="w-28 h-8 pl-6 pr-2.5 rounded-lg border border-border bg-surface-secondary/40 text-right font-mono font-bold text-sm text-text-primary focus:outline-none focus:border-accent focus:bg-surface"
                          />
                        </div>

                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSplitLine(line.id)}
                            aria-label={`Remove ${meta.label} payment`}
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-danger hover:bg-danger/10 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {nextAvailableSplitMode && (
            <button
              type="button"
              onClick={handleAddSplitLine}
              className="w-full min-h-[40px] px-3 rounded-xl border border-dashed border-blue-400/70 bg-blue-50/40 hover:bg-blue-50 dark:bg-blue-950/20 dark:hover:bg-blue-950/40 text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Split Payment</span>
            </button>
          )}

          {/* Partial Payment Warning */}
          {isPartial && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                customer.isWalkIn
                  ? "bg-danger/10 border-danger/40 text-danger"
                  : "bg-warning/10 border-warning/40 text-warning"
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {customer.isWalkIn ? (
                  <>
                    <strong>
                      Partial payment blocked for Walk-in Customer.
                    </strong>{" "}
                    Select a named customer in the bill panel to record the
                    remaining ₹{remaining.toFixed(2)} balance.
                  </>
                ) : (
                  <>
                    <strong>Partial payment:</strong> Balance due of{" "}
                    <span className="font-mono font-bold">
                      ₹{remaining.toFixed(2)}
                    </span>{" "}
                    will be recorded against <strong>{customer.name}</strong>.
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
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              className="min-h-[48px]"
            >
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
