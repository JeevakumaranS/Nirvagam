"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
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
  requestedAdvance?: number;
  amountReceived: number;
  balanceDue: number;
  submitting: boolean;
  canSaveDraft: boolean;
  primaryDisabled?: boolean;
  primaryButtonLabelOverride?: string;
  saveAndPrintLabelOverride?: string;
  customerCurrentOutstanding?: number;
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
      return "Issue Debit Note";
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
  taxRateLabels: taxRateLabels,
  isInterState,
  pricesIncludeTax,
  items = [],
  additionalCharges,
  charges,
  roundOffAmount,
  grandTotal,
  requestedAdvance = 0,
  amountReceived,
  balanceDue,
  submitting,
  canSaveDraft,
  primaryDisabled = false,
  primaryButtonLabelOverride,
  saveAndPrintLabelOverride,
  customerCurrentOutstanding = 0,
  onCreatePrimary,
  onSaveDraft,
  onSaveAndPrint,
  onCancel,
}: SalesSummaryCardProps) {
  const [isScrollable, setIsScrollable] = useState(true);
  const [gstExpanded, setGstExpanded] = useState(false);
  const [chargesExpanded, setChargesExpanded] = useState(false);
  const summaryCardRef = useRef<HTMLElement>(null);

  const valueCls = (value: number) =>
    Math.abs(value) < 0.005
      ? "font-sans tabular-nums whitespace-nowrap text-text-tertiary"
      : "font-sans tabular-nums whitespace-nowrap font-medium text-text-primary";
  const primaryLabel =
    primaryButtonLabelOverride ||
    getPrimaryButtonLabel(invoiceType, isEditingDraft);
  const isDebitNote = invoiceType === InvoiceType.DEBIT_NOTE;
  const isSalesReturn = invoiceType === InvoiceType.SALES_RETURN;
  const totalTax = isInterState ? igstAmount : cgstAmount + sgstAmount;
  const activeCharges = (charges || []).filter(
    (c) => Number(c.amount || 0) > 0 || (c.name && c.name.trim().length > 0),
  );
  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const chargesGstTotal = round2(
    activeCharges.reduce((sum, c) => sum + Number(c.gstAmount || 0), 0),
  );
  const chargesIgst = isInterState ? chargesGstTotal : 0;
  const chargesCgst = isInterState ? 0 : round2(chargesGstTotal / 2);
  const chargesSgst = isInterState ? 0 : round2(chargesGstTotal - chargesCgst);
  const itemCgstAmount =
    (items || []).length > 0
      ? round2(items.reduce((sum, i) => sum + Number(i.cgstAmount || 0), 0))
      : round2(Math.max(0, cgstAmount - chargesCgst));
  const itemSgstAmount =
    (items || []).length > 0
      ? round2(items.reduce((sum, i) => sum + Number(i.sgstAmount || 0), 0))
      : round2(Math.max(0, sgstAmount - chargesSgst));
  const itemIgstAmount =
    (items || []).length > 0
      ? round2(items.reduce((sum, i) => sum + Number(i.igstAmount || 0), 0))
      : round2(Math.max(0, igstAmount - chargesIgst));
  const itemTotalTax = isInterState
    ? itemIgstAmount
    : round2(itemCgstAmount + itemSgstAmount);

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
        {isDebitNote ? (
          <>
            <div
              className="h-[40px] flex items-center justify-between gap-3"
              data-summary-row="taxable-value"
            >
              <span className="text-text-secondary">Taxable value</span>
              <span className={valueCls(_taxableAmount)}>
                {formatInr(_taxableAmount)}
              </span>
            </div>
            {isInterState ? (
              <div
                className="h-[40px] flex items-center justify-between gap-3"
                data-summary-row="igst"
              >
                <span className="text-text-secondary">IGST</span>
                <span className={valueCls(igstAmount)}>
                  {formatInr(igstAmount)}
                </span>
              </div>
            ) : (
              <>
                <div
                  className="h-[40px] flex items-center justify-between gap-3"
                  data-summary-row="cgst"
                >
                  <span className="text-text-secondary">CGST</span>
                  <span className={valueCls(cgstAmount)}>
                    {formatInr(cgstAmount)}
                  </span>
                </div>
                <div
                  className="h-[40px] flex items-center justify-between gap-3"
                  data-summary-row="sgst"
                >
                  <span className="text-text-secondary">SGST</span>
                  <span className={valueCls(sgstAmount)}>
                    {formatInr(sgstAmount)}
                  </span>
                </div>
              </>
            )}
          </>
        ) : (
          <>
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

            <div>
              <button
                type="button"
                aria-expanded={gstExpanded}
                onClick={() => setGstExpanded((v) => !v)}
                className="h-[40px] w-full flex items-center justify-between gap-3 text-left rounded-md hover:bg-surface-secondary/50 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30"
                data-summary-row="gst"
              >
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-text-secondary">
                  <span>GST</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-text-tertiary transition-transform duration-150 ${
                      gstExpanded ? "rotate-180" : ""
                    }`}
                  />
                </span>
                <span className={valueCls(itemTotalTax)}>{formatInr(itemTotalTax)}</span>
              </button>
              {gstExpanded && (
                <div className="mb-1.5 ml-3 border-l border-border pl-3 space-y-0.5 text-[13px]">
                  {isInterState ? (
                    <div
                      className="h-[30px] flex items-center justify-between gap-3"
                      data-summary-row="igst"
                    >
                      <span className="whitespace-nowrap text-text-secondary">
                        {taxRateLabels?.igst ? `IGST (${taxRateLabels.igst})` : "IGST"}
                      </span>
                      <span className={valueCls(itemIgstAmount)}>{formatInr(itemIgstAmount)}</span>
                    </div>
                  ) : (
                    <>
                      <div
                        className="h-[30px] flex items-center justify-between gap-3"
                        data-summary-row="cgst"
                      >
                        <span className="whitespace-nowrap text-text-secondary">
                          {taxRateLabels?.cgst ? `CGST (${taxRateLabels.cgst})` : "CGST"}
                        </span>
                        <span className={valueCls(itemCgstAmount)}>{formatInr(itemCgstAmount)}</span>
                      </div>
                      <div
                        className="h-[30px] flex items-center justify-between gap-3"
                        data-summary-row="sgst"
                      >
                        <span className="whitespace-nowrap text-text-secondary">
                          {taxRateLabels?.sgst ? `SGST (${taxRateLabels.sgst})` : "SGST"}
                        </span>
                        <span className={valueCls(itemSgstAmount)}>{formatInr(itemSgstAmount)}</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {(activeCharges.length > 0 || additionalCharges > 0.005) && (
              <div>
                <button
                  type="button"
                  aria-expanded={chargesExpanded}
                  disabled={activeCharges.length === 0}
                  onClick={() => {
                    if (activeCharges.length > 0) setChargesExpanded((v) => !v);
                  }}
                  className={`h-[40px] w-full flex items-center justify-between gap-3 text-left rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 ${
                    activeCharges.length > 0
                      ? "hover:bg-surface-secondary/50 cursor-pointer"
                      : "cursor-default"
                  }`}
                  data-summary-row="charges"
                >
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-text-secondary">
                    <span>Freight / extra charges</span>
                    {activeCharges.length > 0 && (
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-text-tertiary transition-transform duration-150 ${
                          chargesExpanded ? "rotate-180" : ""
                        }`}
                      />
                    )}
                  </span>
                  <span className={valueCls(additionalCharges + chargesGstTotal)}>
                    {formatInr(additionalCharges + chargesGstTotal)}
                  </span>
                </button>
                {chargesExpanded && activeCharges.length > 0 && (
                  <div className="mb-1.5 ml-3 border-l border-border pl-3 space-y-0.5 text-[13px]">
                    {activeCharges.map((charge, idx) => {
                      const chargeAmt = Number(charge.amount || 0);
                      const gstSuffix =
                        charge.gstRate && Number(charge.gstRate) > 0
                          ? ` (${charge.gstRate}% GST)`
                          : "";
                      return (
                        <div
                          key={`${charge.name}-${idx}`}
                          className="h-[30px] flex items-center justify-between gap-3"
                          data-summary-row={`charge-${idx}`}
                        >
                          <span
                            className="truncate text-text-secondary"
                            title={`${charge.name || "Extra charge"}${gstSuffix}`}
                          >
                            {charge.name || "Extra charge"}
                            {gstSuffix}
                          </span>
                          <span className={valueCls(chargeAmt)}>{formatInr(chargeAmt)}</span>
                        </div>
                      );
                    })}
                    {chargesGstTotal > 0.005 && (
                      isInterState ? (
                        <div
                          className="h-[30px] flex items-center justify-between gap-3"
                          data-summary-row="charges-igst"
                        >
                          <span className="whitespace-nowrap text-text-secondary">
                            IGST
                          </span>
                          <span className={valueCls(chargesIgst)}>
                            {formatInr(chargesIgst)}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div
                            className="h-[30px] flex items-center justify-between gap-3"
                            data-summary-row="charges-cgst"
                          >
                            <span className="whitespace-nowrap text-text-secondary">
                              CGST
                            </span>
                            <span className={valueCls(chargesCgst)}>
                              {formatInr(chargesCgst)}
                            </span>
                          </div>
                          <div
                            className="h-[30px] flex items-center justify-between gap-3"
                            data-summary-row="charges-sgst"
                          >
                            <span className="whitespace-nowrap text-text-secondary">
                              SGST
                            </span>
                            <span className={valueCls(chargesSgst)}>
                              {formatInr(chargesSgst)}
                            </span>
                          </div>
                        </>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </>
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
            {isSalesReturn ? "Credit Note Value" : "Grand Total"}
          </span>
          <span
            className={`font-sans text-[28px] sm:text-[32px] font-bold leading-tight tracking-tight tabular-nums ${
              Math.abs(grandTotal) < 0.005
                ? "text-text-tertiary"
                : isSalesReturn
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-text-primary"
            }`}
          >
            {isSalesReturn && grandTotal > 0.005
              ? `−${formatInr(grandTotal)}`
              : formatInr(grandTotal)}
          </span>
        </div>
        <p
          title={amountInWordsINR(Math.abs(grandTotal))}
          className="mt-1 text-[13px] leading-snug text-text-secondary"
        >
          {amountInWordsINR(Math.abs(grandTotal))}
        </p>
      </div>

      {isDebitNote && (
        <>
          <div className="my-3 border-t border-border" />
          <div
            className="flex items-center justify-between gap-3 text-[13px]"
            data-summary-row="outstanding-after-debit"
          >
            <span className="text-text-secondary">
              Customer outstanding after this debit note
            </span>
            <span className="font-sans tabular-nums font-semibold text-text-primary whitespace-nowrap">
              {formatInr(round2(customerCurrentOutstanding + grandTotal))}
            </span>
          </div>
        </>
      )}

      {isSalesReturn && (
        <>
          <div className="my-3 border-t border-border" />
          <div
            className="flex items-center justify-between gap-3 text-[13px]"
            data-summary-row="outstanding-after-return"
          >
            <span className="text-text-secondary">
              Net customer balance after return
            </span>
            <span className="font-sans tabular-nums font-semibold text-text-primary whitespace-nowrap">
              {formatInr(round2(customerCurrentOutstanding - grandTotal))}
            </span>
          </div>
        </>
      )}

      {![
        InvoiceType.QUOTATION,
        InvoiceType.ESTIMATE,
        InvoiceType.SALES_ORDER,
        InvoiceType.DELIVERY_CHALLAN,
        InvoiceType.CREDIT_NOTE,
        InvoiceType.DEBIT_NOTE,
        InvoiceType.SALES_RETURN,
      ].includes(invoiceType as InvoiceType) && (
        <>
          <div className="my-3 border-t border-border" />

          {invoiceType === InvoiceType.PROFORMA ? (
            <div className="text-[14px] font-sans">
              <div
                className="h-[40px] flex items-center justify-between gap-3"
                data-summary-row="requested-advance"
              >
                <span className="text-text-secondary">Requested advance</span>
                <span className={valueCls(requestedAdvance)}>
                  {formatInr(requestedAdvance)}
                </span>
              </div>
              <div
                className="h-[40px] flex items-center justify-between gap-3"
                data-summary-row="advance-received"
              >
                <span className="text-text-secondary">Advance received</span>
                <span className={valueCls(amountReceived)}>
                  {formatInr(amountReceived)}
                </span>
              </div>
              <div
                className="h-[40px] flex items-center justify-between gap-3"
                data-summary-row="balance-due"
              >
                <span className="text-text-secondary font-medium">
                  Remaining balance
                </span>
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
          ) : (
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
                <span className="text-text-secondary font-medium">
                  Balance due
                </span>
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
          )}
        </>
      )}

      <div className="mt-5 space-y-2.5">
        <Button
          type="button"
          variant="primary"
          className="w-full h-[44px] text-[15px] font-medium"
          loading={submitting}
          disabled={submitting || primaryDisabled}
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
          disabled={submitting || primaryDisabled}
          onClick={onSaveAndPrint}
        >
          {saveAndPrintLabelOverride || "Save and Print"}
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
