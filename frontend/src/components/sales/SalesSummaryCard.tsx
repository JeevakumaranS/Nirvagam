"use client";

import React, { useEffect, useRef, useState } from "react";
import { InvoiceType } from "@nirvagam/shared";
import { amountInWordsINR } from "@/lib/indian-states";
import { Button } from "@/components/ui/button";
import { TaxBreakdownRow } from "./sales-tax-breakdown";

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

function SummaryBreakdownTable({
  id,
  labelHeader,
  amountHeader,
  rows,
  isInterState,
  totalLabel,
}: {
  id: string;
  labelHeader: string;
  amountHeader: string;
  rows: TaxBreakdownRow[];
  isInterState: boolean;
  totalLabel: string;
}) {
  const totalTaxable = rows.reduce((sum, row) => sum + row.taxableAmount, 0);
  const totalCgst = rows.reduce((sum, row) => sum + row.cgstAmount, 0);
  const totalSgst = rows.reduce((sum, row) => sum + row.sgstAmount, 0);
  const totalIgst = rows.reduce((sum, row) => sum + row.igstAmount, 0);
  const totalAmount = rows.reduce((sum, row) => sum + row.totalAmount, 0);

  return (
    <div id={id} className="overflow-x-auto text-[12px] text-text-secondary">
      <table className="w-full min-w-[620px] border-collapse text-[11px]">
        <thead>
          <tr className="border-y border-border text-text-tertiary">
            <th className="px-2 py-1.5 text-left font-medium">{labelHeader}</th>
            <th className="px-2 py-1.5 text-right font-medium">{amountHeader}</th>
            <th className="px-2 py-1.5 text-right font-medium">GST %</th>
            {isInterState ? (
              <th className="px-2 py-1.5 text-right font-medium">IGST % / Amt</th>
            ) : (
              <>
                <th className="px-2 py-1.5 text-right font-medium">CGST % / Amt</th>
                <th className="px-2 py-1.5 text-right font-medium">SGST % / Amt</th>
              </>
            )}
            <th className="px-2 py-1.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border/70">
              <td className="px-2 py-1.5 font-medium text-text-primary">{row.label}</td>
              <td className="px-2 py-1.5 text-right font-mono">{formatInr(row.taxableAmount)}</td>
              <td className="px-2 py-1.5 text-right font-mono">{row.gstRate.toFixed(2)}%</td>
              {isInterState ? (
                <td className="px-2 py-1.5 text-right font-mono">
                  {row.igstRate.toFixed(2)}% / {formatInr(row.igstAmount)}
                </td>
              ) : (
                <>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {row.cgstRate.toFixed(2)}% / {formatInr(row.cgstAmount)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {row.sgstRate.toFixed(2)}% / {formatInr(row.sgstAmount)}
                  </td>
                </>
              )}
              <td className="px-2 py-1.5 text-right font-mono font-medium">
                {formatInr(row.totalAmount)}
              </td>
            </tr>
          ))}
          {rows.length > 1 && (
            <tr className="border-t border-border font-semibold text-text-primary">
              <td className="px-2 py-1.5">{totalLabel}</td>
              <td className="px-2 py-1.5 text-right font-mono">{formatInr(totalTaxable)}</td>
              <td className="px-2 py-1.5" />
              {isInterState ? (
                <td className="px-2 py-1.5 text-right font-mono">{formatInr(totalIgst)}</td>
              ) : (
                <>
                  <td className="px-2 py-1.5 text-right font-mono">{formatInr(totalCgst)}</td>
                  <td className="px-2 py-1.5 text-right font-mono">{formatInr(totalSgst)}</td>
                </>
              )}
              <td className="px-2 py-1.5 text-right font-mono">{formatInr(totalAmount)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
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
  items = [],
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
  const [isScrollable, setIsScrollable] = useState(true);
  const summaryCardRef = useRef<HTMLElement>(null);

  const valueCls = (value: number) =>
    Math.abs(value) < 0.005
      ? "font-sans tabular-nums text-text-tertiary"
      : "font-sans tabular-nums font-medium text-text-primary";
  const primaryLabel = getPrimaryButtonLabel(invoiceType, isEditingDraft);
  const totalTax = isInterState ? igstAmount : cgstAmount + sgstAmount;
  const itemRows: TaxBreakdownRow[] = items.map((item, index) => ({
    id: `${item.id || item.name || "item"}-${index}`,
    label: item.name || "Item",
    taxableAmount: Number(item.taxableValue || 0),
    gstRate: Number(item.gstRate || 0),
    cgstRate: Number(item.cgstRate || 0),
    cgstAmount: Number(item.cgstAmount || 0),
    sgstRate: Number(item.sgstRate || 0),
    sgstAmount: Number(item.sgstAmount || 0),
    igstRate: Number(item.igstRate || 0),
    igstAmount: Number(item.igstAmount || 0),
    totalAmount: Number(item.totalAmount || 0),
  }));
  const hasItems = itemRows.length > 0;
  const activeCharges = charges.filter(
    (charge) =>
      Number(charge.amount || 0) > 0 || Boolean(charge.name.trim()),
  );
  const chargeRows: TaxBreakdownRow[] = activeCharges.map((charge, index) => {
    const amount = Number(charge.amount || 0);
    const rate = Number(charge.gstRate || 0);
    const tax = Number(charge.gstAmount || 0);
    const halfRate = rate / 2;
    const cgst = isInterState ? 0 : Number((tax / 2).toFixed(2));
    const sgst = isInterState ? 0 : Number((tax - cgst).toFixed(2));
    const label = charge.name || "Extra charge";
    return {
      id: `${label}-${index}`,
      label,
      taxableAmount: amount,
      gstRate: rate,
      cgstRate: isInterState ? 0 : halfRate,
      cgstAmount: cgst,
      sgstRate: isInterState ? 0 : halfRate,
      sgstAmount: sgst,
      igstRate: isInterState ? rate : 0,
      igstAmount: isInterState ? tax : 0,
      totalAmount: amount + tax,
    };
  });
  const hasCharges = chargeRows.length > 0;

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

        {hasItems ? (
          <div data-summary-section="gst">
            <div
              className="min-h-[40px] flex items-center justify-between gap-3"
              data-summary-row="gst"
            >
              <span className="font-medium text-text-secondary">GST</span>
              <span className={valueCls(totalTax)}>{formatInr(totalTax)}</span>
            </div>
            <SummaryBreakdownTable
              id="sales-summary-items-breakdown"
              labelHeader="Item"
              amountHeader="Taxable"
              rows={itemRows}
              isInterState={isInterState}
              totalLabel="Total Items"
            />
          </div>
        ) : (
          <div
            className="h-[40px] flex items-center justify-between gap-3"
            data-summary-row="gst"
          >
            <span className="text-text-secondary">GST</span>
            <span className={valueCls(totalTax)}>{formatInr(totalTax)}</span>
          </div>
        )}

        {hasCharges ? (
          <div data-summary-section="charges">
            <div className="min-h-[40px] flex items-center justify-between gap-3" data-summary-row="charges">
              <span className="font-medium text-text-secondary">Freight / extra charges</span>
              <span className={valueCls(additionalCharges)}>{formatInr(additionalCharges)}</span>
            </div>
            <SummaryBreakdownTable
              id="sales-summary-charges-breakdown"
              labelHeader="Charge"
              amountHeader="Amount"
              rows={chargeRows}
              isInterState={isInterState}
              totalLabel="Total Charges"
            />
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
