"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle, ChevronRight, FileMinus, FilePlus, Pencil, Printer, RotateCcw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { TaxInvoicePdfModal } from "@/components/sales/TaxInvoicePdfModal";
import { formatInr } from "@/components/sales/SalesSummaryCard";
import { buildFreightChargeRows } from "@/components/sales/sales-tax-breakdown";

export default function SalesDocumentViewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const id = String(params?.id || "");
  const autoPrint = searchParams.get("print") === "1";

  const [doc, setDoc] = useState<any | null>(null);
  const [taxContext, setTaxContext] = useState<any>({});
  const [adjSummary, setAdjSummary] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [pdfOpen, setPdfOpen] = useState(false);

  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState("");
  const [reversing, setReversing] = useState(false);

  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [settleMethod, setSettleMethod] = useState<"ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE">("ADJUST_OUTSTANDING");
  const [settleAmount, setSettleAmount] = useState("");
  const [settling, setSettling] = useState(false);

  const loadDocument = React.useCallback(async () => {
    if (!id) return;
    const [invRes, taxRes] = await Promise.all([
      apiFetch(`/sales/invoices/${id}`),
      apiFetch("/sales/tax-context").catch(() => ({})),
    ]);
    const loaded = invRes?.data || invRes;
    setDoc(loaded);
    setTaxContext(taxRes?.data || taxRes || {});
    if (
      loaded &&
      (loaded.documentStatus === "POSTED" || loaded.status === "POSTED") &&
      !["CREDIT_NOTE", "DEBIT_NOTE", "QUOTATION", "PROFORMA_INVOICE"].includes(loaded.invoiceType)
    ) {
      const adj = await apiFetch(`/sales/invoices/${id}/adjustment-summary`).catch(() => null);
      setAdjSummary(adj?.data || adj);
    } else {
      setAdjSummary(null);
    }
    return loaded;
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const loaded = await loadDocument();
        if (cancelled) return;
        if (autoPrint && loaded) {
          setPdfOpen(true);
        }
      } catch (err: any) {
        if (!cancelled) {
          toast({
            type: "error",
            title: "Unable to load document",
            message: err?.message || "Document not found.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, autoPrint, toast, loadDocument]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1100px] px-4 sm:px-6 py-8 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-12 text-center space-y-4">
        <h1 className="font-heading text-xl font-semibold text-text-primary">
          Sales document not found
        </h1>
        <Link href="/sales">
          <Button variant="primary">Back to Sales</Button>
        </Link>
      </div>
    );
  }

  const isDraft = doc.documentStatus === "DRAFT" || doc.status === "DRAFT";
  const isCancelled =
    doc.documentStatus === "CANCELLED" ||
    doc.status === "CANCELLED" ||
    Boolean(doc.cancelledAt);
  const isPostedInvoice =
    !isCancelled &&
    (doc.documentStatus === "POSTED" || doc.status === "POSTED") &&
    !["CREDIT_NOTE", "DEBIT_NOTE", "QUOTATION", "PROFORMA_INVOICE"].includes(doc.invoiceType);
  const isBillOfSupply =
    doc.invoiceType === "BILL_OF_SUPPLY" || doc.invoiceType === "NON_GST";
  const isDeliveryChallan = doc.invoiceType === "DELIVERY_CHALLAN";
  const isInterState = Number(doc.igstAmount || 0) > 0;
  const freightCharges = buildFreightChargeRows(doc, {
    isInterState,
    isTaxExempt: isBillOfSupply,
  });

  return (
    <div className="min-h-screen bg-background font-sans">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-6 pt-6 pb-20 space-y-6">
        <nav className="flex items-center gap-1.5 text-[13px] text-text-secondary">
          <Link href="/sales" className="hover:text-text-primary">
            Sales
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-text-tertiary" />
          <span className="font-medium text-text-primary">{doc.invoiceNumber}</span>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push("/sales")}
              className="flex h-[40px] w-[40px] items-center justify-center rounded-lg border border-border bg-surface text-text-primary hover:bg-surface-secondary"
              aria-label="Back to Sales"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-heading text-2xl font-bold text-text-primary">
                  {doc.invoiceNumber}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[13px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <CheckCircle className="w-3.5 h-3.5" />
                  {doc.status}
                </span>
              </div>
              <p className="text-[14px] text-text-secondary">
                {doc.customer?.name || "Customer"} ·{" "}
                {doc.invoiceDate
                  ? new Date(doc.invoiceDate).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  : "—"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isDraft && (
              <Link href={`/sales/${doc.id}/edit`}>
                <Button variant="secondary" icon={<Pencil className="w-4 h-4" />}>
                  Edit Draft
                </Button>
              </Link>
            )}
            {isPostedInvoice && (
              <>
                <Link href={`/sales/credit-notes/new?invoiceId=${doc.id}`}>
                  <Button variant="secondary" icon={<FileMinus className="w-4 h-4" />}>
                    Create Credit Note
                  </Button>
                </Link>
                <Link href={`/sales/debit-notes/new?invoiceId=${doc.id}`}>
                  <Button variant="secondary" icon={<FilePlus className="w-4 h-4" />}>
                    Create Debit Note
                  </Button>
                </Link>
                <Button
                  variant="secondary"
                  icon={<RotateCcw className="w-4 h-4" />}
                  onClick={() => {
                    setReverseReason("");
                    setReverseOpen(true);
                  }}
                >
                  Reverse Invoice
                </Button>
              </>
            )}
            <Button
              variant="primary"
              icon={<Printer className="w-4 h-4" />}
              onClick={() => setPdfOpen(true)}
            >
              View / Print
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-border pb-5">
            <div>
              <div className="text-[13px] text-text-secondary">Customer</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">
                {doc.customer?.name || "—"}
              </div>
            </div>
            <div>
              <div className="text-[13px] text-text-secondary">Document Type</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">
                {String(doc.invoiceType || "").replace(/_/g, " ")}
              </div>
            </div>
            <div>
              <div className="text-[13px] text-text-secondary">Grand Total</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-text-primary">
                {formatInr(Number(doc.grandTotal || 0))}
              </div>
            </div>
            <div>
              <div className="text-[13px] text-text-secondary">Balance Due</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-text-primary">
                {formatInr(
                  Number(
                    doc.outstandingAmount ??
                      doc.balanceAmount ??
                      Math.max(
                        0,
                        Number(doc.grandTotal || 0) - Number(doc.paidAmount || 0),
                      ),
                  ),
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-border text-[13px] font-semibold text-text-secondary">
                  <th className="py-2.5 pr-4">Item</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  {!isBillOfSupply && !isDeliveryChallan && (
                    <>
                      <th className="py-2.5 px-3 text-right">Taxable</th>
                      <th className="py-2.5 px-3 text-right">GST %</th>
                      {isInterState ? (
                        <th className="py-2.5 px-3 text-right">IGST % / Amt</th>
                      ) : (
                        <>
                          <th className="py-2.5 px-3 text-right">CGST % / Amt</th>
                          <th className="py-2.5 px-3 text-right">SGST % / Amt</th>
                        </>
                      )}
                    </>
                  )}
                  <th className="py-2.5 pl-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {(doc.items || []).map((item: any) => {
                  const gstRate = Number(item.gstRate || 0);
                  const halfRate = gstRate / 2;
                  return (
                    <tr key={item.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-text-primary">
                          {item.variant?.product?.name || item.description || "Item"}
                        </div>
                        {item.variant?.sku && (
                          <div className="text-[13px] text-text-secondary">
                            {item.variant.sku}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {Number(item.quantity)} {item.unitName || ""}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatInr(Number(item.unitPrice || 0))}
                      </td>
                      {!isBillOfSupply && !isDeliveryChallan && (
                        <>
                          <td className="py-3 px-3 text-right tabular-nums">
                            {formatInr(Number(item.taxableValue || 0))}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">
                            {gstRate.toFixed(2)}%
                          </td>
                          {isInterState ? (
                            <td className="py-3 px-3 text-right tabular-nums">
                              {gstRate.toFixed(2)}% / {formatInr(Number(item.igstAmount || 0))}
                            </td>
                          ) : (
                            <>
                              <td className="py-3 px-3 text-right tabular-nums">
                                {halfRate.toFixed(2)}% / {formatInr(Number(item.cgstAmount || 0))}
                              </td>
                              <td className="py-3 px-3 text-right tabular-nums">
                                {halfRate.toFixed(2)}% / {formatInr(Number(item.sgstAmount || 0))}
                              </td>
                            </>
                          )}
                        </>
                      )}
                      <td className="py-3 pl-3 text-right font-semibold tabular-nums">
                        {formatInr(Number(item.totalAmount || 0))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!isDeliveryChallan && freightCharges.length > 0 && (
            <div className="space-y-2 border-t border-border pt-5">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-text-secondary">
                Freight / Extra Charges GST Breakdown
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[12px] font-semibold text-text-secondary">
                      <th className="py-2 pr-4">Charge</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3 text-right">GST %</th>
                      {isInterState ? (
                        <th className="py-2 px-3 text-right">IGST % / Amt</th>
                      ) : (
                        <>
                          <th className="py-2 px-3 text-right">CGST % / Amt</th>
                          <th className="py-2 px-3 text-right">SGST % / Amt</th>
                        </>
                      )}
                      <th className="py-2 pl-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {freightCharges.map((charge) => (
                      <tr key={charge.id}>
                        <td className="py-2.5 pr-4 font-medium text-text-primary">
                          {charge.label}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatInr(charge.taxableAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {charge.gstRate.toFixed(2)}%
                        </td>
                        {isInterState ? (
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            {charge.igstRate.toFixed(2)}% / {formatInr(charge.igstAmount)}
                          </td>
                        ) : (
                          <>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {charge.cgstRate.toFixed(2)}% / {formatInr(charge.cgstAmount)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {charge.sgstRate.toFixed(2)}% / {formatInr(charge.sgstAmount)}
                            </td>
                          </>
                        )}
                        <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">
                          {formatInr(charge.totalAmount)}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-border font-semibold text-text-primary">
                      <td className="py-2.5 pr-4">Total Freight / Charges</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatInr(
                          freightCharges.reduce(
                            (sum, charge) => sum + charge.taxableAmount,
                            0,
                          ),
                        )}
                      </td>
                      <td className="py-2.5 px-3" />
                      {isInterState ? (
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatInr(
                            freightCharges.reduce(
                              (sum, charge) => sum + charge.igstAmount,
                              0,
                            ),
                          )}
                        </td>
                      ) : (
                        <>
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            {formatInr(
                              freightCharges.reduce(
                                (sum, charge) => sum + charge.cgstAmount,
                                0,
                              ),
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            {formatInr(
                              freightCharges.reduce(
                                (sum, charge) => sum + charge.sgstAmount,
                                0,
                              ),
                            )}
                          </td>
                        </>
                      )}
                      <td className="py-2.5 pl-3 text-right tabular-nums">
                        {formatInr(
                          freightCharges.reduce(
                            (sum, charge) => sum + charge.totalAmount,
                            0,
                          ),
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {isPostedInvoice && adjSummary && (
          <div className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-[16px] font-semibold text-text-primary">
                  Invoice Adjustments History
                </h2>
                <p className="text-[13px] text-text-secondary">
                  Linked Credit Notes and Debit Notes issued against {doc.invoiceNumber}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[13px]">
                <span>
                  Credited:{" "}
                  <strong className="tabular-nums text-amber-700">
                    {formatInr(adjSummary.previouslyCreditedAmount || 0)}
                  </strong>
                </span>
                <span>
                  Debited:{" "}
                  <strong className="tabular-nums text-blue-700">
                    {formatInr(adjSummary.previouslyDebitedAmount || 0)}
                  </strong>
                </span>
                <span>
                  Remaining Adjustable:{" "}
                  <strong className="tabular-nums text-emerald-700">
                    {formatInr(adjSummary.remainingAdjustableAmount || 0)}
                  </strong>
                </span>
              </div>
            </div>

            {(adjSummary.adjustments || []).length === 0 ? (
              <p className="text-[13px] text-text-secondary">
                No credit notes or debit notes have been issued against this invoice yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[12px] font-semibold uppercase text-text-secondary">
                      <th className="py-2 pr-3">Document No.</th>
                      <th className="py-2 px-2">Type</th>
                      <th className="py-2 px-2">Date</th>
                      <th className="py-2 px-2">Reason</th>
                      <th className="py-2 px-2 text-right">Amount</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 pl-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(adjSummary.adjustments || []).map((adj: any) => {
                      const remainingCredit =
                        Number(adj.grandTotal || 0) - Number(adj.settledAmount || 0);
                      const canSettle =
                        adj.invoiceType === "CREDIT_NOTE" &&
                        adj.status !== "CANCELLED" &&
                        adj.documentStatus !== "DRAFT" &&
                        remainingCredit > 0.01;
                      return (
                        <tr key={adj.id}>
                          <td className="py-2.5 pr-3 font-medium text-text-primary">
                            <Link href={`/sales/${adj.id}`} className="text-primary hover:underline">
                              {adj.invoiceNumber}
                            </Link>
                          </td>
                          <td className="py-2.5 px-2">
                            {adj.invoiceType === "CREDIT_NOTE" ? "Credit Note" : "Debit Note"}
                          </td>
                          <td className="py-2.5 px-2 text-text-secondary">
                            {new Date(adj.invoiceDate).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </td>
                          <td className="py-2.5 px-2 text-text-secondary">
                            {adj.reasonCode || "—"}
                          </td>
                          <td className="py-2.5 px-2 text-right font-semibold tabular-nums">
                            {formatInr(adj.grandTotal || 0)}
                          </td>
                          <td className="py-2.5 px-2">
                            <span className="rounded-full bg-surface-secondary px-2 py-0.5 text-[11px] font-medium">
                              {adj.settlementStatus || adj.documentStatus || adj.status}
                            </span>
                          </td>
                          <td className="py-2.5 pl-2 text-right">
                            {canSettle ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setSettleTarget(adj);
                                  setSettleMethod("ADJUST_OUTSTANDING");
                                  setSettleAmount(String(remainingCredit.toFixed(2)));
                                }}
                              >
                                Settle ({formatInr(remainingCredit)})
                              </Button>
                            ) : (
                              <Link
                                href={`/sales/${adj.id}`}
                                className="text-[12px] font-medium text-primary hover:underline"
                              >
                                View
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        isOpen={reverseOpen}
        onClose={() => !reversing && setReverseOpen(false)}
        title={`Reverse ${doc.invoiceNumber}`}
      >
        <div className="space-y-4">
          <p className="text-[14px] text-text-secondary">
            Reversing a posted invoice creates an equal and opposite journal reversal and restores inventory. Provide a reason to continue.
          </p>
          <textarea
            rows={3}
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder="Reason for reversing this invoice..."
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-[14px]"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReverseOpen(false)} disabled={reversing}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={reversing}
              onClick={async () => {
                if (!reverseReason.trim()) {
                  toast({ type: "warning", title: "Reason required" });
                  return;
                }
                setReversing(true);
                try {
                  await apiFetch(`/sales/invoices/${doc.id}/cancel`, {
                    method: "POST",
                    body: JSON.stringify({ reason: reverseReason.trim() }),
                  });
                  toast({ type: "success", title: "Invoice reversed" });
                  setReverseOpen(false);
                  await loadDocument();
                } catch (err: any) {
                  toast({
                    type: "error",
                    title: "Reversal failed",
                    message: err?.message || "Unable to reverse invoice.",
                  });
                } finally {
                  setReversing(false);
                }
              }}
            >
              {reversing ? "Reversing..." : "Confirm Reversal"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(settleTarget)}
        onClose={() => !settling && setSettleTarget(null)}
        title={`Settle Credit Note ${settleTarget?.invoiceNumber || ""}`}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[13px] font-medium">Settlement Method</label>
            <select
              value={settleMethod}
              onChange={(e) => setSettleMethod(e.target.value as any)}
              className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-[14px]"
            >
              <option value="ADJUST_OUTSTANDING">Adjust Against Customer Outstanding</option>
              <option value="CASH_REFUND">Cash Refund</option>
              <option value="BANK_REFUND">Bank Refund</option>
              <option value="CREDIT_BALANCE">Maintain Customer Credit Balance</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[13px] font-medium">Amount (₹)</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-right text-[14px] tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSettleTarget(null)} disabled={settling}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={settling}
              onClick={async () => {
                if (!settleTarget) return;
                setSettling(true);
                try {
                  await apiFetch(`/sales/invoices/${settleTarget.id}/settle-credit`, {
                    method: "POST",
                    body: JSON.stringify({
                      settlementMethod: settleMethod,
                      amount: Number(settleAmount || 0),
                      allocateToInvoiceId:
                        settleMethod === "ADJUST_OUTSTANDING" ? doc.id : undefined,
                    }),
                  });
                  toast({ type: "success", title: "Credit note settled" });
                  setSettleTarget(null);
                  await loadDocument();
                } catch (err: any) {
                  toast({
                    type: "error",
                    title: "Settlement failed",
                    message: err?.message || "Unable to settle credit note.",
                  });
                } finally {
                  setSettling(false);
                }
              }}
            >
              {settling ? "Settling..." : "Confirm Settlement"}
            </Button>
          </div>
        </div>
      </Modal>

      <TaxInvoicePdfModal
        isOpen={pdfOpen}
        onClose={() => setPdfOpen(false)}
        invoice={doc}
        seller={{
          name: taxContext.businessName,
          gstin: taxContext.gstin,
          address: taxContext.address,
          stateCode: taxContext.stateCode,
        }}
      />
    </div>
  );
}
