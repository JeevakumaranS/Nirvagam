"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Download,
  ExternalLink,
  Printer,
  RefreshCw,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

export interface SampleEwayBillRecord {
  id: string;
  sourceDocumentId: string;
  sourceDocumentType: string;
  sampleReferenceNumber: string;
  generationMode: "MOCK" | "OFFICIAL";
  status: string;
  generatedAt: string;
  documentSnapshot: {
    watermark: string;
    isSample: boolean;
    generationMode: "MOCK" | "OFFICIAL";
    sampleReferenceNumber: string;
    generatedAt: string;
    illustrativeValidUpto: string;
    documentType: string;
    sourceDocumentType: string;
    documentNumber: string;
    documentDate: string;
    consignor: {
      name: string;
      gstin: string | null;
      address: string;
      city?: string | null;
      state: string;
      stateCode: string;
      pincode: string;
    };
    consignee: {
      name: string;
      gstin: string | null;
      address: string;
      city?: string | null;
      state: string;
      stateCode: string;
      pincode: string;
    };
    dispatchFrom?: {
      name: string;
      gstin: string | null;
      address: string;
      state: string;
      stateCode: string;
      pincode: string;
    } | null;
    shipTo?: {
      name: string;
      gstin: string | null;
      address: string;
      state: string;
      stateCode: string;
      pincode: string;
    } | null;
    items: Array<{
      slNo: number;
      productName: string;
      description?: string | null;
      hsnCode: string;
      quantity: number;
      unit: string;
      taxableValue: number;
      gstRate: number;
      cgstAmount: number;
      sgstAmount: number;
      igstAmount: number;
      totalAmount: number;
    }>;
    totals: {
      totalTaxableValue: number;
      cgstAmount: number;
      sgstAmount: number;
      igstAmount: number;
      totalTax: number;
      roundOff: number;
      additionalCharges: number;
      totalInvoiceValue: number;
    };
  };
  transportDetails: {
    supplyType: "OUTWARD" | "INWARD";
    subSupplyType: number;
    subSupplyTypeLabel: string;
    fromPincode: string;
    toPincode: string;
    distanceKm: number;
    transportMode: "ROAD" | "RAIL" | "AIR" | "SHIP";
    transporterId?: string;
    transporterName?: string;
    transDocNo?: string;
    transDocDate?: string;
    vehicleNumber?: string;
    vehicleType: "R" | "O";
  };
}

interface SampleEwayBillModalProps {
  record: SampleEwayBillRecord | null;
  onClose: () => void;
  onRegenerate: () => void;
  formatCurrency: (n: number) => string;
}

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const fmtDate = (iso?: string | null) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export function SampleEwayBillModal({
  record,
  onClose,
  onRegenerate,
  formatCurrency,
}: SampleEwayBillModalProps) {
  const [mounted, setMounted] = useState(false);
  const [history, setHistory] = useState<SampleEwayBillRecord[]>([]);
  const [activeRecord, setActiveRecord] = useState<SampleEwayBillRecord | null>(
    record,
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setActiveRecord(record);
    if (!record?.sourceDocumentId) {
      setHistory([]);
      return;
    }
    let active = true;
    void apiFetch(`/reports/e-compliance/${record.sourceDocumentId}/eway-bills`)
      .then((res: any) => {
        if (!active) return;
        const list = res?.records || res?.data?.records || [];
        if (Array.isArray(list) && list.length > 0) {
          setHistory(list);
        }
      })
      .catch(() => {
        if (active) setHistory([]);
      });
    return () => {
      active = false;
    };
  }, [record]);

  useEffect(() => {
    if (!activeRecord) return;
    const prevTitle = document.title;
    document.title = `${activeRecord.sampleReferenceNumber} - ${activeRecord.documentSnapshot.documentNumber}`;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.title = prevTitle;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeRecord, onClose]);

  if (!mounted || !activeRecord || typeof document === "undefined") {
    return null;
  }

  const snap = activeRecord.documentSnapshot;
  const tr = activeRecord.transportDetails;
  const watermarkText =
    snap.watermark || "SAMPLE – NOT VALID FOR MOVEMENT OF GOODS";

  const handlePrintOrPdf = () => {
    window.print();
  };

  return createPortal(
    <>
      <style>{`
        @media print {
          @page { size: A4; margin: 10mm; }
          body * { visibility: hidden !important; }
          #ewb-sample-print-root,
          #ewb-sample-print-root * {
            visibility: visible !important;
          }
          #ewb-sample-print-root {
            position: static !important;
            left: auto !important;
            top: auto !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: 1px solid #334155 !important;
            overflow: visible !important;
            height: auto !important;
          }
        }
      `}</style>

      <div
        className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/50 p-3 sm:p-6 print:static print:bg-transparent print:p-0"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Sample E-Way Bill ${activeRecord.sampleReferenceNumber}`}
          className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-modal print:max-h-none print:border-none print:shadow-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sticky Toolbar Header (hidden on print) */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-5 py-3.5 print:hidden">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-text-primary truncate">
                  Sample E-Way Bill (Form EWB-01 Preview)
                </h3>
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  MOCK / SAMPLE
                </span>
              </div>
              <p className="mt-0.5 text-xs text-text-secondary">
                Ref: {activeRecord.sampleReferenceNumber} · Document:{" "}
                {snap.documentNumber}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {history.length > 1 && (
                <select
                  aria-label="Select generated sample version"
                  value={activeRecord.id}
                  onChange={(e) => {
                    const found = history.find((h) => h.id === e.target.value);
                    if (found) setActiveRecord(found);
                  }}
                  className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-text-primary"
                >
                  {history.map((h, idx) => (
                    <option key={h.id} value={h.id}>
                      {idx === 0 ? "Latest: " : ""}
                      {h.sampleReferenceNumber} ({h.status})
                    </option>
                  ))}
                </select>
              )}

              <Link
                href={`/sales/${activeRecord.sourceDocumentId}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary hover:bg-surface-secondary"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>View Source {snap.documentType}</span>
              </Link>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRegenerate}
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                className="h-9"
              >
                Regenerate Sample
              </Button>

              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handlePrintOrPdf}
                icon={<Printer className="h-3.5 w-3.5" />}
                className="h-9"
              >
                Print
              </Button>

              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={handlePrintOrPdf}
                icon={<Download className="h-3.5 w-3.5" />}
                className="h-9"
              >
                Download PDF
              </Button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-text-tertiary hover:bg-surface-secondary hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Printable EWB-01 Document */}
          <div className="min-h-0 overflow-y-auto overscroll-contain bg-slate-100 p-4 sm:p-6 dark:bg-slate-900/50 print:overflow-visible print:bg-white print:p-0">
            <div
              id="ewb-sample-print-root"
              className="relative mx-auto max-w-[210mm] border border-slate-400 bg-white p-5 text-slate-900 shadow-sm sm:p-7"
            >
              {/* Prominent Diagonal Watermark */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
              >
                <span className="-rotate-25 select-none text-center text-2xl font-extrabold uppercase tracking-[0.14em] text-amber-600/15 sm:text-4xl">
                  {watermarkText}
                </span>
              </div>

              {/* Top Banner Watermark */}
              <div className="relative mb-4 border-2 border-amber-500 bg-amber-50 px-3 py-2 text-center text-xs font-bold uppercase tracking-wider text-amber-900">
                {watermarkText}
              </div>

              {/* Document Header */}
              <div className="relative flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Government of India · Goods and Services Tax (Form EWB-01 Layout)
                  </div>
                  <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-950">
                    E-WAY BILL
                  </h1>
                  <div className="mt-1 text-xs font-medium text-amber-800">
                    Mock / Sample Document · Status: {activeRecord.status}
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Sample Reference ID (Not an Official EBN)
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-slate-950">
                    {activeRecord.sampleReferenceNumber}
                  </div>
                  <div className="mt-1 text-slate-700">
                    Generated: <span className="font-medium">{fmtDateTime(snap.generatedAt)}</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Illustrative Validity Only: {fmtDateTime(snap.illustrativeValidUpto)}
                  </div>
                </div>
              </div>

              {/* Section 1: Part A — Document & Supply Details */}
              <div className="relative mt-4 border border-slate-300">
                <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                  1. E-Way Bill &amp; Source Document Details (Part A)
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">Document Type:</span>{" "}
                    <span className="font-semibold">{snap.documentType}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Document No.:</span>{" "}
                    <span className="font-semibold">{snap.documentNumber}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Document Date:</span>{" "}
                    <span className="font-semibold">{fmtDate(snap.documentDate)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Supply Type:</span>{" "}
                    <span className="font-semibold">{tr.supplyType}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Sub-Supply / Reason:</span>{" "}
                    <span className="font-semibold">{tr.subSupplyTypeLabel}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Total Invoice Value:</span>{" "}
                    <span className="font-bold tabular-nums">
                      {formatCurrency(snap.totals.totalInvoiceValue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 2: Consignor & Consignee (plus Dispatch / Ship-To when applicable) */}
              <div className="relative mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="border border-slate-300">
                  <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                    2A. From (Consignor / Supplier)
                  </div>
                  <div className="space-y-1 p-3 text-xs">
                    <div className="font-bold text-slate-900">{snap.consignor.name}</div>
                    <div>
                      <span className="text-slate-500">GSTIN:</span>{" "}
                      <span className="font-mono font-semibold">
                        {snap.consignor.gstin || "Unregistered"}
                      </span>
                    </div>
                    <div className="break-words text-slate-700">
                      <span className="text-slate-500">Address:</span> {snap.consignor.address}
                    </div>
                    <div>
                      <span className="text-slate-500">State / PIN:</span>{" "}
                      {snap.consignor.stateCode}
                      {snap.consignor.state ? ` – ${snap.consignor.state}` : ""} · PIN{" "}
                      <span className="font-mono font-medium">{snap.consignor.pincode}</span>
                    </div>
                  </div>
                </div>

                <div className="border border-slate-300">
                  <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                    2B. To (Consignee / Recipient)
                  </div>
                  <div className="space-y-1 p-3 text-xs">
                    <div className="font-bold text-slate-900">{snap.consignee.name}</div>
                    <div>
                      <span className="text-slate-500">GSTIN:</span>{" "}
                      <span className="font-mono font-semibold">
                        {snap.consignee.gstin || "URP (Unregistered)"}
                      </span>
                    </div>
                    <div className="break-words text-slate-700">
                      <span className="text-slate-500">Address:</span> {snap.consignee.address}
                    </div>
                    <div>
                      <span className="text-slate-500">State / PIN:</span>{" "}
                      {snap.consignee.stateCode}
                      {snap.consignee.state ? ` – ${snap.consignee.state}` : ""} · PIN{" "}
                      <span className="font-mono font-medium">{tr.toPincode}</span>
                    </div>
                  </div>
                </div>

                {snap.dispatchFrom && (
                  <div className="border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                      Dispatch From
                    </div>
                    <div className="space-y-1 p-3 text-xs break-words">
                      <div className="font-semibold">{snap.dispatchFrom.name}</div>
                      <div>{snap.dispatchFrom.address}</div>
                    </div>
                  </div>
                )}

                {snap.shipTo && (
                  <div className="border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                      Ship To Address
                    </div>
                    <div className="space-y-1 p-3 text-xs break-words">
                      <div className="font-semibold">{snap.shipTo.name}</div>
                      <div>{snap.shipTo.address}</div>
                      <div>PIN: {snap.shipTo.pincode}</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Goods Details */}
              <div className="relative mt-4 border border-slate-300">
                <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                  3. Goods Details
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-50 text-[11px] font-semibold text-slate-700">
                        <th className="px-2.5 py-2">#</th>
                        <th className="px-2.5 py-2">Product &amp; Description</th>
                        <th className="px-2.5 py-2">HSN</th>
                        <th className="px-2.5 py-2 text-right">Qty &amp; Unit</th>
                        <th className="px-2.5 py-2 text-right">Taxable Value</th>
                        <th className="px-2.5 py-2 text-right">GST %</th>
                        <th className="px-2.5 py-2 text-right">CGST</th>
                        <th className="px-2.5 py-2 text-right">SGST</th>
                        <th className="px-2.5 py-2 text-right">IGST</th>
                        <th className="px-2.5 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {snap.items.map((item) => (
                        <tr key={item.slNo}>
                          <td className="px-2.5 py-2 align-top tabular-nums">
                            {item.slNo}
                          </td>
                          <td className="px-2.5 py-2 align-top break-words">
                            <div className="font-medium text-slate-900">
                              {item.productName}
                            </div>
                            {item.description &&
                              item.description !== item.productName && (
                                <div className="text-[11px] text-slate-600">
                                  {item.description}
                                </div>
                              )}
                          </td>
                          <td className="px-2.5 py-2 align-top font-mono">
                            {item.hsnCode}
                          </td>
                          <td className="px-2.5 py-2 align-top text-right tabular-nums whitespace-nowrap">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="px-2.5 py-2 align-top text-right tabular-nums whitespace-nowrap">
                            {formatCurrency(item.taxableValue)}
                          </td>
                          <td className="px-2.5 py-2 align-top text-right tabular-nums">
                            {item.gstRate}%
                          </td>
                          <td className="px-2.5 py-2 align-top text-right tabular-nums whitespace-nowrap">
                            {formatCurrency(item.cgstAmount)}
                          </td>
                          <td className="px-2.5 py-2 align-top text-right tabular-nums whitespace-nowrap">
                            {formatCurrency(item.sgstAmount)}
                          </td>
                          <td className="px-2.5 py-2 align-top text-right tabular-nums whitespace-nowrap">
                            {formatCurrency(item.igstAmount)}
                          </td>
                          <td className="px-2.5 py-2 align-top text-right font-semibold tabular-nums whitespace-nowrap">
                            {formatCurrency(item.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Totals Breakdown */}
                <div className="grid grid-cols-2 gap-2 border-t border-slate-300 bg-slate-50 px-3 py-2.5 text-xs sm:grid-cols-6">
                  <div>
                    <div className="text-slate-500">Taxable Value</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(snap.totals.totalTaxableValue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">CGST</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(snap.totals.cgstAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">SGST</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(snap.totals.sgstAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">IGST</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(snap.totals.igstAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Other / Round-off</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(
                        snap.totals.additionalCharges + snap.totals.roundOff,
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500">Total Value</div>
                    <div className="text-sm font-bold tabular-nums text-slate-950">
                      {formatCurrency(snap.totals.totalInvoiceValue)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 4: Transportation Details (Part B) */}
              <div className="relative mt-4 border border-slate-300">
                <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                  4. Transportation Details (Part B)
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-slate-500">Transport Mode:</span>{" "}
                    <span className="font-semibold">{tr.transportMode}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Approx. Distance:</span>{" "}
                    <span className="font-semibold tabular-nums">{tr.distanceKm} km</span>
                  </div>
                  <div>
                    <span className="text-slate-500">From PIN:</span>{" "}
                    <span className="font-mono font-semibold">{tr.fromPincode}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Destination PIN:</span>{" "}
                    <span className="font-mono font-semibold">{tr.toPincode}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Vehicle No.:</span>{" "}
                    <span className="font-mono font-semibold">
                      {tr.vehicleNumber || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Vehicle Type:</span>{" "}
                    <span className="font-semibold">
                      {tr.vehicleType === "O"
                        ? "Over Dimensional Cargo (ODC)"
                        : "Regular"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Transporter Name:</span>{" "}
                    <span className="font-semibold">{tr.transporterName || "-"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Transporter GSTIN / TRANSIN:</span>{" "}
                    <span className="font-mono font-semibold">
                      {tr.transporterId || "-"}
                    </span>
                  </div>
                  {tr.transDocNo && (
                    <div>
                      <span className="text-slate-500">Transporter Doc No.:</span>{" "}
                      <span className="font-semibold">{tr.transDocNo}</span>
                    </div>
                  )}
                  {tr.transDocDate && (
                    <div>
                      <span className="text-slate-500">Transporter Doc Date:</span>{" "}
                      <span className="font-semibold">{fmtDate(tr.transDocDate)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Disclaimer */}
              <div className="relative mt-4 border-t border-slate-300 pt-2.5 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Generated in <strong>MOCK MODE</strong> for internal testing only. No official EWB number or NIC QR code is issued.
                </span>
                <span>
                  Illustrative validity: {fmtDateTime(snap.illustrativeValidUpto)} (illustrative only)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
