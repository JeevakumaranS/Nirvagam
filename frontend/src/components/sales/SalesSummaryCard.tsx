"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Info } from "lucide-react";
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
  taxRateLabels?: {
    cgst?: string;
    sgst?: string;
    igst?: string;
  };
  isInterState: boolean;
  pricesIncludeTax: boolean;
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
  taxableAmount,
  cgstAmount,
  sgstAmount,
  igstAmount,
  taxRateLabels,
  isInterState,
  pricesIncludeTax,
  additionalCharges,
  charges,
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
  const [gstExpanded, setGstExpanded] = useState(false);
  const [chargesExpanded, setChargesExpanded] = useState(false);
  const [isScrollable, setIsScrollable] = useState(true);
  const summaryCardRef = useRef<HTMLElement>(null);

  const valueCls = (value: number) =>
    Math.abs(value) < 0.005
      ? "font-sans tabular-nums text-text-tertiary"
      : "font-sans tabular-nums font-medium text-text-primary";
  const primaryLabel = getPrimaryButtonLabel(invoiceType, isEditingDraft);
  const cgstLabel = taxRateLabels?.cgst
    ? `CGST (${taxRateLabels.cgst})`
    : "CGST";
  const sgstLabel = taxRateLabels?.sgst
    ? `SGST (${taxRateLabels.sgst})`
    : "SGST";
  const igstLabel = taxRateLabels?.igst
    ? `IGST (${taxRateLabels.igst})`
    : "IGST";
  const totalTax = isInterState ? igstAmount : cgstAmount + sgstAmount;
  const hasTax = Number(totalTax.toFixed(2)) > 0;
  const activeCharges = charges.filter(
    (charge) =>
      Number(charge.amount || 0) > 0 || Boolean(charge.name.trim()),
  );
  const hasCharges = activeCharges.length > 0;

  useEffect(() => {
    if (!hasTax) setGstExpanded(false);
  }, [hasTax]);

  useEffect(() => {
    if (!hasCharges) setChargesExpanded(false);
  }, [hasCharges]);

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
      className={`rounded-xl border border-border bg-surface p-6 shadow-sm font-sans lg:sticky lg:top-4 lg:self-start max-h-[calc(100vh-32px)] ${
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

        {hasTax ? (
          <div data-summary-section="gst">
            <button
              type="button"
              aria-expanded={gstExpanded}
              aria-controls="sales-summary-gst-breakdown"
              data-summary-row="gst"
              id="sales-summary-gst-row"
              onClick={() => setGstExpanded((expanded) => !expanded)}
              className="h-[40px] w-full p-0 flex items-center justify-between gap-3 text-left"
            >
              <span className="inline-flex items-center gap-1.5 text-text-secondary">
                <span>GST</span>
                <span
                  title="Goods and Services Tax calculated on your items"
                  className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0"
                >
                  <Info className="h-3.5 w-3.5 text-text-tertiary" />
                </span>
                <span className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0">
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-text-tertiary transition-transform duration-200 ${
                      gstExpanded ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </span>
              <span className={valueCls(totalTax)}>{formatInr(totalTax)}</span>
            </button>
            <div
              id="sales-summary-gst-breakdown"
              aria-labelledby="sales-summary-gst-row"
              className={
                gstExpanded
                  ? "pl-4 text-[13px] text-text-secondary"
                  : "hidden"
              }
            >
              <div className="h-[32px] flex items-center justify-between">
                <span>Taxable amount</span>
                <span className="font-sans tabular-nums">
                  {formatInr(taxableAmount)}
                </span>
              </div>
              {isInterState ? (
                <div className="h-[32px] flex items-center justify-between">
                  <span>{igstLabel}</span>
                  <span className="font-sans tabular-nums">
                    {formatInr(igstAmount)}
                  </span>
                </div>
              ) : (
                <>
                  <div className="h-[32px] flex items-center justify-between">
                    <span>{cgstLabel}</span>
                    <span className="font-sans tabular-nums">
                      {formatInr(cgstAmount)}
                    </span>
                  </div>
                  <div className="h-[32px] flex items-center justify-between">
                    <span>{sgstLabel}</span>
                    <span className="font-sans tabular-nums">
                      {formatInr(sgstAmount)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div
            className="h-[40px] flex items-center justify-between gap-3"
            data-summary-row="gst"
          >
            <span className="inline-flex items-center gap-1.5 text-text-secondary">
              <span>GST</span>
              <span
                title="Goods and Services Tax calculated on your items"
                className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0"
              >
                <Info className="h-3.5 w-3.5 text-text-tertiary" />
              </span>
            </span>
            <span className={valueCls(totalTax)}>{formatInr(totalTax)}</span>
          </div>
        )}

        {hasCharges ? (
          <div data-summary-section="charges">
            <button
              type="button"
              aria-expanded={chargesExpanded}
              aria-controls="sales-summary-charges-breakdown"
              data-summary-row="charges"
              id="sales-summary-charges-row"
              onClick={() => setChargesExpanded((expanded) => !expanded)}
              className="h-[40px] w-full p-0 flex items-center justify-between gap-3 text-left"
            >
              <span className="inline-flex items-center gap-1.5 text-text-secondary">
                <span>Extra charges</span>
                <span className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0">
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-text-tertiary transition-transform duration-200 ${
                      chargesExpanded ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </span>
              <span className={valueCls(additionalCharges)}>
                {formatInr(additionalCharges)}
              </span>
            </button>
            <div
              id="sales-summary-charges-breakdown"
              aria-labelledby="sales-summary-charges-row"
              className={
                chargesExpanded
                  ? "pl-4 text-[13px] text-text-secondary"
                  : "hidden"
              }
            >
              {activeCharges.map((charge, index) => (
                <div
                  key={`${charge.name}-${index}`}
                  className="h-[32px] flex items-center justify-between gap-2"
                >
                  <span className="min-w-0 truncate">
                    {charge.name || "Extra charge"}
                    {Number(charge.gstRate || 0) > 0 && (
                      <span className="ml-1 text-text-tertiary">(GST {charge.gstRate}%)</span>
                    )}
                  </span>
                  <span className="shrink-0 text-right font-sans tabular-nums">
                    <span className="block">{formatInr(Number(charge.amount || 0))}</span>
                    {Number(charge.gstAmount || 0) > 0 && (
                      <span className="block text-[11px] text-text-tertiary">
                        + {formatInr(Number(charge.gstAmount || 0))} GST
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            className="h-[40px] flex items-center justify-between gap-3"
            data-summary-row="charges"
          >
            <span className="text-text-secondary">Extra charges</span>
            <span className={valueCls(0)}>{formatInr(0)}</span>
          </div>
        )}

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
