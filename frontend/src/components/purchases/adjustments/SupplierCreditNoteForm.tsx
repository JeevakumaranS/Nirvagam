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

const SCN_REASONS = [
  "Supplier Discount",
  "Purchase Price Reduction",
  "Supplier Adjustment",
  "Purchase Return Adjustment",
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

export function SupplierCreditNoteForm({ initialInvoiceId }: { initialInvoiceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const [invoices, setInvoices] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);

  const [purchaseInvoiceId, setPurchaseInvoiceId] = useState(initialInvoiceId || "");
  const [summary, setSummary] = useState<any | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [supplierNoteNumber, setSupplierNoteNumber] = useState("");
  const [supplierNoteDate, setSupplierNoteDate] = useState(todayIso());
  const [reasonCode, setReasonCode] = useState("Supplier Discount");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [remarks, setRemarks] = useState("");

  const [taxableInput, setTaxableInput] = useState("");
  const [gstAdjustmentEligible, setGstAdjustmentEligible] = useState(true);
  const [cgstInput, setCgstInput] = useState("0");
  const [sgstInput, setSgstInput] = useState("0");
  const [igstInput, setIgstInput] = useState("0");

  const [settlementMethod, setSettlementMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [settlementAccountId, setSettlementAccountId] = useState("");
  const [settlementReference, setSettlementReference] = useState("");
  const [settlementAmountInput, setSettlementAmountInput] = useState("");
  const [allocateToInvoiceId, setAllocateToInvoiceId] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      apiFetch<any>("/purchases/invoices?limit=200"),
      apiFetch<any>("/accounting/accounts"),
    ])
      .then(([invRes, accRes]) => {
        const invList = Array.isArray(invRes) ? invRes : invRes?.data || [];
        setInvoices(
          invList.filter((i: any) =>
            ["APPROVED", "PARTIALLY_PAID", "PAID"].includes(i.status),
          ),
        );
        const accList = Array.isArray(accRes) ? accRes : accRes?.data || [];
        setAccounts(accList);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!purchaseInvoiceId) {
      setSummary(null);
      return;
    }
    setLoadingSummary(true);
    setError("");
    apiFetch<any>(`/purchases/invoices/${purchaseInvoiceId}/adjustment-summary`)
      .then((res) => {
        setSummary(res);
        setAllocateToInvoiceId(res?.originalInvoice?.id || purchaseInvoiceId);
      })
      .catch((err: any) => {
        setError(err?.message || "Failed to load purchase invoice details.");
      })
      .finally(() => setLoadingSummary(false));
  }, [purchaseInvoiceId]);

  const orig = summary?.originalInvoice;
  const isInterState = Boolean(orig?.isInterState);

  const handleTaxableChange = (val: string) => {
    setTaxableInput(val);
    const taxable = Math.max(0, Number(val) || 0);
    if (gstAdjustmentEligible && orig && Number(orig.taxableAmount || 0) > 0) {
      const ratio = taxable / Number(orig.taxableAmount);
      if (isInterState) {
        setIgstInput(String(round2(Number(orig.igstAmount || 0) * ratio)));
        setCgstInput("0");
        setSgstInput("0");
      } else {
        setCgstInput(String(round2(Number(orig.cgstAmount || 0) * ratio)));
        setSgstInput(String(round2(Number(orig.sgstAmount || 0) * ratio)));
        setIgstInput("0");
      }
    }
  };

  const totals = useMemo(() => {
    const taxable = round2(Math.max(0, Number(taxableInput) || 0));
    const cgst = gstAdjustmentEligible && !isInterState ? round2(Number(cgstInput) || 0) : 0;
    const sgst = gstAdjustmentEligible && !isInterState ? round2(Number(sgstInput) || 0) : 0;
    const igst = gstAdjustmentEligible && isInterState ? round2(Number(igstInput) || 0) : 0;
    const total = round2(taxable + cgst + sgst + igst);
    const settled =
      settlementAmountInput !== "" ? round2(Number(settlementAmountInput) || 0) : total;
    return {
      taxable,
      cgst,
      sgst,
      igst,
      total,
      settled: Math.min(total, Math.max(0, settled)),
      remaining: round2(Math.max(0, total - Math.min(total, Math.max(0, settled)))),
    };
  }, [
    taxableInput,
    gstAdjustmentEligible,
    isInterState,
    cgstInput,
    sgstInput,
    igstInput,
    settlementAmountInput,
  ]);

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
    if (!supplierNoteNumber.trim()) {
      setError("Enter the Supplier Credit Note Number.");
      return;
    }
    if (totals.taxable <= 0) {
      setError("Taxable credit amount must be greater than 0.");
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
      const created = await apiFetch<any>("/purchases/supplier-credit-notes", {
        method: "POST",
        body: JSON.stringify({
          purchaseInvoiceId,
          supplierNoteNumber: supplierNoteNumber.trim(),
          supplierNoteDate,
          reasonCode,
          taxableAmount: totals.taxable,
          cgstAmount: totals.cgst,
          sgstAmount: totals.sgst,
          igstAmount: totals.igst,
          gstAdjustmentEligible,
          attachmentUrl: attachmentUrl.trim() || undefined,
          settlementMethod,
          remarks: remarks.trim() || undefined,
          postImmediately,
        }),
      });

      if (postImmediately && totals.settled > 0 && created?.id) {
        await apiFetch(`/purchases/supplier-credit-notes/${created.id}/settle`, {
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
            settlementDate: supplierNoteDate,
          }),
        });
      }

      toast({
        type: "success",
        title: postImmediately
          ? "Supplier Credit Note Posted"
          : "Supplier Credit Note Draft Saved",
        message: `${created?.returnNumber || supplierNoteNumber} (${formatInr(totals.total)})`,
      });
      router.push("/purchases");
    } catch (err: any) {
      setError(err?.message || "Failed to save supplier credit note.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 pb-24 sm:px-6">
      <div className="mb-4 flex items-center gap-2 text-[13px] text-text-secondary">
        <Link href="/purchases" className="hover:text-text-primary">
          Purchases
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-medium text-text-primary">Record Supplier Credit Note</span>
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
                Supplier Credit Note Received
              </h1>
              <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-[12px] font-semibold text-emerald-700">
                Payable Reduction
              </span>
            </div>
            <p className="mt-0.5 text-[14px] text-text-secondary">
              Record a credit note issued by your supplier for discounts, rate differences, or adjustments.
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
          {/* Card 1: Supplier Credit Note Details */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-5 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                1
              </span>
              <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                Supplier Credit Note Details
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
                  Supplier Note No. <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={supplierNoteNumber}
                  onChange={(e) => setSupplierNoteNumber(e.target.value)}
                  placeholder="e.g. SCN-2026-019"
                  className={INPUT_CLS}
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Supplier Note Date <span className="text-rose-500">*</span>
                </label>
                <CalendarPicker mode="date" value={supplierNoteDate} onChange={setSupplierNoteDate} />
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
                  {SCN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Attachment URL (Optional)
                </label>
                <input
                  type="url"
                  value={attachmentUrl}
                  onChange={(e) => setAttachmentUrl(e.target.value)}
                  placeholder="https://... or document link"
                  className={INPUT_CLS}
                />
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional notes from supplier credit memo"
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
                Original Purchase Invoice Reference
              </h2>
            </div>

            {loadingSummary ? (
              <p className="text-[14px] text-text-secondary">Loading invoice details...</p>
            ) : !orig ? (
              <p className="text-[14px] text-text-secondary">
                Select a posted purchase invoice above to load bill amounts and outstanding balance.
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
                  <div className="text-[12px] text-text-secondary">Original Invoice Total</div>
                  <div className="text-[15px] font-semibold tabular-nums text-text-primary">
                    {formatInr(orig.grandTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Remaining Adjustable</div>
                  <div className="text-[15px] font-semibold tabular-nums text-emerald-700">
                    {formatInr(summary?.remainingAdjustableAmount || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Previously Adjusted</div>
                  <div className="text-[15px] font-semibold tabular-nums text-amber-700">
                    {formatInr(summary?.previouslyAdjustedAmount || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-text-secondary">Invoice Balance Due</div>
                  <div className="text-[15px] font-semibold tabular-nums text-text-primary">
                    {formatInr(orig.balanceAmount)}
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

          {/* Card 3: Credit Amount & GST ITC Eligibility */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                3
              </span>
              <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                Credit Amount &amp; Input GST (ITC) Adjustment
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  Taxable Credit Amount (₹) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={taxableInput}
                  onChange={(e) => handleTaxableChange(e.target.value)}
                  placeholder="0.00"
                  className={`${INPUT_CLS} text-right tabular-nums`}
                />
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                  GST / ITC Adjustment Eligible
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
                  <span>{gstAdjustmentEligible ? "Statutory GST Reversal" : "Commercial Only"}</span>
                  <span className="text-[12px]">{gstAdjustmentEligible ? "YES" : "NO"}</span>
                </button>
              </div>

              {gstAdjustmentEligible && !isInterState && (
                <>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      CGST (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cgstInput}
                      onChange={(e) => setCgstInput(e.target.value)}
                      className={`${INPUT_CLS} text-right tabular-nums`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                      SGST (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sgstInput}
                      onChange={(e) => setSgstInput(e.target.value)}
                      className={`${INPUT_CLS} text-right tabular-nums`}
                    />
                  </div>
                </>
              )}

              {gstAdjustmentEligible && isInterState && (
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">
                    IGST (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={igstInput}
                    onChange={(e) => setIgstInput(e.target.value)}
                    className={`${INPUT_CLS} text-right tabular-nums`}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Card 4: Settlement Details */}
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-[13px] font-semibold text-blue-600">
                4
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
              Supplier Credit Summary
            </h2>
            <div className="space-y-2.5 text-[14px]">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">Taxable Credit</span>
                <span className="font-medium tabular-nums">{formatInr(totals.taxable)}</span>
              </div>
              {!isInterState ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">CGST ITC Reversal</span>
                    <span className="font-medium tabular-nums">{formatInr(totals.cgst)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">SGST ITC Reversal</span>
                    <span className="font-medium tabular-nums">{formatInr(totals.sgst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">IGST ITC Reversal</span>
                  <span className="font-medium tabular-nums">{formatInr(totals.igst)}</span>
                </div>
              )}

              <div className="my-3 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-heading text-[15px] font-semibold text-text-primary">
                    Total Credit Note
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
                {submitting ? "Posting..." : "Post Supplier Credit Note"}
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
