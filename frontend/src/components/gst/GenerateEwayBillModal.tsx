"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronDown, Loader2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  calculatePincodeDistanceKm,
  formatStateCodeLabel,
  normalizeVehicleNumber,
  validateEwbDistance,
  validateEwbPincode,
  validateTransporterId,
  validateVehicleNumber,
} from "@/lib/eway-bill-validation";

import { SampleEwayBillRecord } from "./SampleEwayBillModal";

export interface EwayBillTargetInvoice {
  id: string;
  invoiceNumber: string;
  invoiceType: string;
  customerGstin: string | null;
  posCode: string;
  grandTotal: number;
  sellerGstin: string;
  sellerPincode?: string;
  buyerPincode?: string;
  deliveryMetadata?: Record<string, any>;
}

interface GenerateEwayBillModalProps {
  invoice: EwayBillTargetInvoice | null;
  onClose: () => void;
  onGenerated: (
    invoiceNumber: string,
    record?: SampleEwayBillRecord,
  ) => void | Promise<void>;
  formatCurrency: (n: number) => string;
}

const CONTROL_CLS =
  "h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary placeholder:text-text-tertiary transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40";
const CONTROL_ERROR_CLS =
  "border-red-500 focus:border-red-500 focus:ring-red-500/30";
const LABEL_CLS =
  "mb-1.5 flex min-h-[20px] items-center text-sm font-medium text-text-primary";

export function GenerateEwayBillModal({
  invoice,
  onClose,
  onGenerated,
  formatCurrency,
}: GenerateEwayBillModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  const [supplyType, setSupplyType] = useState<"OUTWARD" | "INWARD">("OUTWARD");
  const [subSupplyType, setSubSupplyType] = useState("1");
  const [fromPincode, setFromPincode] = useState("");
  const [toPincode, setToPincode] = useState("");
  const [distanceKm, setDistanceKm] = useState("");
  const [calculatedDistance, setCalculatedDistance] = useState<number | null>(null);
  const [distanceLoading, setDistanceLoading] = useState(false);
  const [distanceManuallyEdited, setDistanceManuallyEdited] = useState(false);

  const [transportMode, setTransportMode] = useState<"ROAD" | "RAIL" | "AIR" | "SHIP">("ROAD");
  const [vehicleType, setVehicleType] = useState<"R" | "O">("R");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [transporterId, setTransporterId] = useState("");
  const [transporterName, setTransporterName] = useState("");
  const [transDocNo, setTransDocNo] = useState("");
  const [transDocDate, setTransDocDate] = useState("");

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reset form state whenever a new invoice opens
  useEffect(() => {
    if (!invoice) return;
    const meta = invoice.deliveryMetadata || {};
    setSupplyType(
      String(meta.supplyType || "").toUpperCase() === "INWARD" ||
        invoice.invoiceType === "SALES_RETURN"
        ? "INWARD"
        : "OUTWARD",
    );
    setSubSupplyType(
      String(meta.subSupplyType || (invoice.invoiceType === "SALES_RETURN" ? 7 : 1)),
    );
    setFromPincode(String(meta.fromPincode || invoice.sellerPincode || ""));
    setToPincode(String(meta.toPincode || invoice.buyerPincode || ""));
    const existingDist = meta.distanceKm ? String(meta.distanceKm) : "";
    setDistanceKm(existingDist);
    setCalculatedDistance(existingDist ? Number(existingDist) : null);
    setDistanceManuallyEdited(false);
    setTransportMode(
      (["ROAD", "RAIL", "AIR", "SHIP"].includes(String(meta.transportMode || "").toUpperCase())
        ? String(meta.transportMode).toUpperCase()
        : "ROAD") as "ROAD" | "RAIL" | "AIR" | "SHIP",
    );
    setVehicleType(String(meta.vehicleType || "R").toUpperCase() === "O" ? "O" : "R");
    setVehicleNumber(normalizeVehicleNumber(String(meta.vehicleNumber || "")));
    setTransporterId(String(meta.transporterId || "").trim().toUpperCase());
    setTransporterName(String(meta.transporterName || ""));
    setTransDocNo(String(meta.transDocNo || ""));
    setTransDocDate(String(meta.transDocDate || ""));
    setTouched({});
    setApiError(null);
  }, [invoice]);

  // Esc key & focus trap inside modal
  useEffect(() => {
    if (!invoice) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const container = modalRef.current;
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = container?.querySelector<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), input:not([disabled])',
      );
      firstFocusable?.focus();
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && container) {
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      prevActive?.focus?.();
    };
  }, [invoice, onClose]);

  const fromCheck = useMemo(
    () => validateEwbPincode(fromPincode, "From Pincode"),
    [fromPincode],
  );
  const toCheck = useMemo(
    () => validateEwbPincode(toPincode, "To Pincode"),
    [toPincode],
  );

  // Debounced (400 ms) pincode distance lookup
  useEffect(() => {
    if (!invoice) return;
    if (fromCheck.error || toCheck.error || !fromCheck.lookup || !toCheck.lookup) {
      setDistanceLoading(false);
      setCalculatedDistance(null);
      return;
    }
    setDistanceLoading(true);
    const timer = window.setTimeout(() => {
      const est = calculatePincodeDistanceKm(fromCheck.lookup!.pincode, toCheck.lookup!.pincode);
      setCalculatedDistance(est);
      if (est !== null && !distanceManuallyEdited) {
        setDistanceKm(String(est));
      }
      setDistanceLoading(false);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [invoice, fromCheck.error, toCheck.error, fromCheck.lookup, toCheck.lookup, distanceManuallyEdited]);

  const sellerStateCode = useMemo(() => {
    const gstin = (invoice?.sellerGstin || "").trim();
    return /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : null;
  }, [invoice?.sellerGstin]);

  const posStateCode = useMemo(() => {
    const gstin = (invoice?.customerGstin || "").trim();
    if (/^\d{2}/.test(gstin)) return gstin.slice(0, 2);
    return String(invoice?.posCode || "").trim().padStart(2, "0");
  }, [invoice?.customerGstin, invoice?.posCode]);

  const posLabel = useMemo(() => formatStateCodeLabel(posStateCode), [posStateCode]);

  const fromStateWarning = useMemo(() => {
    if (!fromCheck.lookup || !sellerStateCode) return null;
    if (fromCheck.lookup.stateCode !== sellerStateCode) {
      return `From Pincode belongs to ${formatStateCodeLabel(fromCheck.lookup.stateCode)}, which differs from Branch GSTIN state ${formatStateCodeLabel(sellerStateCode)}.`;
    }
    return null;
  }, [fromCheck.lookup, sellerStateCode]);

  const toStateWarning = useMemo(() => {
    if (!toCheck.lookup || !posStateCode) return null;
    if (toCheck.lookup.stateCode !== posStateCode) {
      return `To Pincode belongs to ${toCheck.lookup.stateName}, but Place of Supply is ${formatStateCodeLabel(posStateCode)}.`;
    }
    return null;
  }, [toCheck.lookup, posStateCode]);

  const distanceError = useMemo(
    () => validateEwbDistance(distanceKm, calculatedDistance),
    [distanceKm, calculatedDistance],
  );
  const vehicleError = useMemo(
    () => (transportMode === "ROAD" ? validateVehicleNumber(vehicleNumber) : null),
    [transportMode, vehicleNumber],
  );
  const transporterIdError = useMemo(
    () => validateTransporterId(transporterId),
    [transporterId],
  );

  const roadPairMissing =
    transportMode === "ROAD" && !vehicleNumber.trim() && !transporterId.trim();
  const transDocNoError =
    transportMode !== "ROAD" && !transDocNo.trim()
      ? "Transport Doc No. is required."
      : null;
  const transDocDateError =
    transportMode !== "ROAD" && !transDocDate.trim()
      ? "Transport Doc Date is required."
      : null;

  const isFormValid =
    !fromCheck.error &&
    !toCheck.error &&
    !distanceLoading &&
    !distanceError &&
    !vehicleError &&
    !transporterIdError &&
    !roadPairMissing &&
    !transDocNoError &&
    !transDocDateError;

  const markTouched = (field: string) =>
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({
      fromPincode: true,
      toPincode: true,
      distanceKm: true,
      vehicleNumber: true,
      transporterId: true,
      transDocNo: true,
      transDocDate: true,
    });
    if (!invoice || !isFormValid) return;

    setSubmitting(true);
    setApiError(null);
    try {
      const res: any = await apiFetch(`/reports/e-compliance/${invoice.id}/eway-bill`, {
        method: "POST",
        body: JSON.stringify({
          generationMode: "MOCK",
          supplyType,
          subSupplyType: Number(subSupplyType || 1),
          fromPincode: fromPincode.trim(),
          toPincode: toPincode.trim(),
          transportMode,
          distanceKm: Number(distanceKm),
          vehicleType: transportMode === "ROAD" ? vehicleType : undefined,
          vehicleNumber: transportMode === "ROAD" ? normalizeVehicleNumber(vehicleNumber) : undefined,
          transporterId: transporterId.trim().toUpperCase() || undefined,
          transporterName: transporterName.trim() || undefined,
          transDocNo: transportMode !== "ROAD" ? transDocNo.trim().toUpperCase() : undefined,
          transDocDate: transportMode !== "ROAD" ? transDocDate.trim() : undefined,
        }),
      });
      const created: SampleEwayBillRecord | undefined = res?.data || res;
      onClose();
      await onGenerated(invoice.invoiceNumber, created);
    } catch (err: any) {
      setApiError(err?.message || "NIC E-Way Bill generation failed. Please verify the inputs.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted || !invoice || typeof document === "undefined") return null;

  const [posCodePart, posNamePart] = posLabel.includes("–")
    ? [posLabel.split("–")[0].trim(), posLabel.split("–").slice(1).join("–").trim()]
    : [posLabel, ""];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ewb-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-modal"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface-secondary/50 px-5 py-3.5">
          <div className="min-w-0">
            <h3
              id="ewb-modal-title"
              className="truncate text-base font-semibold text-text-primary"
            >
              Generate E-Way Bill (Part A &amp; B) — {invoice.invoiceNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-secondary hover:text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body + Sticky Footer */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {apiError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{apiError}</span>
              </div>
            )}

            {/* 3-Column Consignment Summary Card */}
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-surface-secondary/40 p-3.5 sm:grid-cols-3">
              <div className="min-w-0">
                <div className="text-sm text-text-secondary">Document</div>
                <div className="mt-0.5 truncate text-sm font-semibold text-text-primary">
                  {invoice.invoiceNumber}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-sm text-text-secondary">Consignment Value</div>
                <div className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary">
                  {formatCurrency(invoice.grandTotal)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-sm text-text-secondary">Place of Supply</div>
                <div
                  className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-text-primary"
                  title={posLabel}
                >
                  <span className="whitespace-nowrap">{posCodePart}</span>
                  {posNamePart && (
                    <>
                      <span>–</span>
                      <span className="truncate">{posNamePart}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Mock Mode Notice */}
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
              <strong>Mock Mode:</strong> Generates a realistic{" "}
              <span className="font-semibold">SAMPLE – NOT VALID FOR MOVEMENT OF GOODS</span>{" "}
              Form EWB-01 preview from your invoice/challan data. No official GST/NIC API call is made.
            </div>

            {/* Supply Type & Sub-Supply Type */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ewb-supply-type" className={LABEL_CLS}>
                  Supply Type <span className="ml-1 text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="ewb-supply-type"
                    value={supplyType}
                    onChange={(e) =>
                      setSupplyType(e.target.value === "INWARD" ? "INWARD" : "OUTWARD")
                    }
                    className={`${CONTROL_CLS} appearance-none pr-9`}
                  >
                    <option value="OUTWARD">Outward</option>
                    <option value="INWARD">Inward</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                </div>
              </div>

              <div>
                <label htmlFor="ewb-sub-supply" className={LABEL_CLS}>
                  Sub-Supply Type / Reason <span className="ml-1 text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="ewb-sub-supply"
                    value={subSupplyType}
                    onChange={(e) => setSubSupplyType(e.target.value)}
                    className={`${CONTROL_CLS} appearance-none pr-9`}
                  >
                    <option value="1">1 — Supply</option>
                    <option value="2">2 — Export</option>
                    <option value="3">3 — Job Work</option>
                    <option value="4">4 — SKD / CKD / Lots</option>
                    <option value="5">5 — Recipient Not Known</option>
                    <option value="6">6 — For Own Use</option>
                    <option value="7">7 — Sales Return</option>
                    <option value="8">8 — Others</option>
                    <option value="10">10 — Line Sales</option>
                    <option value="12">12 — Exhibition or Fairs</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                </div>
              </div>
            </div>

            {/* Row: From Pincode, To Pincode, Distance (km) */}
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="ewb-from-pin" className={LABEL_CLS}>
                  From Pincode <span className="ml-1 text-red-500">*</span>
                </label>
                <input
                  id="ewb-from-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="620001"
                  value={fromPincode}
                  aria-invalid={Boolean(touched.fromPincode && fromCheck.error)}
                  aria-describedby="ewb-from-pin-msg"
                  onBlur={() => markTouched("fromPincode")}
                  onChange={(e) => {
                    setFromPincode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setDistanceManuallyEdited(false);
                  }}
                  className={`${CONTROL_CLS} tabular-nums ${
                    touched.fromPincode && fromCheck.error ? CONTROL_ERROR_CLS : ""
                  }`}
                />
                <div id="ewb-from-pin-msg" className="mt-1 space-y-0.5 text-xs">
                  {touched.fromPincode && fromCheck.error ? (
                    <p className="text-sm text-red-600">{fromCheck.error}</p>
                  ) : fromCheck.lookup ? (
                    <p className="text-text-secondary">{fromCheck.lookup.regionHint}</p>
                  ) : null}
                  {fromStateWarning && (
                    <p className="text-amber-600 dark:text-amber-400">{fromStateWarning}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="ewb-to-pin" className={LABEL_CLS}>
                  To Pincode <span className="ml-1 text-red-500">*</span>
                </label>
                <input
                  id="ewb-to-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit pincode"
                  value={toPincode}
                  aria-invalid={Boolean(touched.toPincode && toCheck.error)}
                  aria-describedby="ewb-to-pin-msg"
                  onBlur={() => markTouched("toPincode")}
                  onChange={(e) => {
                    setToPincode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setDistanceManuallyEdited(false);
                  }}
                  className={`${CONTROL_CLS} tabular-nums ${
                    touched.toPincode && toCheck.error ? CONTROL_ERROR_CLS : ""
                  }`}
                />
                <div id="ewb-to-pin-msg" className="mt-1 space-y-0.5 text-xs">
                  {touched.toPincode && toCheck.error ? (
                    <p className="text-sm text-red-600">{toCheck.error}</p>
                  ) : toCheck.lookup ? (
                    <p className="text-text-secondary">{toCheck.lookup.regionHint}</p>
                  ) : null}
                  {toStateWarning && (
                    <p className="text-amber-600 dark:text-amber-400">{toStateWarning}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="ewb-distance" className={LABEL_CLS}>
                  Distance (km) <span className="ml-1 text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="ewb-distance"
                    type="text"
                    inputMode="numeric"
                    placeholder="e.g. 320"
                    value={distanceKm}
                    aria-invalid={Boolean(touched.distanceKm && distanceError)}
                    aria-describedby="ewb-distance-msg"
                    onBlur={() => markTouched("distanceKm")}
                    onChange={(e) => {
                      setDistanceManuallyEdited(true);
                      setDistanceKm(e.target.value.replace(/\D/g, ""));
                    }}
                    className={`${CONTROL_CLS} pr-9 tabular-nums ${
                      touched.distanceKm && distanceError ? CONTROL_ERROR_CLS : ""
                    }`}
                  />
                  {distanceLoading && (
                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-text-tertiary" />
                  )}
                </div>
                <div id="ewb-distance-msg" className="mt-1 text-xs">
                  {touched.distanceKm && distanceError ? (
                    <p className="text-sm text-red-600">{distanceError}</p>
                  ) : calculatedDistance !== null ? (
                    <p className="text-text-secondary">
                      Auto-calculated: {calculatedDistance} km (±10% override)
                    </p>
                  ) : (
                    <p className="text-text-tertiary">Integer 1–4000 km</p>
                  )}
                </div>
              </div>
            </div>

            {/* Row: Transport Mode & (Road) Vehicle Type */}
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ewb-mode" className={LABEL_CLS}>
                  Transport Mode <span className="ml-1 text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="ewb-mode"
                    value={transportMode}
                    onChange={(e) =>
                      setTransportMode(e.target.value as "ROAD" | "RAIL" | "AIR" | "SHIP")
                    }
                    className={`${CONTROL_CLS} appearance-none pr-9`}
                  >
                    <option value="ROAD">Road</option>
                    <option value="RAIL">Rail</option>
                    <option value="AIR">Air</option>
                    <option value="SHIP">Ship</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                </div>
              </div>

              {transportMode === "ROAD" && (
                <div>
                  <label htmlFor="ewb-vehicle-type" className={LABEL_CLS}>
                    Vehicle Type <span className="ml-1 text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="ewb-vehicle-type"
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as "R" | "O")}
                      className={`${CONTROL_CLS} appearance-none pr-9`}
                    >
                      <option value="R">Regular (200 km / day)</option>
                      <option value="O">Over Dimensional Cargo — ODC (20 km / day)</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                  </div>
                </div>
              )}
            </div>

            {/* Conditional Part B Fields */}
            {transportMode === "ROAD" ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ewb-vehicle-no" className={LABEL_CLS}>
                      Vehicle Number
                    </label>
                    <input
                      id="ewb-vehicle-no"
                      type="text"
                      placeholder="TN01AB1234"
                      value={vehicleNumber}
                      aria-invalid={Boolean(
                        (touched.vehicleNumber || touched.transporterId) &&
                          (vehicleError || roadPairMissing),
                      )}
                      aria-describedby="ewb-vehicle-msg"
                      onBlur={() => markTouched("vehicleNumber")}
                      onChange={(e) => setVehicleNumber(normalizeVehicleNumber(e.target.value))}
                      className={`${CONTROL_CLS} uppercase ${
                        (touched.vehicleNumber || touched.transporterId) &&
                        (vehicleError || roadPairMissing)
                          ? CONTROL_ERROR_CLS
                          : ""
                      }`}
                    />
                    <div id="ewb-vehicle-msg" className="mt-1 text-xs">
                      {touched.vehicleNumber && vehicleError ? (
                        <p className="text-sm text-red-600">{vehicleError}</p>
                      ) : (
                        <p className="text-text-tertiary">
                          Format: TN01AB1234 or 22BH1234AA
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ewb-transporter-id" className={LABEL_CLS}>
                      Transporter ID
                    </label>
                    <input
                      id="ewb-transporter-id"
                      type="text"
                      maxLength={15}
                      placeholder="15-char GSTIN or TRANSIN"
                      value={transporterId}
                      aria-invalid={Boolean(
                        (touched.transporterId || touched.vehicleNumber) &&
                          (transporterIdError || roadPairMissing),
                      )}
                      aria-describedby="ewb-trans-id-msg"
                      onBlur={() => markTouched("transporterId")}
                      onChange={(e) =>
                        setTransporterId(e.target.value.replace(/\s+/g, "").toUpperCase())
                      }
                      className={`${CONTROL_CLS} uppercase ${
                        (touched.transporterId || touched.vehicleNumber) &&
                        (transporterIdError || roadPairMissing)
                          ? CONTROL_ERROR_CLS
                          : ""
                      }`}
                    />
                    <div id="ewb-trans-id-msg" className="mt-1 text-xs">
                      {touched.transporterId && transporterIdError ? (
                        <p className="text-sm text-red-600">{transporterIdError}</p>
                      ) : (
                        <p className="text-text-tertiary">
                          15-char GSTIN/TRANSIN{" "}
                          {!vehicleNumber.trim() ? "(required for Part A)" : "(optional)"}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                <p
                  className={`text-xs ${
                    (touched.vehicleNumber || touched.transporterId) && roadPairMissing
                      ? "text-sm font-medium text-red-600"
                      : "text-text-secondary"
                  }`}
                >
                  Vehicle No. or Transporter ID required
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="ewb-doc-no" className={LABEL_CLS}>
                    Transport Doc No. <span className="ml-1 text-red-500">*</span>
                  </label>
                  <input
                    id="ewb-doc-no"
                    type="text"
                    placeholder="RR / AWB / BOL No"
                    value={transDocNo}
                    aria-invalid={Boolean(touched.transDocNo && transDocNoError)}
                    aria-describedby="ewb-doc-no-msg"
                    onBlur={() => markTouched("transDocNo")}
                    onChange={(e) => setTransDocNo(e.target.value.toUpperCase())}
                    className={`${CONTROL_CLS} uppercase ${
                      touched.transDocNo && transDocNoError ? CONTROL_ERROR_CLS : ""
                    }`}
                  />
                  {touched.transDocNo && transDocNoError && (
                    <p id="ewb-doc-no-msg" className="mt-1 text-sm text-red-600">
                      {transDocNoError}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="ewb-doc-date" className={LABEL_CLS}>
                    Transport Doc Date <span className="ml-1 text-red-500">*</span>
                  </label>
                  <input
                    id="ewb-doc-date"
                    type="date"
                    value={transDocDate}
                    aria-invalid={Boolean(touched.transDocDate && transDocDateError)}
                    aria-describedby="ewb-doc-date-msg"
                    onBlur={() => markTouched("transDocDate")}
                    onChange={(e) => setTransDocDate(e.target.value)}
                    className={`${CONTROL_CLS} ${
                      touched.transDocDate && transDocDateError ? CONTROL_ERROR_CLS : ""
                    }`}
                  />
                  {touched.transDocDate && transDocDateError && (
                    <p id="ewb-doc-date-msg" className="mt-1 text-sm text-red-600">
                      {transDocDateError}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="ewb-transporter-id-nonroad" className={LABEL_CLS}>
                    Transporter ID
                  </label>
                  <input
                    id="ewb-transporter-id-nonroad"
                    type="text"
                    maxLength={15}
                    placeholder="15-char GSTIN or TRANSIN"
                    value={transporterId}
                    aria-invalid={Boolean(touched.transporterId && transporterIdError)}
                    aria-describedby="ewb-trans-id-nonroad-msg"
                    onBlur={() => markTouched("transporterId")}
                    onChange={(e) =>
                      setTransporterId(e.target.value.replace(/\s+/g, "").toUpperCase())
                    }
                    className={`${CONTROL_CLS} uppercase ${
                      touched.transporterId && transporterIdError ? CONTROL_ERROR_CLS : ""
                    }`}
                  />
                  <div id="ewb-trans-id-nonroad-msg" className="mt-1 text-xs">
                    {touched.transporterId && transporterIdError ? (
                      <p className="text-sm text-red-600">{transporterIdError}</p>
                    ) : (
                      <p className="text-text-tertiary">GSTIN / TRANSIN (optional)</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Transporter Name */}
            <div>
              <label htmlFor="ewb-transporter-name" className={LABEL_CLS}>
                Transporter Name
              </label>
              <input
                id="ewb-transporter-name"
                type="text"
                placeholder="Transporter or logistics company name (optional)"
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
                className={CONTROL_CLS}
              />
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-surface px-5 py-3.5">
            <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!isFormValid || submitting}
              loading={submitting}
            >
              Generate Sample E-Way Bill
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
