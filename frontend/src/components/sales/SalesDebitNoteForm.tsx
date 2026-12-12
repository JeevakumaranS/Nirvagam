"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { InvoiceType } from "@nirvagam/shared";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { formatInr } from "./SalesSummaryCard";

const DN_REASONS = [
  "Underbilling Correction",
  "Additional Charges",
  "Price Difference",
  "Additional Quantity",
  "Other",
];

const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);
const INPUT_CLS =
  "h-[44px] w-full rounded-lg border border-border bg-surface px-3 text-[15px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40";

interface DebitLine {
  variantId: string;
  hsnOrSac: string;
  description: string;
  quantity: string;
  unit: string;
  rate: string;
  discount: string;
  gstRate: string;
}

export function SalesDebitNoteForm({ initialInvoiceId }: { initialInvoiceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const [invoices, setInvoices] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [taxContext, setTaxContext] = useState<{ stateCode?: string }>({ stateCode: "33" });

  const [originalInvoiceId, setOriginalInvoiceId] = useState(initialInvoiceId || "");
  const [summary, setSummary] = useState<any | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [debitDate, setDebitDate] = useState(todayIso());
  const [reasonCode, setReasonCode] = useState("Underbilling Correction");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<DebitLine[]>([
    { variantId: "", hsnOrSac: "", description: "", quantity: "1", unit: "PCS", rate: "", discount: "0", gstRate: "18" },
  ]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [invRes, prodRes, taxRes] = await Promise.all([
          apiFetch<any>("/sales/invoices", { params: { limit: 100 } }),
          apiFetch<any>("/products", { params: { limit: 200 } }).catch(() => []),
          apiFetch<any>("/sales/tax-context").catch(() => ({})),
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
        const prods = Array.isArray(prodRes?.data) ? prodRes.data : Array.isArray(prodRes) ? prodRes : [];
        const vList: any[] = [];
        for (const p of prods) {
          for (const v of p.variants || []) {
            vList.push({
              id: v.id,
              label: `${p.name}${v.name ? ` · ${v.name}` : ""}`,
              sku: v.sku || p.sku || "",
              hsnCode: p.hsnCode || "",
              unit: p.unit?.symbol || "PCS",
              rate: Number(v.retailPrice ?? p.retailPrice ?? 0),
              gstRate: Number(v.taxRate?.rate ?? p.taxRate?.rate ?? 0),
            });
          }
        }
        setVariants(vList);
        setTaxContext(taxRes?.data || taxRes || { stateCode: "33" });
      } catch {
        // ignore
      }
    })();
  }, []);

  useEffect(() => {
    if (!originalInvoiceId) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    setLoadingSummary(true);
    apiFetch<any>(`/sales/invoices/${originalInvoiceId}/adjustment-summary`)
      .then((res) => {
        if (!cancelled) setSummary(res?.data || res);
      })
      .catch((err: any) => {
        if (!cancelled) {
          toast({ type: "error", title: "Unable to load invoice", message: err?.message });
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
  const isInterState = sellerState !== posCode || Number(orig?.igstAmount || 0) > 0;

  const computedLines = useMemo(() => {
    return lines.map((l) => {
      const qty = Math.max(0, Number(l.quantity || 0));
      const rate = Math.max(0, Number(l.rate || 0));
      const disc = Math.max(0, Number(l.discount || 0));
      const gst = Math.max(0, Number(l.gstRate || 0));
      const taxable = round2(Math.max(0, qty * rate - disc));
      const cgst = isInterState ? 0 : round2((taxable * (gst / 2)) / 100);
      const sgst = isInterState ? 0 : round2((taxable * (gst / 2)) / 100);
      const igst = isInterState ? round2((taxable * gst) / 100) : 0;
      const total = round2(taxable + cgst + sgst + igst);
      return { ...l, qty, rateNum: rate, disc, gst, taxable, cgst, sgst, igst, total };
    });
  }, [lines, isInterState]);

  const totals = useMemo(() => {
    const taxable = round2(computedLines.reduce((s, l) => s + l.taxable, 0));
    const discount = round2(computedLines.reduce((s, l) => s + l.disc, 0));
    const cgst = round2(computedLines.reduce((s, l) => s + l.cgst, 0));
    const sgst = round2(computedLines.reduce((s, l) => s + l.sgst, 0));
    const igst = round2(computedLines.reduce((s, l) => s + l.igst, 0));
    const raw = round2(taxable + cgst + sgst + igst);
    const grandTotal = Math.round(raw);
    const roundOff = round2(grandTotal - raw);
    const updatedReceivable = round2(Number(summary?.customerOutstanding || 0) + grandTotal);
    return { taxable, discount, cgst, sgst, igst, roundOff, grandTotal, updatedReceivable };
  }, [computedLines, summary]);

  const handleSubmit = async (saveAsDraft: boolean) => {
    if (!orig) {
      toast({ type: "warning", title: "Original Invoice Required", message: "Select a posted original invoice." });
      return;
    }
    const validLines = computedLines.filter((l) => l.qty > 0 && l.rateNum > 0);
    if (validLines.length === 0) {
      toast({ type: "warning", title: "Adjustment Line Required", message: "Add at least one line with quantity and rate > 0." });
      return;
    }
    const fallbackVariantId = summary?.lines?.[0]?.variantId || variants[0]?.id;
    const missingVariant = validLines.some((l) => !l.variantId && !fallbackVariantId);
    if (missingVariant) {
      toast({ type: "warning", title: "Product / Service Required", message: "Select a product or service item on each line." });
      return;
    }

    try {
      setSubmitting(true);
      const res = await apiFetch<any>("/sales/invoices", {
        method: "POST",
        body: JSON.stringify({
          customerId: orig.customer?.id,
          invoiceType: InvoiceType.DEBIT_NOTE,
          relatedInvoiceId: orig.id,
          invoiceDate: debitDate,
          dueDate: debitDate,
          placeOfSupplyCode: posCode,
          billingAddress: orig.billingAddress || undefined,
          reference: referenceNumber.trim() || undefined,
          notes: remarks.trim() || undefined,
          saveAsDraft,
          reasonCode,
          deliveryMetadata: { debitNoteReason: reasonCode },
          items: validLines.map((l) => ({
            variantId: l.variantId || fallbackVariantId,
            quantity: l.qty,
            unitPrice: l.rateNum,
            discountAmount: l.disc,
            gstRate: l.gst,
            unitName: l.unit || "PCS",
            isTaxInclusive: false,
          })),
        }),
      });
      const created = res?.data || res;
      toast({
        type: "success",
        title: saveAsDraft ? "Debit Note Draft Saved" : "Debit Note Posted",
        message: `${created?.invoiceNumber || "Debit Note"} created successfully.`,
      });
      router.push(`/sales/${created?.id || orig.id}`);
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to save Debit Note",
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
          <span className="font-medium text-text-primary">New Sales Debit Note</span>
        </nav>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" size="sm" onClick={() => router.back()} icon={<ArrowLeft className="w-4 h-4" />}>
            Back
          </Button>
          <div>
            <h1 className="font-heading text-2xl font-bold text-text-primary">Sales Debit Note</h1>
            <p className="text-[14px] text-text-secondary">
              Increase customer receivable for underbilling, additional taxable charges, or price differences.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6 min-w-0">
            {/* Section 1: Debit Note Information */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 border-b border-border pb-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">1</span>
                <h2 className="font-heading text-base font-semibold text-text-primary">Debit Note Information</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Debit Note Number</label>
                  <input readOnly value="Auto-generated (DN-XXXX)" className={`${INPUT_CLS} bg-surface-secondary/50 text-text-secondary`} />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Debit Note Date <span className="text-rose-500">*</span></label>
                  <CalendarPicker mode="date" value={debitDate} onChange={setDebitDate} className="[&_button]:h-[44px]" />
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
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Reason <span className="text-rose-500">*</span></label>
                  <SearchableSelect
                    value={reasonCode}
                    onChange={setReasonCode}
                    options={DN_REASONS.map((r) => ({ value: r, label: r, group: "Reason" }))}
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Reference Number</label>
                  <input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="Optional" className={INPUT_CLS} />
                </div>
                <div className="sm:col-span-12">
                  <label className="mb-1.5 block text-[14px] font-medium text-text-primary">Remarks</label>
                  <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional remarks..." className="w-full rounded-lg border border-border bg-surface p-3 text-[14px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
              </div>
            </section>

            {/* Section 2: Original Invoice Reference */}
            {summary && (
              <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-border pb-3">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">2</span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">Original Invoice Reference</h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 rounded-lg border border-border bg-surface-secondary/30 p-4 text-[13px]">
                  <div><div className="text-text-secondary">Invoice #</div><div className="font-semibold">{orig.invoiceNumber}</div></div>
                  <div><div className="text-text-secondary">Invoice Date</div><div className="font-semibold">{String(orig.invoiceDate).slice(0, 10)}</div></div>
                  <div><div className="text-text-secondary">Original Value</div><div className="font-semibold tabular-nums">{formatInr(orig.grandTotal)}</div></div>
                  <div><div className="text-text-secondary">Prev Debited</div><div className="font-semibold tabular-nums">{formatInr(summary.previouslyDebitedAmount)}</div></div>
                  <div><div className="text-text-secondary">Prev Credited</div><div className="font-semibold tabular-nums">{formatInr(summary.previouslyCreditedAmount)}</div></div>
                  <div><div className="text-text-secondary">Outstanding</div><div className="font-semibold tabular-nums text-amber-700">{formatInr(summary.customerOutstanding)}</div></div>
                </div>
              </section>
            )}

            {/* Section 3: Additional Charges / Products */}
            <section className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-700">3</span>
                  <h2 className="font-heading text-base font-semibold text-text-primary">Additional Charges / Products</h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { variantId: "", hsnOrSac: "", description: "", quantity: "1", unit: "PCS", rate: "", discount: "0", gstRate: "18" },
                    ])
                  }
                >
                  Add Line
                </Button>
              </div>

              {loadingSummary ? (
                <p className="py-6 text-center text-[14px] text-text-secondary">Loading invoice reference...</p>
              ) : (
                <div className="space-y-3">
                  {computedLines.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 rounded-lg border border-border bg-surface-secondary/20 p-3 items-end">
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[12px] font-medium text-text-secondary">Product / Service</label>
                        <SearchableSelect
                          value={row.variantId}
                          placeholder="Select product (or leave for service)"
                          onChange={(val) => {
                            const v = variants.find((x) => x.id === val);
                            setLines((prev) =>
                              prev.map((p, i) =>
                                i === idx
                                  ? {
                                      ...p,
                                      variantId: val,
                                      hsnOrSac: v?.hsnCode || p.hsnOrSac,
                                      unit: v?.unit || p.unit,
                                      rate: v ? String(v.rate) : p.rate,
                                      gstRate: v ? String(v.gstRate) : p.gstRate,
                                      description: v?.label || p.description,
                                    }
                                  : p,
                              ),
                            );
                          }}
                          options={variants.map((v) => ({
                            value: v.id,
                            label: v.label,
                            sublabel: `${v.sku} · ${formatInr(v.rate)}`,
                            group: "Products",
                          }))}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[12px] font-medium text-text-secondary">HSN / SAC</label>
                        <input value={row.hsnOrSac} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, hsnOrSac: e.target.value } : x)))} placeholder="HSN/SAC" className={INPUT_CLS} />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block text-[12px] font-medium text-text-secondary">Qty</label>
                        <input type="number" min="0" step="0.001" value={row.quantity} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))} className={`${INPUT_CLS} text-right tabular-nums`} />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[12px] font-medium text-text-secondary">Rate (₹)</label>
                        <input type="number" min="0" step="0.01" value={row.rate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: e.target.value } : x)))} placeholder="0.00" className={`${INPUT_CLS} text-right tabular-nums`} />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block text-[12px] font-medium text-text-secondary">GST %</label>
                        <input type="number" min="0" step="0.01" value={row.gstRate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, gstRate: e.target.value } : x)))} className={`${INPUT_CLS} text-right tabular-nums`} />
                      </div>
                      <div className="sm:col-span-1 text-right">
                        <div className="text-[12px] text-text-secondary">Total</div>
                        <div className="h-[44px] flex items-center justify-end font-semibold tabular-nums">{formatInr(row.total)}</div>
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={lines.length <= 1}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="h-[44px] w-10 flex items-center justify-center rounded-lg text-text-secondary hover:text-rose-600 disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="sm:col-span-12">
                        <input value={row.description} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))} placeholder="Charge / adjustment description..." className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-[13px]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Section 4: Sticky Summary */}
          <aside className="rounded-xl border border-border bg-surface p-6 shadow-sm lg:sticky lg:top-4 space-y-3 text-[14px]">
            <h2 className="font-heading text-lg font-semibold text-text-primary">Debit Note Summary</h2>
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
                <span className="font-semibold text-text-primary">Total Debit Note</span>
                <span className="text-xl font-bold tabular-nums text-text-primary">{formatInr(totals.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-[13px]">
                <span className="text-text-secondary">Updated Customer Receivable</span>
                <span className="tabular-nums font-semibold text-amber-700">{formatInr(totals.updatedReceivable)}</span>
              </div>
            </div>
            <div className="pt-3 space-y-2">
              <Button type="button" variant="primary" className="w-full" loading={submitting} onClick={() => void handleSubmit(false)}>
                Post Debit Note
              </Button>
              <Button type="button" variant="secondary" className="w-full" disabled={submitting} onClick={() => void handleSubmit(true)}>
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
