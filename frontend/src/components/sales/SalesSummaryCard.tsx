"use client";

import React from "react";
import { InvoiceType } from "@nirvagam/shared";
import { amountInWordsINR } from "@/lib/indian-states";
import { Button } from "@/components/ui/button";

export interface SalesSummaryCardProps {
  invoiceType: InvoiceType;
  isEditingDraft?: boolean;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  isInterState: boolean;
  additionalCharges: number;
  roundOffAmount: number;
  grandTotal: number;
  amountReceived: number;
  balanceDue: number;
  submitting: boolean;
  canSaveDraft: boolean;
  onCreatePrimary: () => void;
  onSaveDraft: () => void;
  onSaveAndPrint: () => void;
  onCancel: () => void;
}

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getPrimaryButtonLabel(
  invoiceType: InvoiceType,
  isEditingDraft?: boolean,
): string {
  if (isEditingDraft) {
    if (invoiceType === InvoiceType.TAX_INVOICE) return "Update & Post Invoice";
    if (invoiceType === InvoiceType.BILL_OF_SUPPLY) return "Update & Post Bill";
    return "Update Document";
  }
  switch (invoiceType) {
    case InvoiceType.TAX_INVOICE:
      return "Create Invoice";
    case InvoiceType.BILL_OF_SUPPLY:
      return "Create Bill of Supply";
    case InvoiceType.QUOTATION:
      return "Create Quotation";
    case InvoiceType.PROFORMA:
      return "Create Proforma Invoice";
    case InvoiceType.SALES_ORDER:
      return "Create Sales Order";
    case InvoiceType.DELIVERY_CHALLAN:
      return "Create Delivery Challan";
    case InvoiceType.CREDIT_NOTE:
      return "Create Credit Note";
    case InvoiceType.DEBIT_NOTE:
      return "Create Debit Note";
    case InvoiceType.SALES_RETURN:
      return "Create Sales Return";
    case InvoiceType.RECURRING_INVOICE:
      return "Save Recurring Template";
    default:
      return "Create Document";
  }
}

export function SalesSummaryCard({
  invoiceType,
  isEditingDraft = false,
  subtotal,
  discountAmount,
  taxableAmount,
  cgstAmount,
  sgstAmount,
  igstAmount,
  isInterState,
  additionalCharges,
  roundOffAmount,
  grandTotal,
  amountReceived,
  balanceDue,
  submitting,
  canSaveDraft,
  onCreatePrimary,
  onSaveDraft,
  onSaveAndPrint,
  onCancel,
}: SalesSummaryCardProps) {
  const valueCls = (val: number) =>
    Math.abs(val) < 0.005
      ? "tabular-nums text-text-tertiary"
      : "tabular-nums font-medium text-text-primary";

  const primaryLabel = getPrimaryButtonLabel(invoiceType, isEditingDraft);

  return (
    <aside className="rounded-xl border border-border bg-surface p-6 shadow-sm font-sans">
      <h2 className="font-heading text-lg font-semibold text-text-primary">
        Summary
      </h2>
      <div className="my-3 border-t border-border" />

      <div className="text-[14px]">
        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary">Subtotal</span>
          <span className={valueCls(subtotal)}>{formatInr(subtotal)}</span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary">Discount</span>
          <span
            className={
              discountAmount > 0.005
                ? "tabular-nums font-medium text-emerald-600 dark:text-emerald-400"
                : "tabular-nums text-text-tertiary"
            }
          >
            {discountAmount > 0.005
              ? `- ${formatInr(discountAmount)}`
              : formatInr(0)}
          </span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary">Taxable amount</span>
          <span className={valueCls(taxableAmount)}>
            {formatInr(taxableAmount)}
          </span>
        </div>

        {isInterState ? (
          <div className="h-[40px] flex items-center justify-between gap-3">
            <span className="text-text-secondary">IGST</span>
            <span className={valueCls(igstAmount)}>{formatInr(igstAmount)}</span>
          </div>
        ) : (
          <>
            <div className="h-[40px] flex items-center justify-between gap-3">
              <span className="text-text-secondary">CGST</span>
              <span className={valueCls(cgstAmount)}>
                {formatInr(cgstAmount)}
              </span>
            </div>
            <div className="h-[40px] flex items-center justify-between gap-3">
              <span className="text-text-secondary">SGST</span>
              <span className={valueCls(sgstAmount)}>
                {formatInr(sgstAmount)}
              </span>
            </div>
          </>
        )}

        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary">Extra charges</span>
          <span className={valueCls(additionalCharges)}>
            {formatInr(additionalCharges)}
          </span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary">Round off</span>
          <span className={valueCls(roundOffAmount)}>
            {roundOffAmount < -0.005
              ? `- ${formatInr(Math.abs(roundOffAmount))}`
              : formatInr(roundOffAmount)}
          </span>
        </div>
      </div>

      <div className="my-3 border-t border-border" />

      <div className="py-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[14px] font-semibold text-text-primary">
            Grand Total
          </span>
          <span className="font-heading text-[28px] sm:text-[32px] font-bold leading-tight tracking-tight tabular-nums text-text-primary">
            {formatInr(grandTotal)}
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-snug text-text-secondary">
          {amountInWordsINR(grandTotal)}
        </p>
      </div>

      <div className="my-3 border-t border-border" />

      <div className="text-[14px]">
        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary">Amount received</span>
          <span className={valueCls(amountReceived)}>
            {formatInr(amountReceived)}
          </span>
        </div>
        <div className="h-[40px] flex items-center justify-between gap-3">
          <span className="text-text-secondary font-medium">Balance due</span>
          <span
            className={
              balanceDue > 0.005
                ? "tabular-nums font-semibold text-amber-600 dark:text-amber-400"
                : "tabular-nums text-text-tertiary"
            }
          >
            {formatInr(balanceDue)}
          </span>
        </div>
      </div>

      <div className="mt-5 space-y-2.5">
        <Button
          type="button"
          variant="primary"
          className="w-full h-[44px] text-[15px] font-medium"
          loading={submitting}
          onClick={onCreatePrimary}
        >
          {primaryLabel}
        </Button>

        {canSaveDraft && (
          <Button
            type="button"
            variant="secondary"
            className="w-full h-[44px] text-[15px] font-medium"
            disabled={submitting}
            onClick={onSaveDraft}
          >
            Save as Draft
          </Button>
        )}

        <Button
          type="button"
          variant="secondary"
          className="w-full h-[44px] text-[15px] font-medium"
          disabled={submitting}
          onClick={onSaveAndPrint}
        >
          Save and Print
        </Button>

        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="w-full h-[40px] rounded-lg text-[15px] font-medium text-text-primary hover:bg-surface-secondary transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </aside>
  );
}
