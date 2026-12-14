"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { formatInr } from "@/components/sales/SalesSummaryCard";

const PDN_REASONS = [
  "Purchase Return",
  "Damaged Goods",
  "Defective Product",
  "Excess Billing",
  "Purchase Price Difference",
  "Other",
];

const SETTLEMENT_OPTIONS = [
  { value: "ADJUST_OUTSTANDING", label: "Adjust Against Supplier Payable" },
  { value: "CASH_REFUND", label: "Cash Refund Received" },
  { value: "BANK_REFUND", label: "Bank Refund Received" },
  { value: "CREDIT_BALANCE", label: "Maintain Supplier Credit Balance" },
];

const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);
const INPUT_CLS =
  "h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[15px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40";

interface ReturnLine {
  invoiceItemId?: string;
  variantId?: string;
  itemName: string;
  sku: string;
  hsnCode: string;
  unit: string;
  originalQty: number;
  previouslyReturnedQty: number;
  availableReturnQty: number;
  returnQtyInput: string;
  unitRate: number;
  discountAmount: number;
  taxRate: number;
}

export function PurchaseDebitNoteForm({ initialInvoiceId }: { initialInvoiceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const [invoices, setInvoices] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);

  const [purchaseInvoiceId, setPurchaseInvoiceId] = useState(initialInvoiceId || "");
  const [summary, setSummary] = useState<any | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [returnDate, setReturnDate] = useState(todayIso());
  const [reasonCode, setReasonCode] = useState("Purchase Return");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [gstAdjustmentEligible, setGstAdjustmentEligible] = useState(true);

  const [physicalReturn, setPhysicalReturn] = useState(true);
  const [returnWarehouseId, setReturnWarehouseId] = useState("");
  const [dispatchDate, setDispatchDate] = useState(todayIso());
  const [transporterDetails, setTransporterDetails] = useState("");

  const [settlementMethod, setSettlementMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [settlementAccountId, setSettlementAccountId] = useState("");
  const [settlementReference, setSettlementReference] = useState("");
  const [settlementAmountInput, setSettlementAmountInput] = useState("");
  const [allocateToInvoiceId, setAllocateToInvoiceId] = useState("");

  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      apiFetch<any>("/purchases/invoices?limit=200"),
      apiFetch<any>("/businesses/branches"),
      apiFetch<any>("/accounting/accounts"),
    ])
      .then(([invRes, branchRes, accRes]) => {
        const invList = Array.isArray(invRes) ? invRes : invRes?.data || [];
        setInvoices(
          invList.filter((i: any) =>
            ["APPROVED", "PARTIALLY_PAID", "PAID"].includes(i.status),
          ),
        );
        const branchList = Array.isArray(branchRes) ? branchRes : branchRes?.data || [];
        setBranches(branchList);
        if (branchList[0]?.id) setReturnWarehouseId(branchList[0].id);

        const accList = Array.isArray(accRes) ? accRes : accRes?.data || [];
        setAccounts(accList);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!purchaseInvoiceId) {
      setSummary(null);
      setLines([]);
      return;
    }
    setLoadingSummary(true);
    setError("");
    apiFetch<any>(`/purchases/invoices/${purchaseInvoiceId}/adjustment-summary`)
      .then((res) => {
        setSummary(res);
        setAllocateToInvoiceId(res?.originalInvoice?.id || purchaseInvoiceId);
        if (res?.originalInvoice?.branchId) {
          setReturnWarehouseId(res.originalInvoice.branchId);
        }
        const mapped: ReturnLine[] = (res?.lines || []).map((l: any) => ({
          invoiceItemId: l.id,
          variantId: l.variantId,
          itemName: l.itemName || "Item",
          sku: l.sku || "",
          hsnCode: l.hsnCode || "",
          unit: l.unit || "PCS",
          originalQty: Number(l.originalQty || 0),
          previouslyReturnedQty: Number(l.previouslyReturnedQty || 0),
          availableReturnQty: Number(l.availableReturnQty || 0),
          returnQtyInput: "",
          unitRate: Number(l.unitRate || 0),
          discountAmount: Number(l.discountAmount || 0),
          taxRate: Number(l.taxRate || 0),
        }));
        setLines(mapped);
      })
      .catch((err: any) => {
        setError(err?.message || "Failed to load purchase invoice details.");
      })
      .finally(() => setLoadingSummary(false));
  }, [purchaseInvoiceId]);

  const isInterState = Boolean(summary?.originalInvoice?.isInterState);

  const lineCalcs = useMemo(() => {
    return lines.map((line) => {
      const qty = Math.max(0, Number(line.returnQtyInput) || 0);
      const ratio = line.originalQty > 0 ? qty / line.originalQty : 0;
      const disc = round2(line.discountAmount * ratio);
      const gross = round2(qty * line.unitRate);
      const taxable = round2(Math.max(0, gross - disc));
      const taxPct = gstAdjustmentEligible ? line.taxRate : 0;
      const totalTax = round2((taxable * taxPct) / 100);
      const cgst = isInterState ? 0 : round2(totalTax / 2);
      const sgst = isInterState ? 0 : round2(totalTax - cgst);
      const igst = isInterState ? totalTax : 0;
      const total = round2(taxable + cgst + sgst + igst);
      return { qty, disc, taxable, cgst, sgst, igst, total };
    });
  }, [lines, gstAdjustmentEligible, isInterState]);

  const totals = useMemo(() => {
    const taxable = round2(lineCalcs.reduce((s, c) => s + c.taxable, 0));
    const discount = round2(lineCalcs.reduce((s, c) => s + c.disc, 0));
    const cgst = round2(lineCalcs.reduce((s, c) => s + c.cgst, 0));
    const sgst = round2(lineCalcs.reduce((s, c) => s + c.sgst, 0));
    const igst = round2(lineCalcs.reduce((s, c) => s + c.igst, 0));
    const total = round2(taxable + cgst + sgst + igst);
    const settled =
      settlementAmountInput !== "" ? round2(Number(settlementAmountInput) || 0) : total;
    return {
      taxable,
      discount,
      cgst,
      sgst,
      igst,
      total,
      settled: Math.min(total, Math.max(0, settled)),
      remaining: round2(Math.max(0, total - Math.min(total, Math.max(0, settled)))),
    };
  }, [lineCalcs, settlementAmountInput]);

  const invoiceOptions = useMemo(
    () =>
      invoices.map((inv) => ({
        value: inv.id,
        label: `${inv.invoiceNumber}${inv.supplierBillNumber ? ` (${inv.supplierBillNumber})` : ""}`,
        sublabel: `${inv.supplier?.name || "Supplier"} · ${formatInr(inv.grandTotal)}`,
      })),
    [invoices],
  );

  const cashBankAccounts = useMemo(
    () =>
      accounts.filter((a) => {
        const name = String(a.name || "").toLowerCase();
        const code = String(a.code || "");
        return (
          a.type === "ASSET" &&
          (code === "1000" ||
            code === "1010" ||
            name.includes("cash") ||
            name.includes("bank"))
        );
      }),
    [accounts],
  );

  const handleSubmit = async (postImmediately: boolean) => {
    setError("");
    if (!purchaseInvoiceId) {
      setError("Select an original posted purchase invoice.");
      return;
    }

    const activeItems: any[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const c = lineCalcs[i];
      if (c.qty <= 0) continue;
      if (c.qty > l.availableReturnQty + 0.0001) {
        setError(`Return quantity for ${l.itemName} exceeds available ${l.availableReturnQty}.`);
        return;
      }
      activeItems.push({
        invoiceItemId: l.invoiceItemId,
        variantId: l.variantId,
        itemName: l.itemName,
        unit: l.unit,
        hsnCode: l.hsnCode || undefined,
        quantity: c.qty,
        unitRate: l.unitRate,
        discountAmount: c.disc,
        taxRate: l.taxRate,
      });
    }

    if (activeItems.length === 0) {
      setError("Enter return quantity for at least one line item.");
      return;
    }

    if (physicalReturn && !returnWarehouseId) {
      setError("Select a source warehouse/branch for physical return.");
      return;
    }

    if (
      postImmediately &&
      (settlementMethod === "CASH_REFUND" || settlementMethod === "BANK_REFUND") &&
      totals.settled > 0 &&
      !settlementAccountId
    ) {
      setError("Select a cash/bank account for the supplier refund.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiFetch<any>("/purchases/debit-notes", {
        method: "POST",
        body: JSON.stringify({
          purchaseInvoiceId,
          returnDate,
          reasonCode,
          referenceNumber: referenceNumber.trim() || undefined,
          remarks: remarks.trim() || undefined,
          physicalReturn,
          returnWarehouseId: physicalReturn ? returnWarehouseId : undefined,
          dispatchDate: physicalReturn ? dispatchDate : undefined,
          transporterDetails: physicalReturn ? transporterDetails.trim() || undefined : undefined,
          gstAdjustmentEligible,
          postImmediately,
          items: activeItems,
        }),
      });

      if (postImmediately && totals.settled > 0 && created?.id) {
        await apiFetch(`/purchases/debit-notes/${created.id}/settle`, {
          method: "POST",
          body: JSON.stringify({
            settlementMethod,
            amount: totals.settled,
            allocateToInvoiceId:
              settlementMethod === "ADJUST_OUTSTANDING"
                ? allocateToInvoiceId || purchaseInvoiceId
                : undefined,
            accountId:
              settlementMethod === "CASH_REFUND" || settlementMethod === "BANK_REFUND"
                ? settlementAccountId || undefined
                : undefined,
            reference: settlementReference.trim() || undefined,
            settlementDate: returnDate,
          }),
        });
      }

      toast({
        type: "success",
        title: postImmediately ? "Purchase Debit Note Posted" : "Purchase Debit Note Draft Saved",
        message: `${created?.returnNumber || "Debit Note"} (${formatInr(totals.total)})`,
      });
      router.push("/purchases");
    } catch (err: any) {
      setError(err?.message || "Failed to save purchase debit note.");
    } finally {
      setSubmitting(false);
    }
  };

  const orig = summary?.originalInvoice;

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 pb-24 sm:px-6">
      <div className="mb-4 flex items-center gap-2 text-[13px] text-text-secondary">
        <Link href="/purchases" className="hover:text-text-primary">
          Purchases
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-medium text-text-primary">New Purchase Debit Note</span>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/purchases"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[14px] font-medium text-text-primary hover:bg-surface-muted"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-heading text-2xl font-bold text-text-primary">
                Purchase Debit Note
              </h1>
              <span className="rounded-full bg-amber-50 px-3 py-0.5 text-[12px] font-semibold text-amber-700">
                Supplier Claim / Return
              </span>
            </div>
            <p className="mt-0.5 text-[14px] text-text-secondary">
              Issue a debit note against a posted purchase invoice to reduce supplier payable, reverse Input GST, and record stock return.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[14px] text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Card 1: Debit Note Information */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-5 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                1
              </span>
              <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                Debit Note Information
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Original Purchase Invoice <span className="text-rose-500">*</span>
                </label>
                <SearchableSelect
                  value={purchaseInvoiceId}
                  onChange={setPurchaseInvoiceId}
                  options={invoiceOptions}
                  placeholder="Select posted purchase invoice..."
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Debit Note No.
                </label>
                <input
                  type="text"
                  readOnly
                  value="Auto-generated on save"
                  className={`${INPUT_CLS} bg-surface-muted text-text-secondary`}
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Debit Note Date <span className="text-rose-500">*</span>
                </label>
                <CalendarPicker mode="date" value={returnDate} onChange={setReturnDate} />
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Supplier
                </label>
                <input
                  type="text"
                  readOnly
                  value={orig?.supplier?.name || "Select an invoice"}
                  className={`${INPUT_CLS} bg-surface-muted font-medium`}
                />
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Reason <span className="text-rose-500">*</span>
                </label>
                <select
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value)}
                  className={INPUT_CLS}
                >
                  {PDN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Reference Number
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="RMA / Claim Ref"
                  className={INPUT_CLS}
                />
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Input GST (ITC) Reversal
                </label>
                <button
                  type="button"
                  onClick={() => setGstAdjustmentEligible((v) => !v)}
                  className={`flex h-[44px] w-full items-center justify-between rounded-lg border px-3 text-[14px] font-medium ${
                    gstAdjustmentEligible
                      ? "border-blue-300 bg-blue-50 text-blue-700"
                      : "border-border bg-surface text-text-secondary"
                  }`}
                >
                  <span>{gstAdjustmentEligible ? "Reverse Input GST" : "Commercial Only (No GST)"}</span>
                  <span className="text-[12px]">{gstAdjustmentEligible ? "ON" : "OFF"}</span>
                </button>
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional claim remarks"
                  className={INPUT_CLS}
                />
              </div>
            </div>
          </section>

          {/* Card 2: Original Purchase Invoice Summary */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                2
              </span>
              <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                Original Purchase Invoice Details
              </h2>
            </div>

            {loadingSummary ? (
              <p className="text-[14px] text-text-secondary">Loading invoice details...</p>
            ) : !orig ? (
              <p className="text-[14px] text-text-secondary">
                Select a posted purchase invoice above to load bill details and line items.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-border/80 bg-surface-muted/40 p-4 sm:grid-cols-3">
                <div>
                  <div className="text-[12px] text-text-secondary">Supplier Invoice No.</div>
                  <div className="text-[15px] font-semibold text-text-primary">
                    {orig.supplierBillNumber || orig.invoiceNumber}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Purchase Invoice Date</div>
                  <div className="text-[15px] font-semibold text-text-primary">
                    {new Date(orig.invoiceDate).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Original Invoice Amount</div>
                  <div className="text-[15px] font-semibold tabular-nums text-text-primary">
                    {formatInr(orig.grandTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Previously Adjusted</div>
                  <div className="text-[15px] font-semibold tabular-nums text-amber-700">
                    {formatInr(summary?.previouslyAdjustedAmount || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Remaining Adjustable</div>
                  <div className="text-[15px] font-semibold tabular-nums text-emerald-700">
                    {formatInr(summary?.remainingAdjustableAmount || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Supplier Outstanding</div>
                  <div className="text-[15px] font-semibold tabular-nums text-text-primary">
                    {formatInr(summary?.supplierOutstanding || 0)}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Card 3: Product Return / Adjustment */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                  3
                </span>
                <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                  Product Return / Adjustment
                </h2>
              </div>
              {lines.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setLines((prev) =>
                      prev.map((l) => ({
                        ...l,
                        returnQtyInput: l.availableReturnQty > 0 ? String(l.availableReturnQty) : "",
                      })),
                    )
                  }
                >
                  Return All Available
                </Button>
              )}
            </div>

            {lines.length === 0 ? (
              <p className="py-6 text-center text-[14px] text-text-secondary">
                No items loaded. Select an original purchase invoice above.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[12px] font-semibold uppercase text-text-secondary">
                      <th className="py-2.5 pr-3">Product / HSN</th>
                      <th className="py-2.5 px-2 text-right">Orig</th>
                      <th className="py-2.5 px-2 text-right">Prev Ret</th>
                      <th className="py-2.5 px-2 text-right">Avail</th>
                      <th className="py-2.5 px-2 text-right">Return Qty</th>
                      <th className="py-2.5 px-2 text-right">Rate</th>
                      <th className="py-2.5 px-2 text-right">GST %</th>
                      <th className="py-2.5 px-2 text-right">Taxable</th>
                      <th className="py-2.5 pl-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {lines.map((line, idx) => {
                      const c = lineCalcs[idx];
                      const over = c.qty > line.availableReturnQty + 0.0001;
                      return (
                        <tr key={line.invoiceItemId || idx}>
                          <td className="py-3 pr-3">
                            <div className="font-medium text-text-primary">{line.itemName}</div>
                            <div className="text-[12px] text-text-secondary">
                              {line.sku ? `${line.sku} · ` : ""}
                              {line.hsnCode ? `HSN ${line.hsnCode}` : "No HSN"}
                            </div>
                          </td>
                          <td className="py-3 px-2 text-right tabular-nums">
                            {line.originalQty} {line.unit}
                          </td>
                          <td className="py-3 px-2 text-right tabular-nums text-text-secondary">
                            {line.previouslyReturnedQty}
                          </td>
                          <td className="py-3 px-2 text-right font-medium tabular-nums text-emerald-700">
                            {line.availableReturnQty}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              max={line.availableReturnQty}
                              value={line.returnQtyInput}
                              onChange={(e) => {
                                const val = e.target.value;
                                setLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, returnQtyInput: val } : row,
                                  ),
                                );
                              }}
                              placeholder="0"
                              className={`h-[38px] w-24 rounded-lg border px-2 text-right tabular-nums focus:outline-none focus:ring-2 ${
                                over
                                  ? "border-rose-400 bg-rose-50 focus:ring-rose-300"
                                  : "border-border bg-blue-50/40 focus:ring-primary/40"
                              }`}
                            />
                          </td>
                          <td className="py-3 px-2 text-right tabular-nums">
                            {formatInr(line.unitRate)}
                          </td>
                          <td className="py-3 px-2 text-right tabular-nums">
                            {gstAdjustmentEligible ? `${line.taxRate}%` : "0%"}
                          </td>
                          <td className="py-3 px-2 text-right tabular-nums">
                            {formatInr(c.taxable)}
                          </td>
                          <td className="py-3 pl-2 text-right font-semibold tabular-nums text-text-primary">
                            {formatInr(c.total)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Card 4: Inventory Return Details */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                4
              </span>
              <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                Inventory Return Details
              </h2>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-4">
              <span className="text-[14px] font-medium text-text-primary">
                Are goods physically being returned to the supplier?
              </span>
              <div className="inline-flex rounded-lg border border-border bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setPhysicalReturn(true)}
                  className={`rounded-md px-4 py-1.5 text-[13px] font-semibold ${
                    physicalReturn ? "bg-primary text-white" : "text-text-secondary"
                  }`}
                >
                  Yes (Reduce Stock)
                </button>
                <button
                  type="button"
                  onClick={() => setPhysicalReturn(false)}
                  className={`rounded-md px-4 py-1.5 text-[13px] font-semibold ${
                    !physicalReturn ? "bg-primary text-white" : "text-text-secondary"
                  }`}
                >
                  No (Price / Claim Only)
                </button>
              </div>
            </div>

            {physicalReturn && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Source Warehouse / Branch <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={returnWarehouseId}
                    onChange={(e) => setReturnWarehouseId(e.target.value)}
                    className={INPUT_CLS}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Dispatch Date
                  </label>
                  <CalendarPicker mode="date" value={dispatchDate} onChange={setDispatchDate} />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Transporter / LR Details
                  </label>
                  <input
                    type="text"
                    value={transporterDetails}
                    onChange={(e) => setTransporterDetails(e.target.value)}
                    placeholder="Courier / Vehicle / LR No."
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Card 5: Settlement Details */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                5
              </span>
              <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                Settlement Details
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Settlement Method
                </label>
                <select
                  value={settlementMethod}
                  onChange={(e) => setSettlementMethod(e.target.value as any)}
                  className={INPUT_CLS}
                >
                  {SETTLEMENT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Settlement Amount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={settlementAmountInput}
                  onChange={(e) => setSettlementAmountInput(e.target.value)}
                  placeholder={String(totals.total)}
                  className={`${INPUT_CLS} text-right tabular-nums`}
                />
              </div>

              {settlementMethod === "ADJUST_OUTSTANDING" && (
                <div className="sm:col-span-12">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    Allocate Against Open Supplier Bill
                  </label>
                  <select
                    value={allocateToInvoiceId}
                    onChange={(e) => setAllocateToInvoiceId(e.target.value)}
                    className={INPUT_CLS}
                  >
                    {(summary?.openSupplierInvoices || []).map((inv: any) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} — Balance {formatInr(inv.balanceAmount)}
                      </option>
                    ))}
                    {(!summary?.openSupplierInvoices ||
                      summary.openSupplierInvoices.length === 0) && (
                      <option value={purchaseInvoiceId}>Original Purchase Invoice</option>
                    )}
                  </select>
                </div>
              )}

              {(settlementMethod === "CASH_REFUND" || settlementMethod === "BANK_REFUND") && (
                <>
                  <div className="sm:col-span-6">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Refund Account <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={settlementAccountId}
                      onChange={(e) => setSettlementAccountId(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Select cash/bank account...</option>
                      {cashBankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.code ? `${acc.code} - ` : ""}
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-6">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      Refund Reference
                    </label>
                    <input
                      type="text"
                      value={settlementReference}
                      onChange={(e) => setSettlementReference(e.target.value)}
                      placeholder="UTR / Cheque / Voucher No."
                      className={INPUT_CLS}
                    />
                  </div>
                </>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Summary */}
        <aside className="lg:col-span-4">
          <div className="sticky top-4 rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <h2 className="mb-4 font-heading text-[18px] font-bold text-text-primary">
              Debit Note Summary
            </h2>
            <div className="space-y-2.5 text-[14px]">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">Taxable Amount</span>
                <span className="font-medium tabular-nums">{formatInr(totals.taxable)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">Discount Adjusted</span>
                <span className="font-medium tabular-nums">{formatInr(totals.discount)}</span>
              </div>
              {!isInterState ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">CGST Reversal</span>
                    <span className="font-medium tabular-nums">{formatInr(totals.cgst)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">SGST Reversal</span>
                    <span className="font-medium tabular-nums">{formatInr(totals.sgst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">IGST Reversal</span>
                  <span className="font-medium tabular-nums">{formatInr(totals.igst)}</span>
                </div>
              )}

              <div className="my-3 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-heading text-[15px] font-semibold text-text-primary">
                    Total Debit Note
                  </span>
                  <span className="font-heading text-[24px] font-bold tabular-nums text-text-primary">
                    {formatInr(totals.total)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[13px]">
                <span className="text-text-secondary">Settlement on Post</span>
                <span className="font-medium tabular-nums text-emerald-700">
                  {formatInr(totals.settled)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-text-secondary">Remaining Unsettled</span>
                <span className="font-medium tabular-nums text-amber-700">
                  {formatInr(totals.remaining)}
                </span>
              </div>
            </div>

            <div className="mt-6 space-y-2.5">
              <Button
                type="button"
                className="h-11 w-full"
                disabled={submitting}
                onClick={() => handleSubmit(true)}
              >
                {submitting ? "Posting..." : "Post Purchase Debit Note"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                disabled={submitting}
                onClick={() => handleSubmit(false)}
              >
                Save as Draft
              </Button>
              <Link
                href="/purchases"
                className="block w-full py-2 text-center text-[14px] font-medium text-text-secondary hover:text-text-primary"
              >
                Cancel
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
