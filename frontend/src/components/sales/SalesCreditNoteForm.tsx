"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import {
  InvoiceType,
  roundQuantity,
  validateCreditNoteRemainingQuantity,
} from "@nirvagam/shared";
import { apiFetch } from "@/lib/api";
import { INDIAN_STATES } from "@/lib/indian-states";
import { Button } from "@/components/ui/button";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { formatInr } from "./SalesSummaryCard";

const CN_REASONS = [
  "Sales Return",
  "Damaged Goods",
  "Defective Product",
  "Excess Billing",
  "Post-sale Discount",
  "Price Difference",
  "Other",
];

const STOCK_DISPOSITIONS = [
  { value: "RESTOCK_SELLABLE", label: "Restock as Sellable" },
  { value: "DAMAGED", label: "Damaged Stock (Do not restock)" },
  { value: "QUARANTINE", label: "Quarantine Stock (Do not restock)" },
  { value: "SCRAP", label: "Scrap / Write-off (Do not restock)" },
];

const SETTLEMENT_OPTIONS = [
  { value: "ADJUST_OUTSTANDING", label: "Adjust Against Customer Outstanding" },
  { value: "CASH_REFUND", label: "Cash Refund" },
  { value: "BANK_REFUND", label: "Bank Refund" },
  { value: "CREDIT_BALANCE", label: "Maintain Customer Credit Balance" },
];

const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);
const INPUT_CLS =
  "h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[15px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40";

interface CreditLine {
  variantId: string;
  name: string;
  sku: string;
  hsnCode: string;
  unitName: string;
  originalQty: number;
  previouslyCreditedQty: number;
  availableCreditQty: number;
  creditQtyInput: string;
  unitPrice: number;
  discountAmount: number;
  gstRate: number;
}

export function SalesCreditNoteForm({ initialInvoiceId }: { initialInvoiceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const [invoices, setInvoices] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [taxContext, setTaxContext] = useState<{ stateCode?: string }>({ stateCode: "33" });

  const [originalInvoiceId, setOriginalInvoiceId] = useState(initialInvoiceId || "");
  const [summary, setSummary] = useState<any | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [creditDate, setCreditDate] = useState(todayIso());
  const [reasonCode, setReasonCode] = useState("Sales Return");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [gstAdjustmentEligible, setGstAdjustmentEligible] = useState(true);
  const [adjustmentMode, setAdjustmentMode] = useState<"ITEMS" | "VALUE_ONLY">("ITEMS");
  const [valueOnlyAmount, setValueOnlyAmount] = useState("");

  const [lines, setLines] = useState<CreditLine[]>([]);

  // Section 4: Inventory Return Details
  const [physicalReturn, setPhysicalReturn] = useState(true);
  const [returnBranchId, setReturnBranchId] = useState("");
  const [returnDate, setReturnDate] = useState(todayIso());
  const [itemCondition, setItemCondition] = useState("Good");
  const [stockDisposition, setStockDisposition] = useState<
    "RESTOCK_SELLABLE" | "DAMAGED" | "QUARANTINE" | "SCRAP"
  >("RESTOCK_SELLABLE");

  // Section 5: Settlement Details
  const [settlementMethod, setSettlementMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [allocateToInvoiceId, setAllocateToInvoiceId] = useState("");
  const [settlementAccountId, setSettlementAccountId] = useState("");
  const [settlementReference, setSettlementReference] = useState("");
  const [settlementDate, setSettlementDate] = useState(todayIso());
  const [settlementAmountInput, setSettlementAmountInput] = useState("");

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [invRes, taxRes, branchRes, coaRes] = await Promise.all([
          apiFetch<any>("/sales/invoices", { params: { limit: 100 } }),
          apiFetch<any>("/sales/tax-context").catch(() => ({})),
          apiFetch<any>("/businesses/branches").catch(() => []),
          apiFetch<any>("/accounting/accounts").catch(() => []),
        ]);
        const list = Array.isArray(invRes?.data) ? invRes.data : Array.isArray(invRes) ? invRes : [];
        setInvoices(
          list.filter(
            (i: any) =>
              i.documentStatus === "POSTED" &&
              i.status !== "CANCELLED" &&
              !i.cancelledAt &&
              !i.isDeleted &&
              [
                InvoiceType.TAX_INVOICE,
                InvoiceType.BILL_OF_SUPPLY,
                InvoiceType.NON_GST,
                InvoiceType.POS_RECEIPT,
              ].includes(i.invoiceType),
          ),
        );
        setTaxContext(taxRes?.data || taxRes || { stateCode: "33" });
        const bList = Array.isArray(branchRes?.data) ? branchRes.data : Array.isArray(branchRes) ? branchRes : [];
        setBranches(bList);
        if (bList[0]?.id) setReturnBranchId(bList[0].id);
        const aList = Array.isArray(coaRes?.data) ? coaRes.data : Array.isArray(coaRes) ? coaRes : [];
        setAccounts(aList);
      } catch {
        // ignore initial load failure
      }
    })();
  }, []);

  useEffect(() => {
    if (!originalInvoiceId) {
      setSummary(null);
      setLines([]);
      return;
    }
    let cancelled = false;
    setLoadingSummary(true);
    apiFetch<any>(`/sales/invoices/${originalInvoiceId}/adjustment-summary`)
      .then((res) => {
        if (cancelled) return;
        const data = res?.data || res;
        setSummary(data);
        setLines(
          (data.lines || []).map((l: any) => ({
            variantId: l.variantId,
            name: l.name,
            sku: l.sku || "",
            hsnCode: l.hsnCode || "—",
            unitName: l.unitName || "PCS",
            originalQty: Number(l.originalQty || 0),
            previouslyCreditedQty: Number(l.previouslyCreditedQty || 0),
            availableCreditQty: Number(l.availableCreditQty || 0),
            creditQtyInput: "0",
            unitPrice: Number(l.unitPrice || 0),
            discountAmount: Number(l.discountAmount || 0),
            gstRate: Number(l.gstRate || 0),
          })),
        );
        if (data.openInvoices?.length) {
          const matchOrig = data.openInvoices.find((o: any) => o.id === originalInvoiceId);
          setAllocateToInvoiceId(matchOrig ? matchOrig.id : data.openInvoices[0].id);
        } else {
          setAllocateToInvoiceId("");
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          toast({
            type: "error",
            title: "Unable to load invoice",
            message: err?.message || "Failed to fetch adjustment summary.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSummary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [originalInvoiceId, toast]);

  const orig = summary?.originalInvoice;
  const sellerState = String(taxContext.stateCode || "33").padStart(2, "0");
  const posCode = String(orig?.customer?.billingStateCode || sellerState).padStart(2, "0");
  const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || posCode;
  const isInterState = sellerState !== posCode || Number(orig?.igstAmount || 0) > 0;

  const computedLines = useMemo(() => {
    return lines.map((l) => {
      const qty = Math.min(l.availableCreditQty, Math.max(0, Number(l.creditQtyInput || 0)));
      const unitDisc = l.originalQty > 0 ? l.discountAmount / l.originalQty : 0;
      const lineDisc = round2(unitDisc * qty);
      const taxable = round2(Math.max(0, qty * l.unitPrice - lineDisc));
      const rate = gstAdjustmentEligible ? l.gstRate : 0;
      const cgst = isInterState ? 0 : round2((taxable * (rate / 2)) / 100);
      const sgst = isInterState ? 0 : round2((taxable * (rate / 2)) / 100);
      const igst = isInterState ? round2((taxable * rate) / 100) : 0;
      const total = round2(taxable + cgst + sgst + igst);
      return { ...l, creditQty: qty, lineDisc, taxable, cgst, sgst, igst, total };
    });
  }, [lines, gstAdjustmentEligible, isInterState]);

  const totals = useMemo(() => {
    if (adjustmentMode === "VALUE_ONLY") {
      const taxable = round2(Math.max(0, Number(valueOnlyAmount || 0)));
      const avgRate =
        gstAdjustmentEligible && orig && Number(orig.taxableAmount) > 0
          ? round2((Number(orig.totalTax) / Number(orig.taxableAmount)) * 100)
          : 0;
      const cgst = isInterState ? 0 : round2((taxable * (avgRate / 2)) / 100);
      const sgst = isInterState ? 0 : round2((taxable * (avgRate / 2)) / 100);
      const igst = isInterState ? round2((taxable * avgRate) / 100) : 0;
      const rawTotal = round2(taxable + cgst + sgst + igst);
      const grandTotal = Math.round(rawTotal);
      const roundOff = round2(grandTotal - rawTotal);
      return { taxable, discount: 0, cgst, sgst, igst, roundOff, grandTotal };
    }
    const taxable = round2(computedLines.reduce((s, l) => s + l.taxable, 0));
    const discount = round2(computedLines.reduce((s, l) => s + l.lineDisc, 0));
    const cgst = round2(computedLines.reduce((s, l) => s + l.cgst, 0));
    const sgst = round2(computedLines.reduce((s, l) => s + l.sgst, 0));
    const igst = round2(computedLines.reduce((s, l) => s + l.igst, 0));
    const rawTotal = round2(taxable + cgst + sgst + igst);
    const grandTotal = Math.round(rawTotal);
    const roundOff = round2(grandTotal - rawTotal);
    return { taxable, discount, cgst, sgst, igst, roundOff, grandTotal };
  }, [adjustmentMode, valueOnlyAmount, gstAdjustmentEligible, orig, isInterState, computedLines]);

  const settledAmount = round2(
    Math.min(totals.grandTotal, Math.max(0, Number(settlementAmountInput || 0))),
  );
  const remainingUnsettled = round2(Math.max(0, totals.grandTotal - settledAmount));

  const cashOrBankAccounts = useMemo(() => {
    if (settlementMethod === "CASH_REFUND") return accounts.filter((a) => a.isCash);
    if (settlementMethod === "BANK_REFUND") return accounts.filter((a) => a.isBank);
    return [];
  }, [accounts, settlementMethod]);

  const creditNoteRemainingCheck = useMemo(() => {
    if (adjustmentMode !== "ITEMS" || lines.length === 0) return null;
    return validateCreditNoteRemainingQuantity(
      lines.map((l) => ({
        id: l.variantId,
        invoicedQty: l.originalQty,
        previouslyCreditedQty: l.previouslyCreditedQty,
        currentCreditQty: Math.max(0, Number(l.creditQtyInput) || 0),
      })),
    );
  }, [adjustmentMode, lines]);

  const handleSubmit = async (saveAsDraft: boolean) => {
    if (!orig) {
      toast({ type: "warning", title: "Original Invoice Required", message: "Select a posted original invoice." });
      return;
    }
    if (totals.grandTotal <= 0) {
      toast({ type: "warning", title: "Credit Amount Required", message: "Enter at least one credit quantity or value-only amount." });
      return;
    }
    if (creditNoteRemainingCheck && !creditNoteRemainingCheck.valid) {
      toast({
        type: "warning",
        title: "Full Invoice Credit Blocked",
        message: creditNoteRemainingCheck.error || "Cannot credit all items on the invoice.",
      });
      return;
    }
    if (totals.grandTotal > Number(summary?.remainingAdjustableAmount || 0) + 0.01) {
      toast({
        type: "warning",
        title: "Exceeds Adjustable Balance",
        message: `Total credit (${formatInr(totals.grandTotal)}) exceeds remaining adjustable amount (${formatInr(summary?.remainingAdjustableAmount || 0)}).`,
      });
      return;
    }

    const payloadItems =
      adjustmentMode === "VALUE_ONLY"
        ? [
            {
              variantId: lines[0]?.variantId,
              quantity: 1,
              unitPrice: totals.taxable,
              discountAmount: 0,
              gstRate:
                gstAdjustmentEligible && orig && Number(orig.taxableAmount) > 0
                  ? round2((Number(orig.totalTax) / Number(orig.taxableAmount)) * 100)
                  : 0,
              unitName: lines[0]?.unitName || "PCS",
              isTaxInclusive: false,
            },
          ]
        : computedLines
            .filter((l) => l.creditQty > 0)
            .map((l) => ({
              variantId: l.variantId,
              quantity: l.creditQty,
              unitPrice: l.unitPrice,
              discountAmount: l.lineDisc,
              gstRate: gstAdjustmentEligible ? l.gstRate : 0,
              unitName: l.unitName,
              isTaxInclusive: false,
            }));

    try {
      setSubmitting(true);
      const createdRes = await apiFetch<any>("/sales/invoices", {
        method: "POST",
        body: JSON.stringify({
          customerId: orig.customer?.id,
          invoiceType: InvoiceType.CREDIT_NOTE,
          relatedInvoiceId: orig.id,
          invoiceDate: creditDate,
          dueDate: creditDate,
          placeOfSupplyCode: posCode,
          billingAddress: orig.billingAddress || undefined,
          reference: referenceNumber.trim() || undefined,
          notes: remarks.trim() || undefined,
          saveAsDraft,
          reasonCode,
          physicalReturn: adjustmentMode === "ITEMS" ? physicalReturn : false,
          stockDisposition:
            adjustmentMode === "ITEMS" && physicalReturn ? stockDisposition : undefined,
          returnBranchId:
            adjustmentMode === "ITEMS" && physicalReturn ? returnBranchId || undefined : undefined,
          returnDate: adjustmentMode === "ITEMS" && physicalReturn ? returnDate : undefined,
          gstAdjustmentEligible,
          settlementMethod,
          deliveryMetadata: {
            creditNoteReason: reasonCode,
            adjustmentType: adjustmentMode === "VALUE_ONLY" ? "Amount Only" : "Item Return",
            physicalReturn: adjustmentMode === "ITEMS" ? physicalReturn : false,
            stockDisposition,
            itemCondition,
          },
          items: payloadItems,
        }),
      });
      const created = createdRes?.data || createdRes;

      if (!saveAsDraft && created?.id && settledAmount > 0 && settlementMethod !== "CREDIT_BALANCE") {
        await apiFetch(`/sales/invoices/${created.id}/settle-credit`, {
          method: "POST",
          body: JSON.stringify({
            settlementMethod,
            amount: settledAmount,
            allocateToInvoiceId:
              settlementMethod === "ADJUST_OUTSTANDING" ? allocateToInvoiceId || orig.id : undefined,
            accountId: settlementAccountId || undefined,
            reference: settlementReference.trim() || undefined,
            settlementDate,
          }),
        });
      }

      toast({
        type: "success",
        title: saveAsDraft ? "Credit Note Draft Saved" : "Credit Note Posted",
        message: `${created?.invoiceNumber || "Credit Note"} saved successfully.`,
      });
      router.push(`/sales/${created?.id || orig.id}`);
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to save Credit Note",
        message: err?.message || "Please check all fields and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background font-sans pb-24">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 space-y-6">
        <nav className="flex items-center gap-1.5 text-[13px] text-text-secondary">
          <Link href="/sales" className="hover:text-text-primary">Sales</Link>
          <ChevronRight className="w-3.5 h-3.5 text-text-tertiary" />
          <span className="font-medium text-text-primary">New Sales Credit Note</span>
        </nav>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" size="sm" onClick={() => router.back()} icon={<ArrowLeft className="w-4 h-4" />}>
            Back
          </Button>
          <div>
            <h1 className="font-heading text-2xl font-bold text-text-primary">
              Sales Credit Note
            </h1>
            <p className="text-[14px] text-text-secondary">
              Issue a credit adjustment against a posted sales invoice with optional stock return and refund settlement.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6 min-w-0">
            {/* Section 1: Credit Note Information */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 border-b border-border pb-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">1</span>
                <h2 className="font-heading text-base font-semibold text-text-primary">Credit Note Information</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Credit Note Number</label>
                  <input readOnly value="Auto-generated (CN-XXXX)" className={`${INPUT_CLS} bg-surface-secondary/50 text-text-secondary`} />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Credit Note Date <span className="text-rose-500">*</span></label>
                  <CalendarPicker mode="date" value={creditDate} onChange={setCreditDate} className="[&_button]:h-[44px]" />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Original Invoice <span className="text-rose-500">*</span></label>
                  <SearchableSelect
                    value={originalInvoiceId}
                    onChange={setOriginalInvoiceId}
                    placeholder="Select posted invoice..."
                    options={invoices.map((i) => ({
                      value: i.id,
                      label: `${i.invoiceNumber} · ${i.customer?.name || "Customer"}`,
                      sublabel: formatInr(Number(i.grandTotal || 0)),
                      group: "Posted Sales Invoices",
                    }))}
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Customer</label>
                  <input readOnly value={orig?.customer?.companyName || orig?.customer?.name || "—"} className={`${INPUT_CLS} bg-surface-secondary/50 text-text-primary`} />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Billing Address</label>
                  <input readOnly value={orig?.billingAddress || "—"} className={`${INPUT_CLS} bg-surface-secondary/50 text-text-primary`} />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Place of Supply</label>
                  <input readOnly value={orig ? `${posCode} - ${posName}` : "—"} className={`${INPUT_CLS} bg-surface-secondary/50 text-text-primary`} />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Credit Note Reason <span className="text-rose-500">*</span></label>
                  <SearchableSelect
                    value={reasonCode}
                    onChange={(val) => {
                      setReasonCode(val);
                      if (val === "Post-sale Discount" || val === "Price Difference") {
                        setPhysicalReturn(false);
                      }
                    }}
                    options={CN_REASONS.map((r) => ({ value: r, label: r, group: "Reason" }))}
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Reference Number</label>
                  <input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="Optional reference" className={INPUT_CLS} />
                </div>
                <div className="sm:col-span-4 flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-[14px] font-medium text-text-primary cursor-pointer">
                    <input type="checkbox" checked={gstAdjustmentEligible} onChange={(e) => setGstAdjustmentEligible(e.target.checked)} className="h-4 w-4 rounded border-border" />
                    GST Adjustment Eligible
                  </label>
                </div>
                <div className="sm:col-span-12">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Remarks</label>
                  <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional remarks..." className="w-full rounded-lg border border-border bg-surface p-3 text-[14px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
              </div>
            </section>

            {/* Section 2: Original Invoice Details */}
            {summary && (
              <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-border pb-3">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">2</span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">Original Invoice Details</h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 rounded-lg border border-border bg-surface-secondary/30 p-4 text-[13px]">
                  <div><div className="text-text-secondary">Invoice #</div><div className="font-semibold text-text-primary">{orig.invoiceNumber}</div></div>
                  <div><div className="text-text-secondary">Invoice Date</div><div className="font-semibold text-text-primary">{String(orig.invoiceDate).slice(0, 10)}</div></div>
                  <div><div className="text-text-secondary">Original Taxable</div><div className="font-semibold tabular-nums">{formatInr(orig.taxableAmount)}</div></div>
                  <div><div className="text-text-secondary">Original GST</div><div className="font-semibold tabular-nums">{formatInr(orig.totalTax)}</div></div>
                  <div><div className="text-text-secondary">Original Total</div><div className="font-semibold tabular-nums">{formatInr(orig.grandTotal)}</div></div>
                  <div><div className="text-text-secondary">Previously Credited</div><div className="font-semibold tabular-nums text-rose-600">{formatInr(summary.previouslyCreditedAmount)}</div></div>
                  <div><div className="text-text-secondary">Previously Debited</div><div className="font-semibold tabular-nums">{formatInr(summary.previouslyDebitedAmount)}</div></div>
                  <div><div className="text-text-secondary">Remaining Adjustable</div><div className="font-semibold tabular-nums text-emerald-700">{formatInr(summary.remainingAdjustableAmount)}</div></div>
                  <div><div className="text-text-secondary">Customer Outstanding</div><div className="font-semibold tabular-nums text-amber-700">{formatInr(summary.customerOutstanding)}</div></div>
                </div>
              </section>
            )}

            {/* Section 3: Product Selection & Adjustment */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">3</span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">Product Selection &amp; Adjustment</h2>
                </div>
                <div className="inline-flex rounded-lg border border-border bg-surface-secondary/50 p-1 gap-1">
                  <button type="button" onClick={() => setAdjustmentMode("ITEMS")} className={`rounded-md px-3 py-1 text-[13px] font-medium ${adjustmentMode === "ITEMS" ? "bg-accent text-white" : "text-text-secondary"}`}>
                    Line-Item Credit
                  </button>
                  <button type="button" onClick={() => { setAdjustmentMode("VALUE_ONLY"); setPhysicalReturn(false); }} className={`rounded-md px-3 py-1 text-[13px] font-medium ${adjustmentMode === "VALUE_ONLY" ? "bg-accent text-white" : "text-text-secondary"}`}>
                    Value-Only Credit
                  </button>
                </div>
              </div>

              {loadingSummary ? (
                <p className="text-[14px] text-text-secondary py-6 text-center">Loading original invoice items...</p>
              ) : !orig ? (
                <p className="text-[14px] text-text-secondary py-6 text-center">Select an original posted invoice above to load its products.</p>
              ) : adjustmentMode === "VALUE_ONLY" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Commercial Credit Taxable Amount (₹) <span className="text-rose-500">*</span></label>
                    <input type="number" min="0" step="0.01" value={valueOnlyAmount} onChange={(e) => setValueOnlyAmount(e.target.value)} placeholder="0.00" className={INPUT_CLS} />
                  </div>
                  <div className="flex items-end pb-2 text-[13px] text-text-secondary">
                    Value-only adjustments do not modify physical inventory quantities.
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-left text-[13px]">
                    <thead className="border-b border-border bg-surface-secondary/50 text-[12px] font-semibold uppercase text-text-secondary">
                      <tr>
                        <th className="p-2.5">Product / SKU / HSN</th>
                        <th className="p-2.5 text-right">Orig Qty</th>
                        <th className="p-2.5 text-right">Prev Credited</th>
                        <th className="p-2.5 text-right">Available</th>
                        <th className="p-2.5 text-right w-28">Credit Qty</th>
                        <th className="p-2.5 text-right">Rate</th>
                        <th className="p-2.5 text-right">GST %</th>
                        <th className="p-2.5 text-right">Taxable</th>
                        <th className="p-2.5 text-right">{isInterState ? "IGST" : "CGST + SGST"}</th>
                        <th className="p-2.5 text-right">Total Credit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {computedLines.map((row, idx) => (
                        <tr key={row.variantId}>
                          <td className="p-2.5">
                            <div className="font-medium text-text-primary">{row.name}</div>
                            <div className="text-[12px] text-text-secondary">{row.sku} · HSN {row.hsnCode}</div>
                          </td>
                          <td className="p-2.5 text-right tabular-nums">{row.originalQty} {row.unitName}</td>
                          <td className="p-2.5 text-right tabular-nums text-text-secondary">{row.previouslyCreditedQty}</td>
                          <td className="p-2.5 text-right tabular-nums font-medium">
                            <div>{row.availableCreditQty}</div>
                            <div className="text-[11px] text-emerald-700">
                              Rem: {roundQuantity(Math.max(0, row.availableCreditQty - row.creditQty), 3)}
                            </div>
                          </td>
                          <td className="p-2.5">
                            <input
                              type="number"
                              min="0"
                              max={row.availableCreditQty}
                              step="0.001"
                              value={row.creditQtyInput}
                              onChange={(e) => {
                                const v = e.target.value;
                                setLines((prev) => prev.map((p, i) => (i === idx ? { ...p, creditQtyInput: v } : p)));
                              }}
                              className="h-9 w-full rounded border border-border bg-surface px-2 text-right tabular-nums"
                            />
                          </td>
                          <td className="p-2.5 text-right tabular-nums">{formatInr(row.unitPrice)}</td>
                          <td className="p-2.5 text-right tabular-nums">{gstAdjustmentEligible ? `${row.gstRate}%` : "0%"}</td>
                          <td className="p-2.5 text-right tabular-nums">{formatInr(row.taxable)}</td>
                          <td className="p-2.5 text-right tabular-nums">{formatInr(isInterState ? row.igst : row.cgst + row.sgst)}</td>
                          <td className="p-2.5 text-right tabular-nums font-semibold">{formatInr(row.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {creditNoteRemainingCheck && !creditNoteRemainingCheck.valid && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
                >
                  <span>{creditNoteRemainingCheck.error}</span>
                  {originalInvoiceId && (
                    <Link
                      href={`/sales/${originalInvoiceId}`}
                      className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Cancel Invoice instead →
                    </Link>
                  )}
                </div>
              )}
            </section>

            {/* Section 4: Inventory Return Details */}
            {adjustmentMode === "ITEMS" && (
              <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">4</span>
                    <h2 className="font-heading text-base font-semibold text-text-primary">Inventory Return Details</h2>
                  </div>
                  <div className="flex items-center gap-3 text-[14px]">
                    <span className="text-text-secondary">Are the goods physically returned?</span>
                    <div className="inline-flex rounded-lg border border-border bg-surface-secondary/50 p-1 gap-1">
                      <button type="button" onClick={() => setPhysicalReturn(true)} className={`rounded-md px-3 py-1 text-[13px] font-medium ${physicalReturn ? "bg-accent text-white" : "text-text-secondary"}`}>Yes</button>
                      <button type="button" onClick={() => setPhysicalReturn(false)} className={`rounded-md px-3 py-1 text-[13px] font-medium ${!physicalReturn ? "bg-accent text-white" : "text-text-secondary"}`}>No</button>
                    </div>
                  </div>
                </div>
                {physicalReturn ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-3">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Return Warehouse / Branch</label>
                      <SearchableSelect
                        value={returnBranchId}
                        onChange={setReturnBranchId}
                        options={branches.map((b) => ({ value: b.id, label: b.name, group: "Branches" }))}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Return Date</label>
                      <CalendarPicker mode="date" value={returnDate} onChange={setReturnDate} className="[&_button]:h-[44px]" />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Item Condition</label>
                      <input value={itemCondition} onChange={(e) => setItemCondition(e.target.value)} className={INPUT_CLS} />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Stock Disposition</label>
                      <SearchableSelect
                        value={stockDisposition}
                        onChange={(v) => setStockDisposition(v as any)}
                        options={STOCK_DISPOSITIONS.map((d) => ({ value: d.value, label: d.label, group: "Disposition" }))}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-[14px] text-text-secondary">
                    Commercial credit adjustment only — no inventory stock movement will be created.
                  </p>
                )}
              </section>
            )}

            {/* Section 5: Settlement Details */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 border-b border-border pb-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">5</span>
                <h2 className="font-heading text-base font-semibold text-text-primary">Settlement Details</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Settlement Method</label>
                  <SearchableSelect
                    value={settlementMethod}
                    onChange={(v) => setSettlementMethod(v as any)}
                    options={SETTLEMENT_OPTIONS.map((s) => ({ value: s.value, label: s.label, group: "Settlement" }))}
                  />
                </div>
                {settlementMethod !== "CREDIT_BALANCE" && (
                  <div className="sm:col-span-6">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Settlement Amount (₹)</label>
                    <input type="number" min="0" max={totals.grandTotal} step="0.01" value={settlementAmountInput} onChange={(e) => setSettlementAmountInput(e.target.value)} placeholder="0.00 (leave 0 to settle later)" className={INPUT_CLS} />
                  </div>
                )}
                {settlementMethod === "ADJUST_OUTSTANDING" && (
                  <div className="sm:col-span-12">
                    <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Allocate to Open Customer Invoice</label>
                    <SearchableSelect
                      value={allocateToInvoiceId}
                      onChange={setAllocateToInvoiceId}
                      placeholder="Select open invoice..."
                      options={(summary?.openInvoices || []).map((inv: any) => ({
                        value: inv.id,
                        label: `${inv.invoiceNumber} — Bal ${formatInr(inv.balanceDue)}`,
                        group: "Open Invoices",
                      }))}
                    />
                  </div>
                )}
                {(settlementMethod === "CASH_REFUND" || settlementMethod === "BANK_REFUND") && (
                  <>
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">{settlementMethod === "CASH_REFUND" ? "Cash Account" : "Bank Account"}</label>
                      <SearchableSelect
                        value={settlementAccountId}
                        onChange={setSettlementAccountId}
                        placeholder="Default account"
                        options={cashOrBankAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}`, group: "Accounts" }))}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Refund Date</label>
                      <CalendarPicker mode="date" value={settlementDate} onChange={setSettlementDate} className="[&_button]:h-[44px]" />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Refund Reference</label>
                      <input value={settlementReference} onChange={(e) => setSettlementReference(e.target.value)} placeholder="UTR / Receipt #" className={INPUT_CLS} />
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>

          {/* Section 6: Sticky Summary */}
          <aside className="rounded-xl border border-border bg-surface p-6 shadow-sm lg:sticky lg:top-4 space-y-3 text-[14px]">
            <h2 className="font-heading text-lg font-semibold text-text-primary">Credit Note Summary</h2>
            <div className="border-t border-border pt-2 space-y-2">
              <div className="flex justify-between"><span className="text-text-secondary">Taxable Amount</span><span className="tabular-nums font-medium">{formatInr(totals.taxable)}</span></div>
              <div className="flex justify-between"><span className="text-text-secondary">Discount</span><span className="tabular-nums">{formatInr(totals.discount)}</span></div>
              {isInterState ? (
                <div className="flex justify-between"><span className="text-text-secondary">IGST</span><span className="tabular-nums">{formatInr(totals.igst)}</span></div>
              ) : (
                <>
                  <div className="flex justify-between"><span className="text-text-secondary">CGST</span><span className="tabular-nums">{formatInr(totals.cgst)}</span></div>
                  <div className="flex justify-between"><span className="text-text-secondary">SGST</span><span className="tabular-nums">{formatInr(totals.sgst)}</span></div>
                </>
              )}
              <div className="flex justify-between"><span className="text-text-secondary">Round-off</span><span className="tabular-nums">{formatInr(totals.roundOff)}</span></div>
              <div className="border-t border-border pt-2 flex justify-between items-center">
                <span className="font-semibold text-text-primary">Total Credit Note</span>
                <span className="text-xl font-bold tabular-nums text-text-primary">{formatInr(totals.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-[13px]"><span className="text-text-secondary">Settlement Amount</span><span className="tabular-nums">{formatInr(settledAmount)}</span></div>
              <div className="flex justify-between text-[13px]"><span className="text-text-secondary">Remaining Unsettled</span><span className="tabular-nums font-medium text-amber-700">{formatInr(remainingUnsettled)}</span></div>
            </div>
            <div className="pt-3 space-y-2">
              <Button
                type="button"
                variant="primary"
                className="w-full"
                loading={submitting}
                disabled={Boolean(creditNoteRemainingCheck && !creditNoteRemainingCheck.valid)}
                onClick={() => void handleSubmit(false)}
              >
                Post Credit Note
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={submitting || Boolean(creditNoteRemainingCheck && !creditNoteRemainingCheck.valid)}
                onClick={() => void handleSubmit(true)}
              >
                Save Draft
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => router.back()}>
                Cancel
              </Button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
