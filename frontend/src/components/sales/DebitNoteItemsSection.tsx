"use client";

import React from "react";
import { AlertTriangle, Plus } from "lucide-react";
import { DebitNoteReasonCode } from "@nirvagam/shared";
import { ALLOWED_GST_RATES } from "@/lib/indian-states";
import { BillChargeRow } from "@/components/shared/DiscountChargesCard";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { DebitNoteReason } from "./sales-doc-config";
import { formatInr } from "./SalesSummaryCard";

export interface DebitPriceIncreaseRow {
  variantId: string;
  name: string;
  sku?: string;
  hsnCode: string;
  unitName: string;
  invoicedQty: number;
  qtyInput: string;
  originalRate: number;
  newRateInput: string;
  gstRate: number;
  isTaxInclusive: boolean;
}

export interface DebitShortfallRow {
  variantId: string;
  name: string;
  sku?: string;
  hsnCode: string;
  unitName: string;
  billedQty: number;
  selected: boolean;
  actualQtyInput: string;
  rate: number;
  gstRate: number;
  isTaxInclusive: boolean;
  availableStock?: number;
}

export interface DebitTaxCorrectionRow {
  variantId: string;
  name: string;
  sku?: string;
  hsnCode: string;
  unitName: string;
  quantity: number;
  rate: number;
  taxableBase: number;
  originalGstRate: number;
  correctedGstRate: number;
  isTaxInclusive: boolean;
}

export interface DebitChargeLine {
  id: string;
  chargeType: string;
  description: string;
  amountInput: string;
  gstRate: number;
}

export interface IncomeAccountOption {
  id: string;
  code: string;
  name: string;
}

interface DebitNoteItemsSectionProps {
  hasOriginalInvoice: boolean;
  reason: DebitNoteReason | "";
  priceIncreaseRows: DebitPriceIncreaseRow[];
  onChangePriceIncreaseRows: (rows: DebitPriceIncreaseRow[]) => void;
  shortfallRows: DebitShortfallRow[];
  onChangeShortfallRows: (rows: DebitShortfallRow[]) => void;
  stockAlreadyMoved: boolean;
  onChangeStockAlreadyMoved: (val: boolean) => void;
  taxCorrectionRows: DebitTaxCorrectionRow[];
  onChangeTaxCorrectionRows: (rows: DebitTaxCorrectionRow[]) => void;
  chargeLines: DebitChargeLine[];
  onChangeChargeLines: (rows: DebitChargeLine[]) => void;
  availableAdditionalCharges?: string[];
  additionalChargesLoading?: boolean;
  additionalChargesError?: string;
  incomeAccounts?: IncomeAccountOption[];
  otherIncomeAccountId: string;
  onChangeOtherIncomeAccountId: (val: string) => void;
  otherTaxable: boolean;
  onChangeOtherTaxable: (val: boolean) => void;
  otherGstRate: number;
  onChangeOtherGstRate: (val: number) => void;
  otherAmountInput: string;
  onChangeOtherAmountInput: (val: string) => void;
  otherRemarks: string;
  onChangeOtherRemarks: (val: string) => void;
  enableInventoryImpact: boolean;
  onChangeEnableInventoryImpact: (val: boolean) => void;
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

export function DebitNoteItemsSection({
  hasOriginalInvoice,
  reason,
  priceIncreaseRows,
  onChangePriceIncreaseRows,
  shortfallRows,
  onChangeShortfallRows,
  stockAlreadyMoved,
  onChangeStockAlreadyMoved,
  taxCorrectionRows,
  onChangeTaxCorrectionRows,
  chargeLines,
  onChangeChargeLines,
  availableAdditionalCharges = [],
  additionalChargesLoading = false,
  additionalChargesError = "",
  incomeAccounts = [],
  otherIncomeAccountId,
  onChangeOtherIncomeAccountId,
  otherTaxable,
  onChangeOtherTaxable,
  otherGstRate,
  onChangeOtherGstRate,
  otherAmountInput,
  onChangeOtherAmountInput,
  otherRemarks,
  onChangeOtherRemarks,
  enableInventoryImpact,
  onChangeEnableInventoryImpact,
  itemsError,
  showErrors,
}: DebitNoteItemsSectionProps) {
  const needsOriginalInvoice =
    reason === DebitNoteReasonCode.PRICE_INCREASE ||
    reason === DebitNoteReasonCode.QUANTITY_SHORTFALL ||
    reason === DebitNoteReasonCode.TAX_RATE_CORRECTION;

  if (!reason || (needsOriginalInvoice && !hasOriginalInvoice)) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface-secondary/20 px-6 py-10 text-center">
        <p className="text-[14px] font-medium text-text-secondary">
          {!reason
            ? "Choose a reason to add debit note items."
            : "Select an original posted tax invoice for this reason."}
        </p>
        {showErrors && itemsError && (
          <p className="mt-2 text-[13px] text-rose-600">{itemsError}</p>
        )}
      </div>
    );
  }

  if (reason === DebitNoteReasonCode.PRICE_INCREASE) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-text-secondary">
          Enter a new rate greater than the old rate. Taxable value = (new rate − old rate) × qty; credits <strong>4010 Sales Revenue</strong> and Output GST.
        </p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[680px] text-left text-[13px]">
            <thead className="bg-surface-secondary text-[11px] uppercase tracking-wide text-text-secondary">
              <tr>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 w-28 text-right">Qty (max)</th>
                <th className="px-3 py-2.5 w-28 text-right">Old Rate</th>
                <th className="px-3 py-2.5 w-32 text-right">New Rate</th>
                <th className="px-3 py-2.5 w-20 text-right">GST %</th>
                <th className="px-3 py-2.5 w-32 text-right">Debit Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {priceIncreaseRows.map((row, idx) => {
                const qty = Number(row.qtyInput || 0);
                const newRate = Number(row.newRateInput || 0);
                const qtyInvalid = qty > row.invoicedQty + 1e-6 || qty < 0;
                const diffPerUnit = Math.max(0, newRate - row.originalRate);
                const debitAmt =
                  !qtyInvalid && qty > 0 && diffPerUnit > 0
                    ? round2(diffPerUnit * qty)
                    : 0;
                return (
                  <tr key={`${row.variantId}-${idx}`} className="bg-surface">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-text-primary">{row.name}</div>
                      <div className="text-[11px] text-text-tertiary">
                        {[row.sku, row.hsnCode ? `HSN ${row.hsnCode}` : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Qty for ${row.name}`}
                        value={row.qtyInput}
                        onChange={(e) => {
                          const val = sanitizeDecimal(e.target.value);
                          onChangePriceIncreaseRows(
                            priceIncreaseRows.map((r, i) =>
                              i === idx ? { ...r, qtyInput: val } : r,
                            ),
                          );
                        }}
                        className={`h-9 w-24 rounded-md border px-2 text-right tabular-nums ${
                          qtyInvalid
                            ? "border-rose-500 bg-rose-50/40 text-rose-700"
                            : "border-border bg-surface text-text-primary"
                        }`}
                      />
                      <div className="mt-0.5 text-[11px] text-text-tertiary">
                        Max {row.invoicedQty} {row.unitName}
                      </div>
                      {qtyInvalid && (
                        <div className="text-[11px] text-rose-600">
                          Max {row.invoicedQty}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {formatInr(row.originalRate)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`New rate for ${row.name}`}
                        value={row.newRateInput}
                        onChange={(e) => {
                          const val = sanitizeDecimal(e.target.value);
                          onChangePriceIncreaseRows(
                            priceIncreaseRows.map((r, i) =>
                              i === idx ? { ...r, newRateInput: val } : r,
                            ),
                          );
                        }}
                        placeholder={row.originalRate.toFixed(2)}
                        className="h-9 w-28 rounded-md border border-border bg-surface px-2 text-right tabular-nums text-text-primary"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {row.gstRate}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-text-primary">
                      {formatInr(debitAmt)}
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

  if (reason === DebitNoteReasonCode.ADDITIONAL_CHARGES) {
    const addChargeDisabled =
      additionalChargesLoading ||
      Boolean(additionalChargesError) ||
      availableAdditionalCharges.length === 0;

    const addChargeLine = () => {
      const defaultName = availableAdditionalCharges[0] || "";
      onChangeChargeLines([
        ...chargeLines,
        {
          id: `dc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          chargeType: defaultName,
          description: defaultName,
          amountInput: "",
          gstRate: 0,
        },
      ]);
    };

    const chargeNotice = additionalChargesError ? (
      <p className="text-[13px] text-rose-600" role="alert">
        Unable to load additional charges: {additionalChargesError}
      </p>
    ) : additionalChargesLoading ? (
      <p className="text-[13px] text-text-tertiary">
        Loading additional charges...
      </p>
    ) : availableAdditionalCharges.length === 0 ? (
      <p className="text-[13px] text-text-tertiary">
        No active additional charges are configured. Add them in Settings &gt;
        Customization.
      </p>
    ) : null;

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-text-primary">
            Extra Charges (Freight, Packing, etc.)
          </h3>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={addChargeLine}
            disabled={addChargeDisabled}
            icon={<Plus className="h-3.5 w-3.5" />}
          >
            Add charge
          </Button>
        </div>

        {chargeNotice}

        {chargeLines.map((line, index) => {
          const updateCharge = (changes: Partial<DebitChargeLine>) =>
            onChangeChargeLines(
              chargeLines.map((item, itemIndex) =>
                itemIndex === index ? { ...item, ...changes } : item,
              ),
            );
          const chargeOptions = [
            ...(line.chargeType &&
            !availableAdditionalCharges.includes(line.chargeType)
              ? [{ value: line.chargeType, label: line.chargeType }]
              : []),
            ...availableAdditionalCharges.map((name) => ({
              value: name,
              label: name,
            })),
          ];
          const typeControl = (
            <SearchableSelect
              id={`debit-charge-type-${index}`}
              aria-label={`Charge type ${index + 1}`}
              value={line.chargeType}
              placeholder="Select charge type..."
              searchPlaceholder="Search additional charges..."
              onChange={(name) =>
                updateCharge({ chargeType: name, description: name })
              }
              options={chargeOptions}
              disabled={addChargeDisabled}
              className="h-[44px] min-h-[44px] w-full rounded-lg text-md"
            />
          );
          const amountControl = (
            <div
              data-charge-amount-wrapper={index}
              className="flex h-[44px] w-full min-w-0 items-center rounded-lg border border-border bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40"
            >
              <span className="shrink-0 pl-3 text-[15px] text-text-secondary">
                ₹
              </span>
              <input
                id={`debit-charge-amount-${index}`}
                aria-label={`Charge amount ${index + 1}`}
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={line.amountInput}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) =>
                  updateCharge({
                    amountInput: sanitizeDecimal(event.target.value),
                  })
                }
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    index === chargeLines.length - 1
                  ) {
                    event.preventDefault();
                    addChargeLine();
                  }
                }}
                className="h-full min-w-0 flex-1 border-0 bg-transparent pl-1 pr-3 text-right font-sans tabular-nums text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-0"
              />
            </div>
          );
          const gstControl = (
            <select
              id={`debit-charge-gst-rate-${index}`}
              aria-label={`GST rate for charge ${index + 1}`}
              value={String(line.gstRate || 0)}
              onChange={(event) =>
                updateCharge({ gstRate: Number(event.target.value) })
              }
              className="h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-md text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              {ALLOWED_GST_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  GST {rate}%
                </option>
              ))}
            </select>
          );

          return (
            <BillChargeRow
              key={line.id}
              typeControl={typeControl}
              amountControl={amountControl}
              gstControl={gstControl}
              onRemove={() =>
                onChangeChargeLines(
                  chargeLines.filter((_, itemIndex) => itemIndex !== index),
                )
              }
              removeLabel={`Remove charge ${index + 1}`}
            />
          );
        })}

        {showErrors && itemsError && (
          <p className="text-[13px] text-rose-600">{itemsError}</p>
        )}
      </div>
    );
  }

  if (reason === DebitNoteReasonCode.QUANTITY_SHORTFALL) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-text-secondary">
          Enter Actual Delivered Qty (&gt; Billed Qty). Taxable value = (actual − billed) × original rate.
        </p>

        <label className="flex items-center gap-2 rounded-lg border border-border bg-surface-secondary/30 px-3 py-2.5 text-[13px] text-text-primary">
          <input
            type="checkbox"
            checked={stockAlreadyMoved}
            onChange={(e) => onChangeStockAlreadyMoved(e.target.checked)}
            className="h-4 w-4 rounded border-border"
          />
          <span>
            Extra units already left stock on delivery (skip COGS &amp; Inventory deduction)
          </span>
        </label>

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[700px] text-left text-[13px]">
            <thead className="bg-surface-secondary text-[11px] uppercase tracking-wide text-text-secondary">
              <tr>
                <th className="px-3 py-2.5 w-10">Select</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 w-24 text-right">Billed Qty</th>
                <th className="px-3 py-2.5 w-32 text-right">Actual Delivered</th>
                <th className="px-3 py-2.5 w-24 text-right">Extra Qty</th>
                <th className="px-3 py-2.5 w-24 text-right">Rate</th>
                <th className="px-3 py-2.5 w-20 text-right">GST %</th>
                <th className="px-3 py-2.5 w-28 text-right">Debit Amt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shortfallRows.map((row, idx) => {
                const actualQty = Number(row.actualQtyInput || 0);
                const extraQty = row.selected
                  ? Math.max(0, round2(actualQty - row.billedQty))
                  : 0;
                const lineAmt = round2(extraQty * row.rate);
                const lowStock =
                  !stockAlreadyMoved &&
                  row.selected &&
                  extraQty > 0 &&
                  row.availableStock !== undefined &&
                  extraQty > row.availableStock;
                return (
                  <tr key={`${row.variantId}-${idx}`} className="bg-surface">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.name}`}
                        checked={row.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          onChangeShortfallRows(
                            shortfallRows.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    selected: checked,
                                    actualQtyInput:
                                      checked && !r.actualQtyInput
                                        ? String(r.billedQty + 1)
                                        : r.actualQtyInput,
                                  }
                                : r,
                            ),
                          );
                        }}
                        className="h-4 w-4 rounded border-border"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-text-primary">{row.name}</div>
                      <div className="text-[11px] text-text-tertiary">
                        {[
                          row.sku,
                          row.availableStock !== undefined
                            ? `Stock: ${row.availableStock}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      {lowStock && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-rose-600">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Insufficient stock ({row.availableStock} on hand)
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {row.billedQty} {row.unitName}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!row.selected}
                        aria-label={`Actual delivered qty for ${row.name}`}
                        value={row.actualQtyInput}
                        onChange={(e) =>
                          onChangeShortfallRows(
                            shortfallRows.map((r, i) =>
                              i === idx
                                ? { ...r, actualQtyInput: sanitizeDecimal(e.target.value) }
                                : r,
                            ),
                          )
                        }
                        placeholder={String(row.billedQty)}
                        className="h-9 w-24 rounded-md border border-border bg-surface px-2 text-right tabular-nums text-text-primary disabled:bg-surface-secondary/50 disabled:text-text-tertiary"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-text-primary">
                      {extraQty}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {formatInr(row.rate)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {row.gstRate}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-text-primary">
                      {formatInr(lineAmt)}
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

  if (reason === DebitNoteReasonCode.TAX_RATE_CORRECTION) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-text-secondary">
          Select New GST % (&gt; Old GST %). Taxable value is unchanged — only the GST difference is debited (4010 Sales Revenue is untouched).
        </p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[660px] text-left text-[13px]">
            <thead className="bg-surface-secondary text-[11px] uppercase tracking-wide text-text-secondary">
              <tr>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 w-32 text-right">Taxable Value</th>
                <th className="px-3 py-2.5 w-28 text-right">Old GST %</th>
                <th className="px-3 py-2.5 w-32 text-right">New GST %</th>
                <th className="px-3 py-2.5 w-32 text-right">Tax Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {taxCorrectionRows.map((row, idx) => {
                const rateDiff = Math.max(0, row.correctedGstRate - row.originalGstRate);
                const taxDiff = round2((row.taxableBase * rateDiff) / 100);
                return (
                  <tr key={`${row.variantId}-${idx}`} className="bg-surface">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-text-primary">{row.name}</div>
                      <div className="text-[11px] text-text-tertiary">
                        {[row.sku, row.hsnCode ? `HSN ${row.hsnCode}` : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {formatInr(row.taxableBase)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {row.originalGstRate}%
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <select
                        aria-label={`New GST % for ${row.name}`}
                        value={row.correctedGstRate}
                        onChange={(e) =>
                          onChangeTaxCorrectionRows(
                            taxCorrectionRows.map((r, i) =>
                              i === idx
                                ? { ...r, correctedGstRate: Number(e.target.value) }
                                : r,
                            ),
                          )
                        }
                        className="h-9 rounded-md border border-border bg-surface px-2 text-right tabular-nums text-text-primary"
                      >
                        {ALLOWED_GST_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}%
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-text-primary">
                      {formatInr(taxDiff)}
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

  // OTHER: mandatory remarks (min 10 chars), Income account picker, Taxable/Non-taxable
  const remarksLen = otherRemarks.trim().length;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="sm:col-span-6">
          <label className="mb-1.5 block text-[13px] font-medium text-text-primary">
            Credit Account (Income accounts only) <span className="text-rose-500">*</span>
          </label>
          <SearchableSelect
            aria-label="Credit Income Account"
            value={otherIncomeAccountId}
            placeholder="Select an income account..."
            searchPlaceholder="Search income accounts..."
            options={incomeAccounts.map((acc) => ({
              value: acc.id,
              label: `${acc.code} — ${acc.name}`,
              group: "Income Accounts",
              keywords: `${acc.code} ${acc.name}`,
            }))}
            onChange={onChangeOtherIncomeAccountId}
            className="h-[44px] min-h-[44px] w-full rounded-lg text-[14px]"
          />
        </div>

        <div className="sm:col-span-3">
          <label className="mb-1.5 block text-[13px] font-medium text-text-primary">
            Amount (₹) <span className="text-rose-500">*</span>
          </label>
          <div className="flex h-[44px] w-full items-center rounded-lg border border-border bg-surface focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40">
            <span className="shrink-0 pl-3 text-[14px] text-text-secondary">₹</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Other Debit Amount"
              value={otherAmountInput}
              onChange={(e) => onChangeOtherAmountInput(sanitizeDecimal(e.target.value))}
              placeholder="0.00"
              className="h-full w-full min-w-0 bg-transparent px-2 text-right text-[14px] tabular-nums text-text-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="sm:col-span-3">
          <label className="mb-1.5 block text-[13px] font-medium text-text-primary">
            Tax Treatment
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onChangeOtherTaxable(false)}
              className={`h-[44px] flex-1 rounded-lg border px-2.5 text-[13px] font-medium ${
                !otherTaxable
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-surface text-text-secondary"
              }`}
            >
              Non-taxable
            </button>
            <button
              type="button"
              onClick={() => onChangeOtherTaxable(true)}
              className={`h-[44px] flex-1 rounded-lg border px-2.5 text-[13px] font-medium ${
                otherTaxable
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-surface text-text-secondary"
              }`}
            >
              Taxable
            </button>
          </div>
        </div>
      </div>

      {otherTaxable && (
        <div className="w-44">
          <label className="mb-1.5 block text-[13px] font-medium text-text-primary">
            GST %
          </label>
          <select
            aria-label="Other GST %"
            value={otherGstRate}
            onChange={(e) => onChangeOtherGstRate(Number(e.target.value))}
            className="h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[14px] tabular-nums text-text-primary"
          >
            {ALLOWED_GST_RATES.map((rate) => (
              <option key={rate} value={rate}>
                GST {rate}%
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-[13px] font-medium text-text-primary">
            Remarks <span className="text-rose-500">*</span> (min 10 characters)
          </label>
          <span
            className={`text-[12px] ${
              remarksLen < 10 ? "text-amber-700" : "text-emerald-700"
            }`}
          >
            {remarksLen} / 10 min
          </span>
        </div>
        <textarea
          rows={2}
          aria-label="Other Debit Note Remarks"
          value={otherRemarks}
          onChange={(e) => onChangeOtherRemarks(e.target.value)}
          placeholder="Explain why this debit note is being issued (at least 10 characters)..."
          className="w-full rounded-lg border border-border bg-surface p-3 text-[14px] text-text-primary placeholder:text-text-tertiary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </div>

      <label className="flex items-center gap-2 text-[13px] text-text-secondary">
        <input
          type="checkbox"
          checked={enableInventoryImpact}
          onChange={(e) => onChangeEnableInventoryImpact(e.target.checked)}
          className="h-4 w-4 rounded border-border"
        />
        <span>Enable inventory deduction (leave unchecked for non-inventory debit)</span>
      </label>

      {showErrors && itemsError && (
        <p className="text-[13px] text-rose-600">{itemsError}</p>
      )}
    </div>
  );
}
