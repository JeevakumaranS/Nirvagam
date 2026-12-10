"use client";

import React, { useEffect, useRef, useState } from "react";
import { InvoiceType } from "@nirvagam/shared";
import { amountInWordsINR } from "@/lib/indian-states";
import { Button } from "@/components/ui/button";

export interface SalesSummaryItem {
  id?: string;
  name: string;
  taxableValue: number;
  gstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalAmount: number;
}

export interface SalesSummaryCardProps {
  invoiceType: InvoiceType;
  isEditingDraft?: boolean;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxRateLabels?: {
    cgst?: string;
    sgst?: string;
    igst?: string;
  };
  isInterState: boolean;
  pricesIncludeTax: boolean;
  items?: SalesSummaryItem[];
  additionalCharges: number;
  charges: Array<{ name: string; amount: string; gstRate?: number; gstAmount?: number }>;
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

export function getPrimaryButtonLabel(
  invoiceType: InvoiceType,
  isEditingDraft?: boolean,
): string {
  if (isEditingDraft) {
    if (invoiceType === InvoiceType.TAX_INVOICE) return "Update Tax Invoice";
    if (invoiceType === InvoiceType.BILL_OF_SUPPLY) return "Update Bill of Supply";
    return "Update Document";
  }
  switch (invoiceType) {
    case InvoiceType.TAX_INVOICE:
      return "Create Tax Invoice";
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
      return "Save Recurring Invoice";
    default:
      return "Create Document";
  }
}

export function SalesSummaryCard({
  invoiceType,
  isEditingDraft = false,
  subtotal,
  discountAmount,
  taxableAmount: _taxableAmount,
  cgstAmount,
  sgstAmount,
  igstAmount,
  taxRateLabels: _taxRateLabels,
  isInterState,
  pricesIncludeTax,
  items: _items = [],
  additionalCharges,
  charges: _charges,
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
  const [isScrollable, setIsScrollable] = useState(true);
  const summaryCardRef = useRef<HTMLElement>(null);

  const valueCls = (value: number) =>
    Math.abs(value) < 0.005
      ? "font-sans tabular-nums whitespace-nowrap text-text-tertiary"
      : "font-sans tabular-nums whitespace-nowrap font-medium text-text-primary";
  const primaryLabel = getPrimaryButtonLabel(invoiceType, isEditingDraft);
  const totalTax = isInterState ? igstAmount : cgstAmount + sgstAmount;

  useEffect(() => {
    const card = summaryCardRef.current;
    if (!card) return;

    const updateScrollable = () => {
      setIsScrollable(card.scrollHeight > card.clientHeight + 1);
    };
    const resizeObserver = new ResizeObserver(updateScrollable);
    const mutationObserver = new MutationObserver(updateScrollable);
    resizeObserver.observe(card);
    mutationObserver.observe(card, {
      attributes: true,
      attributeFilter: ["class"],
      characterData: true,
      childList: true,
      subtree: true,
    });
    window.addEventListener("resize", updateScrollable);
    updateScrollable();

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", updateScrollable);
    };
  }, []);

  return (
    <aside
      ref={summaryCardRef}
      className={`rounded-xl border border-border bg-surface p-6 shadow-sm font-sans lg:sticky lg:top-4 lg:self-start max-h-[calc(100vh-32px)] overflow-x-hidden ${
        isScrollable ? "overflow-y-auto" : "overflow-y-hidden"
      }`}
      data-scrollable={isScrollable}
    >
      <h2 className="font-heading text-lg font-semibold text-text-primary">
        Summary
      </h2>
      <div className="my-3 border-t border-border" />

      <div className="text-[14px] font-sans" data-summary-rows>
        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="subtotal"
        >
          <span className="text-text-secondary">
            {pricesIncludeTax ? "Subtotal (incl. GST)" : "Subtotal"}
          </span>
          <span className={valueCls(subtotal)}>{formatInr(subtotal)}</span>
        </div>

        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="discount"
        >
          <span className="text-text-secondary">Discount</span>
          <span
            className={
              discountAmount > 0.005
                ? "font-sans tabular-nums font-medium text-emerald-600 dark:text-emerald-400"
                : "font-sans tabular-nums text-text-tertiary"
            }
          >
            {discountAmount > 0.005
              ? `−${formatInr(discountAmount)}`
              : formatInr(0)}
          </span>
        </div>

        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="gst"
        >
          <span className="whitespace-nowrap text-text-secondary">GST</span>
          <span className={valueCls(totalTax)}>{formatInr(totalTax)}</span>
        </div>

        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="charges"
        >
          <span className="whitespace-nowrap text-text-secondary">
            Freight / extra charges
          </span>
          <span className={valueCls(additionalCharges)}>
            {formatInr(additionalCharges)}
          </span>
        </div>

        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="rounding"
        >
          <span className="text-text-secondary">Round off</span>
          <span className={valueCls(roundOffAmount)}>
            {roundOffAmount < -0.005
              ? `−${formatInr(Math.abs(roundOffAmount))}`
              : formatInr(roundOffAmount)}
          </span>
        </div>
      </div>

      <div className="my-3 border-t border-border" />

      <div>
        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="grand-total"
        >
          <span className="text-[14px] font-semibold text-text-primary">
            Grand Total
          </span>
          <span
            className={`font-sans text-[28px] sm:text-[32px] font-bold leading-tight tracking-tight tabular-nums ${
              Math.abs(grandTotal) < 0.005
                ? "text-text-tertiary"
                : "text-text-primary"
            }`}
          >
            {formatInr(grandTotal)}
          </span>
        </div>
        <p
          title={amountInWordsINR(grandTotal)}
          className="mt-1 text-[13px] leading-snug text-text-secondary"
        >
          {amountInWordsINR(grandTotal)}
        </p>
      </div>

      <div className="my-3 border-t border-border" />

      <div className="text-[14px] font-sans">
        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="amount-received"
        >
          <span className="text-text-secondary">Amount received</span>
          <span className={valueCls(amountReceived)}>
            {formatInr(amountReceived)}
          </span>
        </div>
        <div
          className="h-[40px] flex items-center justify-between gap-3"
          data-summary-row="balance-due"
        >
          <span className="text-text-secondary font-medium">Balance due</span>
          <span
            className={
              balanceDue > 0.005
                ? "font-sans tabular-nums font-semibold text-amber-600 dark:text-amber-400"
                : "font-sans tabular-nums text-text-tertiary"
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

        <div
          className={canSaveDraft ? "" : "invisible"}
          aria-hidden={!canSaveDraft}
        >
          <Button
            type="button"
            variant="secondary"
            className="w-full h-[44px] text-[15px] font-medium"
            disabled={submitting || !canSaveDraft}
            onClick={onSaveDraft}
          >
            Save as Draft
          </Button>
        </div>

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
