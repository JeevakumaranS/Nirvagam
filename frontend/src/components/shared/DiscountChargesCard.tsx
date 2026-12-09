"use client";

import React, { ReactNode } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export type BillDiscountUnit = "PERCENT" | "AMOUNT";

interface DiscountChargesCardProps {
  step: number;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  discountValue: string;
  discountUnit: BillDiscountUnit;
  onDiscountValueChange: (value: string) => void;
  onDiscountUnitChange: (unit: BillDiscountUnit) => void;
  onDiscountBlur?: () => void;
  discountError?: string;
  discountHelper?: ReactNode;
  collapsedHint: string;
  onAddCharge: () => void;
  addChargeDisabled?: boolean;
  chargeNotice?: ReactNode;
  chargeRows: ReactNode;
  showNotes?: boolean;
  notes?: string;
  onNotesChange?: (value: string) => void;
}

interface BillChargeRowProps {
  typeControl: ReactNode;
  amountControl: ReactNode;
  gstControl?: ReactNode;
  onRemove: () => void;
  removeLabel: string;
}

export function BillChargeRow({
  typeControl,
  amountControl,
  gstControl,
  onRemove,
  removeLabel,
}: BillChargeRowProps) {
  return (
    <div
      className={`grid grid-cols-1 items-center gap-3 rounded-lg border border-border p-3 md:rounded-none md:border-0 md:p-0 ${gstControl ? "md:grid-cols-[minmax(0,1fr)_minmax(120px,0.7fr)_180px_40px]" : "md:grid-cols-[minmax(0,1fr)_200px_40px]"}`}
    >
      <div className="min-w-0">
        <label className="mb-1 block text-[13px] font-semibold text-[#4B5563] md:hidden">
          Type
        </label>
        {typeControl}
      </div>
      <div className="min-w-0">
        <label className="mb-1 block text-[13px] font-semibold text-[#4B5563] md:hidden">
          Amount
        </label>
        {amountControl}
      </div>
      {gstControl && (
        <div className="min-w-0">
          <label className="mb-1 block text-[13px] font-semibold text-[#4B5563] md:hidden">
            GST rate
          </label>
          {gstControl}
        </div>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="flex h-10 w-10 items-center justify-center justify-self-end rounded-lg text-text-tertiary transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 md:justify-self-center"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export function DiscountChargesCard({
  step,
  expanded,
  onExpandedChange,
  discountValue,
  discountUnit,
  onDiscountValueChange,
  onDiscountUnitChange,
  onDiscountBlur,
  discountError = "",
  discountHelper,
  collapsedHint,
  onAddCharge,
  addChargeDisabled = false,
  chargeNotice,
  chargeRows,
  showNotes = true,
  notes = "",
  onNotesChange,
}: DiscountChargesCardProps) {
  const bodyId = `bill-discount-charges-${step}`;

  return (
    <section className="rounded-xl border border-border bg-surface shadow-sm">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={() => onExpandedChange(!expanded)}
        className="flex w-full items-center justify-between gap-3 rounded-xl p-4 text-left transition-colors hover:bg-surface-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:p-6"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            {step}
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-text-primary">
              Add discount or extra charges (optional)
            </h2>
            <p className="text-xs text-text-tertiary">
              Bill-level discount, freight, packing, or internal notes
            </p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-2 text-right text-xs text-text-secondary">
          {!expanded && (
            <span className="max-w-[120px] truncate sm:max-w-none">
              {collapsedHint}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-text-tertiary transition-transform duration-200 ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {expanded && (
        <div
          id={bodyId}
          className="space-y-5 border-t border-border p-4 sm:p-6"
        >
          <div className="space-y-1.5">
            <label
              htmlFor={`bill-discount-${step}`}
              className="block text-sm font-medium text-text-primary"
            >
              Overall Bill Discount
            </label>
            <div
              data-overall-discount-controls
              className="flex h-[44px] max-w-sm items-center gap-2"
            >
              <input
                id={`bill-discount-${step}`}
                aria-label="Discount value"
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={discountValue}
                onChange={(event) =>
                  onDiscountValueChange(event.target.value)
                }
                onBlur={onDiscountBlur}
                aria-invalid={Boolean(discountError)}
                className="h-[44px] min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-right font-sans tabular-nums text-text-primary placeholder:text-text-tertiary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <div
                data-discount-unit-toggle
                className="inline-flex h-[44px] shrink-0 items-stretch rounded-lg border border-border bg-surface-secondary/50 p-[1px]"
              >
                <button
                  type="button"
                  aria-pressed={discountUnit === "PERCENT"}
                  onClick={() => onDiscountUnitChange("PERCENT")}
                  className={`min-w-[48px] rounded-[7px] px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    discountUnit === "PERCENT"
                      ? "bg-accent text-white shadow-subtle"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  %
                </button>
                <button
                  type="button"
                  aria-pressed={discountUnit === "AMOUNT"}
                  onClick={() => onDiscountUnitChange("AMOUNT")}
                  className={`min-w-[48px] rounded-[7px] border-l border-border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    discountUnit === "AMOUNT"
                      ? "bg-accent text-white shadow-subtle"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  ₹
                </button>
              </div>
            </div>
            {discountHelper && (
              <div className="text-[13px] text-text-tertiary">
                {discountHelper}
              </div>
            )}
            <p
              className={`min-h-[18px] text-[13px] ${
                discountError ? "text-rose-600" : "invisible"
              }`}
              role={discountError ? "alert" : undefined}
              data-field-error={discountError ? "true" : undefined}
            >
              {discountError || "\u00a0"}
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-text-primary">
                Extra Charges (Freight, Packing, etc.)
              </h3>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onAddCharge}
                disabled={addChargeDisabled}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Add charge
              </Button>
            </div>
            {chargeNotice}
            {chargeRows}
          </div>

          {showNotes && (
            <div>
              <label
                htmlFor={`bill-notes-${step}`}
                className="mb-1.5 block text-sm font-medium text-text-primary"
              >
                Notes (Optional)
              </label>
              <textarea
                id={`bill-notes-${step}`}
                rows={2}
                value={notes}
                onChange={(event) => onNotesChange?.(event.target.value)}
                placeholder="Any delivery remarks or notes for your reference..."
                className="w-full rounded-lg border border-border bg-surface p-3 text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
