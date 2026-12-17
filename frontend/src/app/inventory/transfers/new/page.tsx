"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, Plus, Trash2 } from "lucide-react";
import { isUnitDecimalAllowed } from "@nirvagam/shared";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useBranchScope } from "@/lib/branch-context";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Skeleton } from "@/components/ui/skeleton";

type TransferRow = {
  key: string;
  variantId: string;
  quantity: string;
};

const ROW_GRID_STYLE: React.CSSProperties = {
  gridTemplateColumns: "minmax(0,1fr) 120px 150px 40px",
};

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createEmptyRow(): TransferRow {
  return {
    key:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    variantId: "",
    quantity: "1",
  };
}

function isVariantInBranch(variant: any, branchId: string): boolean {
  if (!branchId) return false;
  const hasStockInBranch =
    Array.isArray(variant.stockBalances) &&
    variant.stockBalances.some(
      (sb: any) => sb.branchId === branchId && Number(sb.quantity || 0) > 0,
    );
  if (hasStockInBranch) return true;
  return variant.branchId === branchId || variant.product?.branchId === branchId;
}

function getAvailableQty(variant: any, branchId: string): number {
  if (!branchId || !variant) return 0;
  const match = Array.isArray(variant.stockBalances)
    ? variant.stockBalances.find((sb: any) => sb.branchId === branchId)
    : null;
  return match ? Number(match.quantity || 0) : 0;
}

function formatQtyNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value)
    ? value.toLocaleString("en-IN")
    : value.toFixed(3).replace(/\.?0+$/, "");
}

export default function NewStockTransferPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { selectedBranchId: globalBranchId } = useBranchScope();
  const { toast } = useToast();
  const isHeadOffice = Boolean(user?.isHeadOffice);

  const [branches, setBranches] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [fromBranchId, setFromBranchId] = useState("");
  const [toBranchId, setToBranchId] = useState("");
  const [transferDate, setTransferDate] = useState(todayIsoDate);
  const [reason, setReason] = useState("");
  const [items, setItems] = useState<TransferRow[]>(() => [createEmptyRow()]);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

  const fromBranchRef = useRef<HTMLSelectElement>(null);
  const toBranchRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!authLoading && user && !isHeadOffice) {
      toast({
        type: "error",
        title: "Access restricted",
        message: "Only Head Office users can initiate inter-branch stock transfers.",
      });
      router.replace("/inventory?tab=overview");
    }
  }, [authLoading, user, isHeadOffice, router, toast]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [branchList, variantList] = await Promise.all([
        apiFetch<any[]>("/products/inventory/branches"),
        apiFetch<any[]>("/products/inventory/variants"),
      ]);
      const safeBranches = Array.isArray(branchList) ? branchList : [];
      setBranches(safeBranches);
      setVariants(Array.isArray(variantList) ? variantList : []);
      if (safeBranches.length > 0) {
        const preferred =
          globalBranchId &&
          globalBranchId !== "ALL" &&
          safeBranches.some((b) => b.id === globalBranchId)
            ? globalBranchId
            : safeBranches[0].id;
        setFromBranchId((prev) => prev || preferred);
      }
    } catch (error: any) {
      toast({
        type: "error",
        title: "Failed to load transfer data",
        message: error?.message || "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (isHeadOffice) {
      void loadData();
    }
  }, [isHeadOffice, loadData]);

  const toBranchOptions = useMemo(
    () => branches.filter((b) => b.id !== fromBranchId),
    [branches, fromBranchId],
  );

  const branchVariants = useMemo(() => {
    if (!fromBranchId) return [];
    return variants.filter((v) => isVariantInBranch(v, fromBranchId));
  }, [variants, fromBranchId]);

  const variantById = useMemo(() => {
    const map = new Map<string, any>();
    for (const v of branchVariants) map.set(v.id, v);
    return map;
  }, [branchVariants]);

  const selectedIds = useMemo(
    () => new Set(items.map((r) => r.variantId).filter(Boolean)),
    [items],
  );

  const rowErrors = useMemo(() => {
    return items.map((row) => {
      const variant = row.variantId ? variantById.get(row.variantId) : null;
      const unitSymbol = variant?.unit?.symbol || "units";
      const allowDecimal = isUnitDecimalAllowed(variant?.unit);
      const avail = variant ? getAvailableQty(variant, fromBranchId) : 0;
      const raw = row.quantity.trim();
      const qtyNum = Number(raw);

      let productError = "";
      let qtyError = "";

      if (!row.variantId) {
        productError = "Select a product";
      } else if (!raw || !Number.isFinite(qtyNum) || qtyNum <= 0) {
        qtyError = "Enter a quantity";
      } else if (!allowDecimal && !Number.isInteger(qtyNum)) {
        qtyError = `Whole number required for ${unitSymbol}`;
      } else if (qtyNum > avail) {
        qtyError = `Only ${formatQtyNumber(avail)} ${unitSymbol} available`;
      }

      return {
        productError,
        qtyError,
        avail,
        unitSymbol,
        allowDecimal,
        variant,
        isValid: !productError && !qtyError,
      };
    });
  }, [items, variantById, fromBranchId]);

  const hasRowError = rowErrors.some((e) => !e.isValid);
  const validItemCount = items.filter((r, i) => r.variantId && rowErrors[i]?.isValid).length;

  const blockingMessage = useMemo(() => {
    if (!fromBranchId) return "Select a source branch";
    if (!toBranchId) return "Select a destination branch";
    if (fromBranchId === toBranchId) return "Source and destination branches must differ";
    if (items.some((r) => !r.variantId)) return "Add at least one product";
    if (rowErrors.some((e) => Boolean(e.qtyError))) return "Fix the highlighted quantities";
    return "";
  }, [fromBranchId, toBranchId, items, rowErrors]);

  const canSubmit =
    !submitting &&
    !loading &&
    Boolean(fromBranchId) &&
    Boolean(toBranchId) &&
    fromBranchId !== toBranchId &&
    items.length > 0 &&
    !hasRowError;

  const handleFromBranchChange = (nextFrom: string) => {
    setFromBranchId(nextFrom);
    if (toBranchId === nextFrom) {
      setToBranchId("");
    }
    setItems([createEmptyRow()]);
    setTouched({});
    setSubmitted(false);
  };

  const updateRow = (idx: number, patch: Partial<TransferRow>) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    );
  };

  const addRow = () => {
    setItems((prev) => [...prev, createEmptyRow()]);
  };

  const removeRow = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);

    if (!fromBranchId) {
      fromBranchRef.current?.focus();
      return;
    }
    if (!toBranchId || toBranchId === fromBranchId) {
      toBranchRef.current?.focus();
      return;
    }

    const firstInvalidIdx = rowErrors.findIndex((err) => !err.isValid);
    if (firstInvalidIdx >= 0) {
      const targetId = rowErrors[firstInvalidIdx].productError
        ? `transfer-product-${items[firstInvalidIdx].key}`
        : `transfer-qty-${items[firstInvalidIdx].key}`;
      document.getElementById(targetId)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        fromBranchId,
        toBranchId,
        transferDate,
        reason: reason.trim() || undefined,
        items: items.map((row) => ({
          variantId: row.variantId,
          quantity: Number(row.quantity),
        })),
      };
      await apiFetch("/products/inventory/transfers", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      toast({
        type: "success",
        title: "Stock transferred",
        message:
          items.length > 1
            ? `Transferred ${items.length} products between branches.`
            : "Stock transfer recorded successfully.",
      });
      router.push("/inventory?tab=transfers");
    } catch (error: any) {
      toast({
        type: "error",
        title: "Transfer failed",
        message: error?.message || "Unable to complete stock transfer.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || (!isHeadOffice && user)) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6"
    >
      {/* Header */}
      <header className="flex items-center gap-3">
        <Link
          href="/inventory?tab=transfers"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary transition-colors hover:bg-surface-secondary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>
        <div>
          <h1 className="text-lg font-semibold text-text-primary">
            New stock transfer
          </h1>
          <p className="text-sm text-text-secondary">
            Move stock between branches without changing business-wide inventory.
          </p>
        </div>
      </header>

      {loading ? (
        <div className="space-y-6">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          {/* Section 1: Details */}
          <Card>
            <CardContent className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="transfer-from-branch"
                    className="text-sm font-medium text-text-primary"
                  >
                    From branch <span className="text-danger">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <select
                      ref={fromBranchRef}
                      id="transfer-from-branch"
                      required
                      disabled={submitting}
                      value={fromBranchId}
                      onChange={(e) => handleFromBranchChange(e.target.value)}
                      className={`h-10 w-full cursor-pointer appearance-none rounded-lg border bg-surface pl-3 pr-9 text-sm text-text-primary transition-colors focus:outline-none focus:ring-1 disabled:cursor-not-allowed disabled:opacity-50 ${
                        (submitted || touched.fromBranchId) && !fromBranchId
                          ? "border-danger focus:border-danger focus:ring-danger/25"
                          : "border-border focus:border-accent focus:ring-accent/20"
                      }`}
                    >
                      <option value="">Select branch</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name} · {branch.code}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="transfer-to-branch"
                    className="text-sm font-medium text-text-primary"
                  >
                    To branch <span className="text-danger">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <select
                      ref={toBranchRef}
                      id="transfer-to-branch"
                      required
                      disabled={!fromBranchId || submitting}
                      value={toBranchId}
                      onChange={(e) => {
                        setToBranchId(e.target.value);
                        setTouched((prev) => ({ ...prev, toBranchId: true }));
                      }}
                      className={`h-10 w-full cursor-pointer appearance-none rounded-lg border bg-surface pl-3 pr-9 text-sm text-text-primary transition-colors focus:outline-none focus:ring-1 disabled:cursor-not-allowed disabled:opacity-50 ${
                        (submitted || touched.toBranchId) && !toBranchId
                          ? "border-danger focus:border-danger focus:ring-danger/25"
                          : "border-border focus:border-accent focus:ring-accent/20"
                      }`}
                    >
                      <option value="">
                        {fromBranchId ? "Select branch" : "Select From branch first"}
                      </option>
                      {toBranchOptions.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name} · {branch.code}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="transfer-date"
                    className="text-sm font-medium text-text-primary"
                  >
                    Date <span className="text-danger">*</span>
                  </label>
                  <input
                    id="transfer-date"
                    type="date"
                    required
                    disabled={submitting}
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="transfer-reason"
                  className="text-sm font-medium text-text-primary"
                >
                  Reference / reason{" "}
                  <span className="font-normal text-text-tertiary">(optional)</span>
                </label>
                <input
                  id="transfer-reason"
                  type="text"
                  disabled={submitting}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Monthly branch replenishment or transfer note #TR-104"
                  className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary placeholder:text-text-tertiary transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Items */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
              <div>
                <h2 className="text-sm font-semibold text-text-primary">Items</h2>
                <p className="text-xs text-text-secondary">
                  Only products available in the selected From branch are listed.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  submitting ||
                  !fromBranchId ||
                  items.length >= branchVariants.length
                }
                onClick={addRow}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Add product
              </Button>
            </div>

            <CardContent className="p-0">
              {/* Desktop table header */}
              <div
                style={ROW_GRID_STYLE}
                className="hidden items-center gap-3 border-b border-border bg-surface-secondary/50 px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-text-secondary md:grid"
              >
                <div className="text-left">Product</div>
                <div className="text-right">Available</div>
                <div className="text-right">Qty</div>
                <div />
              </div>

              <div className="divide-y divide-border">
                {items.map((row, idx) => {
                  const err = rowErrors[idx];
                  const showProductError = Boolean(
                    (submitted || touched[`product-${row.key}`]) &&
                      err?.productError,
                  );
                  const showQtyError = Boolean(
                    (submitted || touched[`qty-${row.key}`] || row.variantId) &&
                      err?.qtyError,
                  );
                  const rowErrorText = showQtyError
                    ? err.qtyError
                    : showProductError
                      ? err.productError
                      : "";

                  const productOptions = branchVariants.map((variant) => {
                    const avail = getAvailableQty(variant, fromBranchId);
                    const unitSym = variant.unit?.symbol || "";
                    const label = variant.attributeSearch
                      ? `${variant.productName} · ${variant.attributeSearch}`
                      : variant.productName;
                    const alreadyUsedElsewhere =
                      variant.id !== row.variantId && selectedIds.has(variant.id);
                    return {
                      value: variant.id,
                      label,
                      sublabel: `SKU: ${variant.sku} · Avail: ${formatQtyNumber(avail)} ${unitSym}`.trim(),
                      keywords: `${variant.productName} ${variant.attributeSearch || ""} ${variant.sku} ${variant.barcode || ""}`,
                      disabled: alreadyUsedElsewhere,
                    };
                  });

                  const productSelect = (
                    <SearchableSelect
                      id={`transfer-product-${row.key}`}
                      aria-label={`Product row ${idx + 1}`}
                      disabled={!fromBranchId || submitting}
                      value={row.variantId}
                      options={productOptions}
                      placeholder={
                        fromBranchId
                          ? branchVariants.length > 0
                            ? "Search & select product..."
                            : "No products in selected branch"
                          : "Select From branch first"
                      }
                      searchPlaceholder="Search by name, SKU, barcode..."
                      emptyMessage="No matching products in this branch"
                      aria-invalid={showProductError}
                      onChange={(variantId) => {
                        const nextVariant = variantById.get(variantId);
                        const nextAllowDecimal = isUnitDecimalAllowed(
                          nextVariant?.unit,
                        );
                        setTouched((prev) => ({
                          ...prev,
                          [`product-${row.key}`]: true,
                        }));
                        updateRow(idx, {
                          variantId,
                          quantity:
                            !nextAllowDecimal && row.quantity.includes(".")
                              ? "1"
                              : row.quantity || "1",
                        });
                      }}
                    />
                  );

                  const availableText = err?.variant
                    ? `${formatQtyNumber(err.avail)} ${err.unitSymbol}`
                    : "—";

                  const qtyInput = (
                    <div className="relative">
                      <input
                        id={`transfer-qty-${row.key}`}
                        type="number"
                        min={err?.allowDecimal ? "0.001" : "1"}
                        step={err?.allowDecimal ? "0.001" : "1"}
                        disabled={!row.variantId || submitting}
                        value={row.quantity}
                        aria-invalid={showQtyError}
                        onBlur={() =>
                          setTouched((prev) => ({
                            ...prev,
                            [`qty-${row.key}`]: true,
                          }))
                        }
                        onChange={(e) =>
                          updateRow(idx, { quantity: e.target.value })
                        }
                        className={`h-10 w-full rounded-lg border bg-surface pl-3 pr-14 text-right text-sm tabular-nums text-text-primary transition-colors focus:outline-none focus:ring-1 disabled:cursor-not-allowed disabled:opacity-50 ${
                          showQtyError
                            ? "border-danger focus:border-danger focus:ring-danger/25"
                            : "border-border focus:border-accent focus:ring-accent/20"
                        }`}
                      />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-text-secondary">
                        {err?.variant ? err.unitSymbol : ""}
                      </span>
                    </div>
                  );

                  const removeButton = (
                    <button
                      type="button"
                      disabled={items.length <= 1 || submitting}
                      aria-label="Remove item"
                      onClick={() => removeRow(idx)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-danger/10 hover:text-danger focus:outline-none focus:ring-1 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-secondary"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  );

                  return (
                    <div key={row.key} className="px-5 py-3">
                      {/* Desktop: 4 direct grid children */}
                      <div
                        style={ROW_GRID_STYLE}
                        className="hidden items-center gap-3 md:grid"
                      >
                        {productSelect}
                        <span className="text-right text-sm font-medium tabular-nums text-text-secondary">
                          {availableText}
                        </span>
                        {qtyInput}
                        <div className="flex justify-center">{removeButton}</div>
                      </div>

                      {/* Mobile: stacked block */}
                      <div className="space-y-3 md:hidden">
                        <div>
                          <span className="mb-1 block text-xs font-medium text-text-secondary">
                            Product
                          </span>
                          {productSelect}
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-xs text-text-secondary">
                            Avail:{" "}
                            <span className="font-medium tabular-nums text-text-primary">
                              {availableText}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-36">{qtyInput}</div>
                            {removeButton}
                          </div>
                        </div>
                      </div>

                      {rowErrorText && (
                        <p role="alert" className="mt-1.5 text-xs text-danger">
                          {rowErrorText}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Footer (normal flow) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-xs text-text-secondary">
              {blockingMessage ||
                `${validItemCount} ${validItemCount === 1 ? "item" : "items"} ready`}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => router.push("/inventory?tab=transfers")}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={!canSubmit}
              >
                {submitting ? "Saving…" : "Save transfer"}
              </Button>
            </div>
          </div>
        </>
      )}
    </form>
  );
}
