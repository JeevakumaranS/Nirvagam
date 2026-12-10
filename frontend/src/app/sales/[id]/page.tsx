"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle, ChevronRight, Pencil, Printer } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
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
  const [loading, setLoading] = useState(true);
  const [pdfOpen, setPdfOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [invRes, taxRes] = await Promise.all([
          apiFetch(`/sales/invoices/${id}`),
          apiFetch("/sales/tax-context").catch(() => ({})),
        ]);
        if (cancelled) return;
        const loaded = invRes?.data || invRes;
        setDoc(loaded);
        setTaxContext(taxRes?.data || taxRes || {});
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
  }, [id, autoPrint, toast]);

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
                {formatInr(Number(doc.balanceAmount ?? 0))}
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
      </div>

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
