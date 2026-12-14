"use client";

import React, { useState } from "react";
import { Barcode, PackageOpen } from "lucide-react";
import { SalesReturnItemCondition } from "@nirvagam/shared";
import { SALES_RETURN_CONDITION_OPTIONS } from "./sales-doc-config";
import { formatInr } from "./SalesSummaryCard";

export interface SalesReturnLineItem {
  variantId: string;
  name: string;
  sku?: string;
  barcode?: string;
  hsnCode: string;
  unitName: string;
  invoicedQty: number;
  alreadyReturnedQty: number;
  returnQty: number;
  returnQtyInput: string;
  unitPrice: number;
  origDiscount: number;
  discountAmount: number;
  gstRate: number;
  isTaxInclusive: boolean;
  itemCondition: SalesReturnItemCondition;
}

interface SalesReturnItemsSectionProps {
  hasOriginalInvoice: boolean;
  items: SalesReturnLineItem[];
  onChangeItems: (items: SalesReturnLineItem[]) => void;
  itemsError?: string;
  showErrors?: boolean;
}

const sanitizeDecimal = (value: string) => {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join("")}`;
};

const round2 = (n: number) =>
  Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export function SalesReturnItemsSection({
  hasOriginalInvoice,
  items,
  onChangeItems,
  itemsError,
  showErrors,
}: SalesReturnItemsSectionProps) {
  const [scanInput, setScanInput] = useState("");
  const [scanFeedback, setScanFeedback] = useState("");

  if (!hasOriginalInvoice) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-secondary/25 px-6 py-10 text-center">
        <PackageOpen className="mb-2.5 h-9 w-9 text-text-tertiary" />
        <p className="text-[14px] font-medium text-text-secondary">
          Select an original posted invoice in Section 1 to load returnable items.
        </p>
        {showErrors && itemsError && (
          <p className="mt-2 text-[13px] text-rose-600">{itemsError}</p>
        )}
      </div>
    );
  }

  const handleBarcodeMatch = () => {
    const code = scanInput.trim().toLowerCase();
    if (!code) return;
    const idx = items.findIndex(
      (it) =>
        (it.sku && it.sku.toLowerCase() === code) ||
        (it.barcode && it.barcode.toLowerCase() === code),
    );
    if (idx === -1) {
      setScanFeedback("No matching item found on the selected invoice.");
      return;
    }
    const target = items[idx];
    const maxAvail = Math.max(0, target.invoicedQty - target.alreadyReturnedQty);
    if (target.returnQty >= maxAvail) {
      setScanFeedback(
        `Maximum returnable qty (${maxAvail}) already reached for ${target.name}.`,
      );
      return;
    }
    const nextQty = round2(Math.min(maxAvail, target.returnQty + 1));
    const nextDisc =
      target.invoicedQty > 0
        ? round2((target.origDiscount / target.invoicedQty) * nextQty)
        : 0;
    onChangeItems(
      items.map((it, i) =>
        i === idx
          ? {
              ...it,
              returnQty: nextQty,
              returnQtyInput: String(nextQty),
              discountAmount: nextDisc,
            }
          : it,
      ),
    );
    setScanInput("");
    setScanFeedback(`Matched ${target.name}: Return Qty → ${nextQty}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-text-secondary">
          Items come only from the original invoice. Rate, discount, and tax % are locked.
        </p>
        <div className="flex items-center gap-2 sm:w-72">
          <div className="relative flex-1">
            <Barcode className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleBarcodeMatch();
                }
              }}
              placeholder="Scan SKU / barcode on invoice..."
              className="h-9 w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-[13px] text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <button
            type="button"
            onClick={handleBarcodeMatch}
            className="h-9 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-text-primary hover:bg-surface-secondary"
          >
            Match
          </button>
        </div>
      </div>

      {scanFeedback && (
        <p className="text-[12px] text-text-secondary">{scanFeedback}</p>
      )}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[880px] text-left text-[13px]">
          <thead className="bg-surface-secondary text-[11px] uppercase tracking-wide text-text-secondary">
            <tr>
              <th className="px-3 py-2.5">Item</th>
              <th className="px-3 py-2.5 w-20">HSN</th>
              <th className="px-3 py-2.5 w-20 text-right">Invoiced</th>
              <th className="px-3 py-2.5 w-24 text-right">Prev. Ret.</th>
              <th className="px-3 py-2.5 w-28 text-right">Return Qty</th>
              <th className="px-3 py-2.5 w-24 text-right">Rate</th>
              <th className="px-3 py-2.5 w-24 text-right">Discount</th>
              <th className="px-3 py-2.5 w-16 text-right">Tax %</th>
              <th className="px-3 py-2.5 w-32">Condition</th>
              <th className="px-3 py-2.5 w-28 text-right">Line Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((row, idx) => {
              const maxAvail = Math.max(
                0,
                round2(row.invoicedQty - row.alreadyReturnedQty),
              );
              const qtyExceeded = row.returnQty > maxAvail + 1e-6;
              const gross = row.returnQty * row.unitPrice - row.discountAmount;
              const lineTotal = row.isTaxInclusive
                ? round2(Math.max(0, gross))
                : round2(Math.max(0, gross) * (1 + row.gstRate / 100));

              return (
                <tr key={`${row.variantId}-${idx}`} className="bg-surface">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-text-primary">{row.name}</div>
                    {row.sku && (
                      <div className="text-[11px] text-text-tertiary">{row.sku}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-text-secondary">
                    {row.hsnCode || "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                    {row.invoicedQty} {row.unitName}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                    {row.alreadyReturnedQty}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Return qty for ${row.name}`}
                      value={row.returnQtyInput}
                      onChange={(e) => {
                        const raw = sanitizeDecimal(e.target.value);
                        const num = Number(raw || 0);
                        const propDisc =
                          row.invoicedQty > 0
                            ? round2((row.origDiscount / row.invoicedQty) * num)
                            : 0;
                        onChangeItems(
                          items.map((it, i) =>
                            i === idx
                              ? {
                                  ...it,
                                  returnQtyInput: raw,
                                  returnQty: Number.isFinite(num) ? num : 0,
                                  discountAmount: propDisc,
                                }
                              : it,
                          ),
                        );
                      }}
                      className={`h-9 w-24 rounded-md border px-2 text-right tabular-nums ${
                        qtyExceeded
                          ? "border-rose-500 bg-rose-50/40 text-rose-700"
                          : "border-border bg-surface text-text-primary"
                      }`}
                    />
                    <div className="mt-0.5 text-[11px] text-text-tertiary">
                      Max {maxAvail}
                    </div>
                    {qtyExceeded && (
                      <div className="text-[11px] text-rose-600">
                        Exceeds {maxAvail}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                    {formatInr(row.unitPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                    {formatInr(row.discountAmount)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                    {row.gstRate}%
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      aria-label={`Condition for ${row.name}`}
                      value={row.itemCondition}
                      onChange={(e) =>
                        onChangeItems(
                          items.map((it, i) =>
                            i === idx
                              ? {
                                  ...it,
                                  itemCondition: e.target
                                    .value as SalesReturnItemCondition,
                                }
                              : it,
                          ),
                        )
                      }
                      className="h-9 w-full rounded-md border border-border bg-surface px-2 text-[13px] text-text-primary"
                    >
                      {SALES_RETURN_CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-text-primary">
                    {formatInr(lineTotal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {showErrors && itemsError && (
        <p className="text-[13px] text-rose-600">{itemsError}</p>
      )}
    </div>
  );
}
