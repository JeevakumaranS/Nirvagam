"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { formatSupplierDisplayName } from "@/lib/formatters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyState,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { PurchaseDocKind } from "@/components/purchases/purchase-document-drawer";
import { PurchasePrintModal } from "@/components/purchases/purchase-print-modal";
import {
  Plus,
  RefreshCw,
  Search,
  Printer,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  XCircle,
  Send,
  Eye,
  FileMinus,
  FilePlus,
  RotateCcw,
} from "lucide-react";

type MainTab =
  | "invoices"
  | "requests"
  | "orders"
  | "grns";

function PurchasesPageInner() {
  const { t } = useI18n();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab");
  const validTab: MainTab =
    initialTab === "invoices" ||
    initialTab === "requests" ||
    initialTab === "orders" ||
    initialTab === "grns"
      ? initialTab
      : "requests";
  const [tab, setTab] = useState<MainTab>(validTab);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const pageSize = 10;

  const [rows, setRows] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [branchStateCode, setBranchStateCode] = useState("33");
  const [cancelRequest, setCancelRequest] = useState<{ url: string } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [viewingRequest, setViewingRequest] = useState<any | null>(null);

  // Print modal
  const [printState, setPrintState] = useState<{
    open: boolean;
    type: "PO" | "GRN" | "INVOICE";
    id: string | null;
  }>({
    open: false,
    type: "INVOICE",
    id: null,
  });

  const loadMasterData = useCallback(async () => {
    try {
      const [suppRes, prodRes, branchesRes] = await Promise.all([
        apiFetch("/suppliers"),
        apiFetch("/products"),
        apiFetch("/products/inventory/branches"),
      ]);
      setSuppliers(suppRes?.data || (Array.isArray(suppRes) ? suppRes : []));
      setProducts(prodRes?.data || (Array.isArray(prodRes) ? prodRes : []));
      const branches = branchesRes?.data || (Array.isArray(branchesRes) ? branchesRes : []);
      if (branches?.[0]?.stateCode) setBranchStateCode(branches[0].stateCode);
    } catch {}
  }, []);

  const loadTabList = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch(`/purchases/${tab}`, { params: { search } });
      setRows(res?.data || (Array.isArray(res) ? res : []));
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to load data",
        message: err.message,
      });
    } finally {
      setLoading(false);
    }
  }, [tab, search, toast]);

  const [viewingRequest, setViewingRequest] = useState<any | null>(null);
  const [viewingInvoiceAdj, setViewingInvoiceAdj] = useState<{
    invoice: any;
    summary: any | null;
    loading: boolean;
  } | null>(null);
  const [settleAdjTarget, setSettleAdjTarget] = useState<any | null>(null);
  const [settleAdjMethod, setSettleAdjMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [settleAdjAmount, setSettleAdjAmount] = useState("");
  const [settlingAdj, setSettlingAdj] = useState(false);

  const openInvoiceAdjustments = async (invoiceRow: any) => {
    setViewingInvoiceAdj({ invoice: invoiceRow, summary: null, loading: true });
    try {
      const res = await apiFetch<any>(
        `/purchases/invoices/${invoiceRow.id}/adjustment-summary`,
      );
      setViewingInvoiceAdj({
        invoice: invoiceRow,
        summary: res?.data || res,
        loading: false,
      });
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to load adjustments",
        message: err?.message || "Unable to fetch adjustment summary.",
      });
      setViewingInvoiceAdj(null);
    }
  };

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  const [viewingRequest, setViewingRequest] = useState<any | null>(null);
  const [viewingInvoiceAdj, setViewingInvoiceAdj] = useState<{
    invoice: any;
    summary: any | null;
    loading: boolean;
  } | null>(null);
  const [settleAdjTarget, setSettleAdjTarget] = useState<any | null>(null);
  const [settleAdjMethod, setSettleAdjMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [settleAdjAmount, setSettleAdjAmount] = useState("");
  const [settlingAdj, setSettlingAdj] = useState(false);

  const openInvoiceAdjustments = async (invoiceRow: any) => {
    setViewingInvoiceAdj({ invoice: invoiceRow, summary: null, loading: true });
    try {
      const res = await apiFetch<any>(
        `/purchases/invoices/${invoiceRow.id}/adjustment-summary`,
      );
      setViewingInvoiceAdj({
        invoice: invoiceRow,
        summary: res?.data || res,
        loading: false,
      });
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to load adjustments",
        message: err?.message || "Unable to fetch adjustment summary.",
      });
      setViewingInvoiceAdj(null);
    }
  };

  useEffect(() => {
    loadTabList();
  }, [loadTabList]);

  const [viewingRequest, setViewingRequest] = useState<any | null>(null);
  const [viewingInvoiceAdj, setViewingInvoiceAdj] = useState<{
    invoice: any;
    summary: any | null;
    loading: boolean;
  } | null>(null);
  const [settleAdjTarget, setSettleAdjTarget] = useState<any | null>(null);
  const [settleAdjMethod, setSettleAdjMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [settleAdjAmount, setSettleAdjAmount] = useState("");
  const [settlingAdj, setSettlingAdj] = useState(false);

  const openInvoiceAdjustments = async (invoiceRow: any) => {
    setViewingInvoiceAdj({ invoice: invoiceRow, summary: null, loading: true });
    try {
      const res = await apiFetch<any>(
        `/purchases/invoices/${invoiceRow.id}/adjustment-summary`,
      );
      setViewingInvoiceAdj({
        invoice: invoiceRow,
        summary: res?.data || res,
        loading: false,
      });
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to load adjustments",
        message: err?.message || "Unable to fetch adjustment summary.",
      });
      setViewingInvoiceAdj(null);
    }
  };

  useEffect(() => {
    setPage(1);
    setOpenMenuId(null);
  }, [tab, search, statusFilter, dateFilter]);

  const [viewingRequest, setViewingRequest] = useState<any | null>(null);
  const [viewingInvoiceAdj, setViewingInvoiceAdj] = useState<{
    invoice: any;
    summary: any | null;
    loading: boolean;
  } | null>(null);
  const [settleAdjTarget, setSettleAdjTarget] = useState<any | null>(null);
  const [settleAdjMethod, setSettleAdjMethod] = useState<
    "ADJUST_OUTSTANDING" | "CASH_REFUND" | "BANK_REFUND" | "CREDIT_BALANCE"
  >("ADJUST_OUTSTANDING");
  const [settleAdjAmount, setSettleAdjAmount] = useState("");
  const [settlingAdj, setSettlingAdj] = useState(false);

  const openInvoiceAdjustments = async (invoiceRow: any) => {
    setViewingInvoiceAdj({ invoice: invoiceRow, summary: null, loading: true });
    try {
      const res = await apiFetch<any>(
        `/purchases/invoices/${invoiceRow.id}/adjustment-summary`,
      );
      setViewingInvoiceAdj({
        invoice: invoiceRow,
        summary: res?.data || res,
        loading: false,
      });
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to load adjustments",
        message: err?.message || "Unable to fetch adjustment summary.",
      });
      setViewingInvoiceAdj(null);
    }
  };

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [openMenuId]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return rows.filter((row) => {
      if (statusFilter !== "ALL" && row.status !== statusFilter) return false;

      if (dateFilter !== "ALL") {
        const rawDate =
          row.invoiceDate || row.orderDate || row.grnDate || row.requestDate || row.createdAt;
        const rowTime = rawDate ? new Date(rawDate).getTime() : 0;
        if (!rowTime) return false;
        if (dateFilter === "TODAY" && rowTime < startOfToday) return false;
        if (dateFilter === "7D" && rowTime < startOfToday - 6 * 86400000) return false;
        if (dateFilter === "30D" && rowTime < startOfToday - 29 * 86400000) return false;
        if (dateFilter === "MONTH" && rowTime < startOfMonth) return false;
      }

      if (q) {
        const docNo = String(
          row.docNo ||
            row.invoiceNumber ||
            row.orderNumber ||
            row.grnNumber ||
            row.requestNumber ||
            "",
        ).toLowerCase();
        const suppName = String(
          formatSupplierDisplayName(row.supplier) || row.department || "",
        ).toLowerCase();
        const billNo = String(row.supplierBillNumber || "").toLowerCase();
        if (!docNo.includes(q) && !suppName.includes(q) && !billNo.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [rows, search, statusFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage]);

  const openNewDoc = (
    kind: PurchaseDocKind,
    mode: "DIRECT" | "AGAINST_PO_GRN" = "DIRECT",
    prefill: any = null,
  ) => {
    const slugMap: Record<PurchaseDocKind, string> = {
      PR: "request",
      PO: "order",
      GRN: "grn",
      INVOICE: "invoice",
    };
    if (typeof window !== "undefined") {
      if (prefill) {
        sessionStorage.setItem("nirvagam_purchase_prefill", JSON.stringify(prefill));
      } else {
        sessionStorage.removeItem("nirvagam_purchase_prefill");
      }
    }
    router.push(`/purchases/${slugMap[kind]}?mode=${mode}`);
  };

  const runAction = async (url: string, successTitle: string, body?: any) => {
    try {
      await apiFetch(url, {
        method: "POST",
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      toast({ type: "success", title: successTitle });
      loadTabList();
    } catch (err: any) {
      toast({ type: "error", title: "Action failed", message: err.message });
    }
  };

  const handleCancel = (url: string) => {
    setCancelReason("");
    setCancelRequest({ url });
  };

  const closeCancelModal = () => {
    if (cancelSubmitting) return;
    setCancelRequest(null);
    setCancelReason("");
  };

  const submitCancellation = async (event: React.FormEvent) => {
    event.preventDefault();
    const reason = cancelReason.trim();
    if (!reason) {
      toast({
        type: "warning",
        title: "Reason required",
        message: "Enter a reason before cancelling this document.",
      });
      return;
    }
    if (!cancelRequest) return;

    setCancelSubmitting(true);
    try {
      await apiFetch(cancelRequest.url, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setCancelRequest(null);
      setCancelReason("");
      toast({ type: "success", title: "Document cancelled" });
      await loadTabList();
    } catch (err: any) {
      toast({ type: "error", title: "Cancellation failed", message: err.message });
    } finally {
      setCancelSubmitting(false);
    }
  };

  const statusBadge = (status: string) => {
    const variant =
      status === "APPROVED" ||
      status === "ORDER_PLACED" ||
      status === "POSTED" ||
      status === "PAID" ||
      status === "FULLY_RECEIVED"
        ? "success"
        : status === "CANCELLED" || status === "REJECTED"
          ? "danger"
          : status === "PENDING_APPROVAL" ||
              status === "PARTIALLY_PAID" ||
              status === "PARTIALLY_RECEIVED"
            ? "warning"
            : "neutral";
    const labelMap: Record<string, string> = {
      APPROVED: "Approved",
      ORDER_PLACED: "Order Placed",
      POSTED: "Posted",
      PAID: "Paid",
      FULLY_RECEIVED: "Fully Received",
      PENDING_APPROVAL: "Pending",
      PARTIALLY_PAID: "Partially Paid",
      PARTIALLY_RECEIVED: "Partially Received",
      REJECTED: "Rejected",
      CANCELLED: "Cancelled",
      DRAFT: "Draft",
    };
    return (
      <Badge size="sm" variant={variant} className="rounded-full px-2.5 py-0.5 text-[11px] font-medium">
        {labelMap[status] || status}
      </Badge>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-text-primary tracking-tight">
            {t("page_purchasesTitle")}
          </h1>
          <p className="text-xs text-text-secondary mt-0.5">
            {t("page_purchasesSub")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={loadTabList}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            className="h-9"
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => openNewDoc("INVOICE", "DIRECT")}
            icon={<Plus className="w-3.5 h-3.5" />}
            className="h-9"
          >
            Direct Purchase Invoice
          </Button>
          {tab === "requests" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openNewDoc("PR")}
              icon={<Plus className="w-3.5 h-3.5" />}
              className="h-9"
            >
              New Purchase Request
            </Button>
          )}
          {tab === "orders" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openNewDoc("PO")}
              icon={<Plus className="w-3.5 h-3.5" />}
              className="h-9"
            >
              New Purchase Order
            </Button>
          )}
          {tab === "grns" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openNewDoc("GRN")}
              icon={<Plus className="w-3.5 h-3.5" />}
              className="h-9"
            >
              New GRN
            </Button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="border-b border-border flex flex-wrap gap-1 sm:gap-2">
        {[
          { id: "requests", label: "Purchase Requests (PR)" },
          { id: "orders", label: "Purchase Orders (PO)" },
          { id: "grns", label: "Goods Received (GRN)" },
          { id: "invoices", label: "Purchase Invoices" },
        ].map((tItem) => {
          const active = tab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => {
                setTab(tItem.id as MainTab);
                setStatusFilter("ALL");
              }}
              className={`relative px-3.5 py-2.5 text-xs font-medium transition-colors border-b-2 -mb-px ${
                active
                  ? "border-accent text-accent font-semibold"
                  : "border-transparent text-text-secondary hover:text-text-primary hover:border-border"
              }`}
            >
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* Main Card: Search, Filters, Table, Pagination */}
      <div className="rounded-xl border border-border bg-surface shadow-subtle overflow-hidden">
        {/* Search & Filters */}
        <div className="p-3.5 border-b border-border/70 bg-surface-secondary/30 flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          <div className="flex-1 min-w-0">
            <Input
              placeholder="Search document number or supplier..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              prefixIcon={<Search className="w-4 h-4" />}
              className="h-9 rounded-lg text-xs"
            />
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary focus:outline-none focus:border-accent"
            >
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_APPROVAL">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="ORDER_PLACED">Order Placed</option>
              <option value="PARTIALLY_RECEIVED">Partially Received</option>
              <option value="FULLY_RECEIVED">Fully Received</option>
              <option value="POSTED">Posted</option>
              <option value="PAID">Paid</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <select
              aria-label="Filter by date range"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary focus:outline-none focus:border-accent"
            >
              <option value="ALL">All Dates</option>
              <option value="TODAY">Today</option>
              <option value="7D">Last 7 Days</option>
              <option value="30D">Last 30 Days</option>
              <option value="MONTH">This Month</option>
            </select>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="p-4 space-y-2.5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-surface-secondary/40">
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Document</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Supplier</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Date</TableHead>
                {tab !== "requests" && (
                  <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider">Total</TableHead>
                )}
                <TableHead className="text-center text-[11px] font-semibold uppercase tracking-wider">Status</TableHead>
                <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedRows.length === 0 ? (
                <TableEmptyState message={`No ${tab} records found.`} />
              ) : (
                paginatedRows.map((row) => {
                  const canSubmitDraft =
                    (tab === "requests" || tab === "orders") && row.status === "DRAFT";
                  const canCancelDoc =
                    ["requests", "orders", "grns", "invoices"].includes(tab) &&
                    ["DRAFT", "PENDING_APPROVAL"].includes(row.status);
                  const canPrintDoc = ["orders", "grns", "invoices"].includes(tab);
                  const hasRequestOverflowMenu =
                    tab === "requests" && (canSubmitDraft || canCancelDoc);

                  return (
                    <TableRow
                      key={row.id}
                      className="hover:bg-surface-secondary/40 transition-colors"
                    >
                      <TableCell className="py-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-sm font-semibold text-accent tabular-nums">
                              {row.docNo ||
                                row.invoiceNumber ||
                                row.orderNumber ||
                                row.grnNumber ||
                                row.requestNumber}
                            </span>
                            {row.mode && (
                              <Badge
                                size="sm"
                                variant="neutral"
                                className="text-[9px]"
                              >
                                {row.mode}
                              </Badge>
                            )}
                          </div>
                          {row.supplierBillNumber && (
                            <div className="text-[11px] text-text-tertiary mt-0.5">
                              Bill: {row.supplierBillNumber}
                            </div>
                          )}
                          {tab === "orders" &&
                            (row.purchaseRequest?.docNo || row.purchaseRequest?.requestNumber) && (
                              <div className="text-[11px] text-text-tertiary mt-0.5">
                                From {row.purchaseRequest.docNo || row.purchaseRequest.requestNumber}
                              </div>
                            )}
                          {tab === "grns" &&
                            (row.purchaseOrder?.docNo || row.purchaseOrder?.orderNumber) && (
                              <div className="text-[11px] text-text-tertiary mt-0.5">
                                From {row.purchaseOrder.docNo || row.purchaseOrder.orderNumber}
                              </div>
                            )}
                          {tab === "invoices" &&
                            (row.grnLinks?.length ||
                              row.purchaseOrder?.docNo ||
                              row.purchaseOrder?.orderNumber) && (
                              <div className="text-[11px] text-text-tertiary mt-0.5">
                                From{" "}
                                {row.grnLinks?.length
                                  ? row.grnLinks
                                      .map((l: any) => l.grn?.docNo || l.grn?.grnNumber)
                                      .filter(Boolean)
                                      .join(", ")
                                  : row.purchaseOrder?.docNo || row.purchaseOrder?.orderNumber}
                              </div>
                            )}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-xs text-text-primary">
                        {formatSupplierDisplayName(row.supplier) || row.department || "—"}
                      </TableCell>
                      <TableCell className="text-xs font-mono text-text-secondary whitespace-nowrap">
                        {new Date(
                          row.invoiceDate ||
                            row.orderDate ||
                            row.grnDate ||
                            row.requestDate,
                        ).toLocaleDateString("en-GB")}
                      </TableCell>
                      {tab !== "requests" && (
                        <TableCell className="text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                          ₹
                          {Number(
                            row.grandTotal ?? row.totalAmount ?? row.amount ?? 0,
                          ).toFixed(2)}
                          {row.balanceAmount !== undefined &&
                            Number(row.balanceAmount) > 0 && (
                              <div className="text-[10px] text-warning font-normal">
                                Bal: ₹{Number(row.balanceAmount).toFixed(2)}
                              </div>
                            )}
                        </TableCell>
                      )}
                      <TableCell className="text-center">
                        {statusBadge(row.status)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* PR Primary Actions */}
                          {tab === "requests" &&
                            ["APPROVED", "PENDING_APPROVAL"].includes(row.status) &&
                            !row.isConvertedToPo && (
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={convertingId === row.id}
                                onClick={() => {
                                  if (convertingId === row.id) return;
                                  setConvertingId(row.id);
                                  openNewDoc("PO", "AGAINST_PO_GRN", {
                                    purchaseRequestId: row.id,
                                    chainId: row.chainId,
                                    requestNumber: row.docNo || row.requestNumber,
                                    supplierId: row.supplierId,
                                    items: row.items?.map((i: any) => ({
                                      ...i,
                                      sourcePrItemId: i.id,
                                      unitRate: 0,
                                    })),
                                  });
                                }}
                                icon={<ArrowRight className="w-3 h-3" />}
                              >
                                Convert to PO
                              </Button>
                            )}

                          {/* PO Actions */}
                          {tab === "orders" &&
                            (row.status === "ORDER_PLACED" ||
                              row.status === "APPROVED" ||
                              row.status === "PENDING_APPROVAL" ||
                              row.status === "PARTIALLY_RECEIVED") && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  openNewDoc("GRN", "AGAINST_PO_GRN", {
                                    purchaseOrderId: row.id,
                                    chainId: row.chainId,
                                    supplierId: row.supplierId,
                                    items: row.items
                                      ?.filter(
                                        (i: any) =>
                                          Number(i.quantity) >
                                          Number(i.receivedQuantity),
                                      )
                                      .map((i: any) => ({
                                        variantId: i.variantId,
                                        purchaseOrderItemId: i.id,
                                        quantity:
                                          Number(i.quantity) -
                                          Number(i.receivedQuantity),
                                        unitRate: i.unitRate,
                                      })),
                                  })
                                }
                                icon={<ArrowRight className="w-3 h-3" />}
                              >
                                Create GRN
                              </Button>
                            )}

                          {/* GRN Actions */}
                          {tab === "grns" &&
                            row.status === "DRAFT" &&
                            row.purchaseOrder?.status !== "CLOSED" && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  runAction(
                                    `/purchases/grns/${row.id}/post`,
                                    "GRN Posted",
                                  )
                                }
                                icon={<CheckCircle2 className="w-3 h-3" />}
                              >
                                Post GRN
                              </Button>
                            )}
                          {tab === "grns" &&
                            row.status === "POSTED" &&
                            Array.isArray(row.items) &&
                            row.items.some(
                              (i: any) =>
                                !i.isInvoiced &&
                                Number(i.quantity || 0) >
                                  Number(i.invoicedQuantity || 0),
                            ) ? (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                openNewDoc("INVOICE", "AGAINST_PO_GRN", {
                                  purchaseOrderId: row.purchaseOrderId,
                                  grnIds: [row.id],
                                  chainId: row.chainId,
                                  supplierId: row.supplierId,
                                  items: row.items
                                    ?.filter(
                                      (i: any) =>
                                        Number(i.quantity) >
                                        Number(i.invoicedQuantity || 0),
                                    )
                                    .map((i: any) => ({
                                      variantId: i.variantId,
                                      itemName:
                                        i.itemName ||
                                        (i.variant
                                          ? `${i.variant.product?.name || ""} — ${i.variant.name}`
                                          : undefined),
                                      unit: i.unit || "PCS",
                                      grnItemId: i.id,
                                      purchaseOrderItemId:
                                        i.purchaseOrderItemId,
                                      quantity:
                                        Number(i.quantity) -
                                        Number(i.invoicedQuantity || 0),
                                      unitRate: i.unitCost,
                                      taxRate: String(
                                        i.taxRate ??
                                          i.purchaseOrderItem?.taxRate ??
                                          i.variant?.taxRate?.rate ??
                                          i.variant?.product?.taxRate?.rate ??
                                          18,
                                      ),
                                    })),
                                })
                              }
                              icon={<ArrowRight className="w-3 h-3" />}
                            >
                              Create Invoice
                            </Button>
                          ) : tab === "grns" && row.status === "POSTED" ? (
                            <Badge variant="success" size="sm">
                              Invoiced
                            </Badge>
                          ) : null}

                          {/* Invoice Actions */}
                          {tab === "invoices" && row.status === "DRAFT" && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                runAction(
                                  `/purchases/invoices/${row.id}/post`,
                                  "Invoice Posted",
                                )
                              }
                              icon={<CheckCircle2 className="w-3 h-3" />}
                            >
                              Post
                            </Button>
                          )}

                          {tab === "invoices" &&
                            ["APPROVED", "PARTIALLY_PAID", "PAID"].includes(
                              row.status,
                            ) && (
                              <>
                                <button
                                  type="button"
                                  aria-label="Adjustments & History"
                                  title="Adjustments & History"
                                  onClick={() => openInvoiceAdjustments(row)}
                                  className="w-8 h-8 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Create Debit Note"
                                  title="Create Debit Note"
                                  onClick={() =>
                                    router.push(
                                      `/purchases/debit-note?invoiceId=${row.id}`,
                                    )
                                  }
                                  className="w-8 h-8 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-amber-700 transition-colors"
                                >
                                  <FileMinus className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Record Supplier Credit Note"
                                  title="Record Supplier Credit Note"
                                  onClick={() =>
                                    router.push(
                                      `/purchases/supplier-credit-note?invoiceId=${row.id}`,
                                    )
                                  }
                                  className="w-8 h-8 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-emerald-700 transition-colors"
                                >
                                  <FilePlus className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Reverse Purchase Invoice"
                                  title="Reverse Purchase Invoice"
                                  onClick={() =>
                                    handleCancel(
                                      `/purchases/invoices/${row.id}/reverse`,
                                    )
                                  }
                                  className="w-8 h-8 rounded-lg hover:bg-danger/10 flex items-center justify-center text-danger transition-colors"
                                >
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                              </>
                            )}

                          {tab === "requests" && (
                            <button
                              type="button"
                              aria-label="View details"
                              title="View details"
                              onClick={() => setViewingRequest(row)}
                              className="w-8 h-8 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}

                          {tab !== "requests" && canSubmitDraft && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                runAction(
                                  `/purchases/${tab}/${row.id}/submit`,
                                  "PO Submitted",
                                )
                              }
                              icon={<Send className="w-3 h-3" />}
                            >
                              Submit
                            </Button>
                          )}

                          {tab !== "requests" && canPrintDoc && (
                            <button
                              type="button"
                              aria-label="Print"
                              title="Print"
                              onClick={() =>
                                setPrintState({
                                  open: true,
                                  type:
                                    tab === "orders"
                                      ? "PO"
                                      : tab === "grns"
                                        ? "GRN"
                                        : "INVOICE",
                                  id: row.id,
                                })
                              }
                              className="w-8 h-8 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          )}

                          {tab !== "requests" && canCancelDoc && (
                            <button
                              type="button"
                              aria-label="Cancel document"
                              title="Cancel"
                              onClick={() =>
                                handleCancel(`/purchases/${tab}/${row.id}/cancel`)
                              }
                              className="w-8 h-8 rounded-lg hover:bg-danger/10 flex items-center justify-center text-danger transition-colors"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}

                          {hasRequestOverflowMenu && (
                            <div
                              className="relative"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                aria-label="More actions"
                                onClick={() =>
                                  setOpenMenuId((prev) =>
                                    prev === row.id ? null : row.id,
                                  )
                                }
                                className="w-8 h-8 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {openMenuId === row.id && (
                                <div className="absolute right-0 top-full mt-1 w-44 z-30 rounded-xl border border-border bg-surface shadow-modal py-1 text-xs text-left">
                                  {canSubmitDraft && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        runAction(
                                          `/purchases/${tab}/${row.id}/submit`,
                                          "PR Submitted",
                                        );
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-surface-secondary text-text-primary font-medium"
                                    >
                                      <Send className="w-3.5 h-3.5 text-accent" />
                                      <span>Submit</span>
                                    </button>
                                  )}
                                  {canCancelDoc && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handleCancel(
                                          `/purchases/${tab}/${row.id}/cancel`,
                                        );
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-danger/10 text-danger font-medium"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Cancel</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        )}

        {/* Footer Pagination */}
        <div className="px-4 py-3 border-t border-border/70 bg-surface-secondary/20 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
          <div className="tabular-nums">
            {filteredRows.length === 0
              ? "0 records"
              : `Showing ${(safePage - 1) * pageSize + 1}–${Math.min(
                  safePage * pageSize,
                  filteredRows.length,
                )} of ${filteredRows.length} records`}
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                icon={<ChevronLeft className="w-3.5 h-3.5" />}
                className="h-8 px-2.5"
              >
                Prev
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-2.5"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Print Voucher Modal */}
      <PurchasePrintModal
        isOpen={printState.open}
        onClose={() => setPrintState({ ...printState, open: false })}
        documentType={printState.type}
        documentId={printState.id}
      />

      <Modal
        isOpen={Boolean(cancelRequest)}
        onClose={closeCancelModal}
        title="Cancel document"
        description="Provide a reason for cancelling this purchase document."
        maxWidth="md"
      >
        <form onSubmit={submitCancellation} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-medium text-text-primary">
            <span>Cancellation reason *</span>
            <textarea
              autoFocus
              required
              rows={4}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Enter the reason for cancellation..."
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={closeCancelModal}>
              Keep document
            </Button>
            <Button type="submit" variant="danger" loading={cancelSubmitting}>
              Confirm cancellation
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewingRequest)}
        onClose={() => setViewingRequest(null)}
        title={viewingRequest ? `Purchase Request ${viewingRequest.docNo || viewingRequest.requestNumber}` : "Purchase Request Details"}
        description="Purchase request details"
        maxWidth="lg"
      >
        {viewingRequest && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-text-tertiary">Supplier</div>
                <div className="font-medium text-text-primary">{formatSupplierDisplayName(viewingRequest.supplier) || "—"}</div>
              </div>
              <div>
                <div className="text-text-tertiary">Request date</div>
                <div className="text-text-primary">
                  {viewingRequest.requestDate
                    ? new Date(viewingRequest.requestDate).toLocaleDateString()
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-text-tertiary">Department</div>
                <div className="text-text-primary">{viewingRequest.department || "—"}</div>
              </div>
              <div>
                <div className="text-text-tertiary">Status</div>
                <div className="text-text-primary">{viewingRequest.status}</div>
              </div>
            </div>

            <div>
              <h4 className="mb-2 font-semibold text-text-primary">Requested items</h4>
              <div className="grid grid-cols-12 gap-2 px-2.5 pb-1 text-[10px] font-semibold uppercase text-text-tertiary">
                <div className="col-span-9">Item</div>
                <div className="col-span-3 text-right">Quantity</div>
              </div>
              <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {(viewingRequest.items || []).map((item: any) => (
                  <div key={item.id} className="grid grid-cols-12 gap-2 p-2.5">
                    <div className="col-span-9">
                      <div className="font-medium text-text-primary">
                        {item.itemName ||
                          [item.variant?.product?.name, item.variant?.name].filter(Boolean).join(" — ") ||
                          item.description ||
                          "Item"}
                      </div>
                      {item.description && (
                        <div className="mt-0.5 text-[11px] text-text-tertiary">{item.description}</div>
                      )}
                    </div>
                    <div className="col-span-3 text-right text-text-secondary">
                      {item.quantity} {item.unit || ""}
                    </div>
                  </div>
                ))}
                {!viewingRequest.items?.length && (
                  <div className="p-3 text-center text-text-tertiary">No items recorded.</div>
                )}
              </div>
            </div>

            {viewingRequest.notes && (
              <div>
                <div className="text-text-tertiary">Notes</div>
                <p className="mt-1 whitespace-pre-wrap text-text-primary">{viewingRequest.notes}</p>
              </div>
            )}
            <div className="flex justify-end border-t border-border pt-3">
              <Button type="button" variant="secondary" onClick={() => setViewingRequest(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(viewingInvoiceAdj)}
        onClose={() => setViewingInvoiceAdj(null)}
        title={`Invoice Adjustments — ${viewingInvoiceAdj?.invoice?.invoiceNumber || ""}`}
      >
        {viewingInvoiceAdj && (
          <div className="space-y-4 text-sm">
            {viewingInvoiceAdj.loading ? (
              <p className="text-text-secondary">Loading adjustment history...</p>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-border bg-surface-secondary/30 p-3">
                  <div>
                    <div className="text-xs text-text-tertiary">Original Total</div>
                    <div className="font-semibold tabular-nums">
                      ₹{Number(viewingInvoiceAdj.summary?.originalInvoice?.grandTotal || 0).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-tertiary">Adjusted</div>
                    <div className="font-semibold tabular-nums text-amber-700">
                      ₹{Number(viewingInvoiceAdj.summary?.previouslyAdjustedAmount || 0).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-tertiary">Remaining Adjustable</div>
                    <div className="font-semibold tabular-nums text-emerald-700">
                      ₹{Number(viewingInvoiceAdj.summary?.remainingAdjustableAmount || 0).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-tertiary">Supplier Outstanding</div>
                    <div className="font-semibold tabular-nums">
                      ₹{Number(viewingInvoiceAdj.summary?.supplierOutstanding || 0).toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<FileMinus className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const invId = viewingInvoiceAdj.invoice.id;
                      setViewingInvoiceAdj(null);
                      router.push(`/purchases/debit-note?invoiceId=${invId}`);
                    }}
                  >
                    Create Debit Note
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<FilePlus className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const invId = viewingInvoiceAdj.invoice.id;
                      setViewingInvoiceAdj(null);
                      router.push(`/purchases/supplier-credit-note?invoiceId=${invId}`);
                    }}
                  >
                    Record Supplier Credit Note
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const invId = viewingInvoiceAdj.invoice.id;
                      setViewingInvoiceAdj(null);
                      handleCancel(`/purchases/invoices/${invId}/reverse`);
                    }}
                  >
                    Reverse Invoice
                  </Button>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
                  {(viewingInvoiceAdj.summary?.adjustments || []).length === 0 ? (
                    <div className="p-4 text-center text-text-tertiary">
                      No debit notes or supplier credit notes recorded yet.
                    </div>
                  ) : (
                    (viewingInvoiceAdj.summary?.adjustments || []).map((adj: any) => {
                      const remaining =
                        Number(adj.grandTotal || 0) - Number(adj.settledAmount || 0);
                      const canSettle =
                        adj.status === "POSTED" && remaining > 0.01;
                      return (
                        <div
                          key={adj.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-3"
                        >
                          <div>
                            <div className="font-medium text-text-primary">
                              {adj.returnNumber}{" "}
                              <span className="ml-1 rounded bg-surface-secondary px-1.5 py-0.5 text-[11px]">
                                {adj.noteType === "SUPPLIER_CREDIT_NOTE"
                                  ? "Supplier Credit Note"
                                  : "Purchase Debit Note"}
                              </span>
                            </div>
                            <div className="text-xs text-text-secondary">
                              {adj.reasonCode || "—"} · {adj.settlementStatus || adj.status}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold tabular-nums">
                              ₹{Number(adj.grandTotal || 0).toFixed(2)}
                            </span>
                            {canSettle && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setSettleAdjTarget(adj);
                                  setSettleAdjMethod("ADJUST_OUTSTANDING");
                                  setSettleAdjAmount(remaining.toFixed(2));
                                }}
                              >
                                Settle
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="flex justify-end border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setViewingInvoiceAdj(null)}
                  >
                    Close
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(settleAdjTarget)}
        onClose={() => !settlingAdj && setSettleAdjTarget(null)}
        title={`Settle ${settleAdjTarget?.returnNumber || ""}`}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Settlement Method</label>
            <select
              value={settleAdjMethod}
              onChange={(e) => setSettleAdjMethod(e.target.value as any)}
              className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm"
            >
              <option value="ADJUST_OUTSTANDING">Adjust Against Supplier Payable</option>
              <option value="CASH_REFUND">Cash Refund Received</option>
              <option value="BANK_REFUND">Bank Refund Received</option>
              <option value="CREDIT_BALANCE">Maintain Supplier Credit Balance</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Amount (₹)</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={settleAdjAmount}
              onChange={(e) => setSettleAdjAmount(e.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-right text-sm tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setSettleAdjTarget(null)}
              disabled={settlingAdj}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={settlingAdj}
              onClick={async () => {
                if (!settleAdjTarget) return;
                setSettlingAdj(true);
                try {
                  const endpoint =
                    settleAdjTarget.noteType === "SUPPLIER_CREDIT_NOTE"
                      ? `/purchases/supplier-credit-notes/${settleAdjTarget.id}/settle`
                      : `/purchases/debit-notes/${settleAdjTarget.id}/settle`;
                  await apiFetch(endpoint, {
                    method: "POST",
                    body: JSON.stringify({
                      settlementMethod: settleAdjMethod,
                      amount: Number(settleAdjAmount || 0),
                      allocateToInvoiceId:
                        settleAdjMethod === "ADJUST_OUTSTANDING"
                          ? viewingInvoiceAdj?.invoice?.id
                          : undefined,
                    }),
                  });
                  toast({ type: "success", title: "Adjustment settled" });
                  setSettleAdjTarget(null);
                  if (viewingInvoiceAdj?.invoice) {
                    await openInvoiceAdjustments(viewingInvoiceAdj.invoice);
                  }
                  await loadTabList();
                } catch (err: any) {
                  toast({
                    type: "error",
                    title: "Settlement failed",
                    message: err?.message || "Unable to settle adjustment.",
                  });
                } finally {
                  setSettlingAdj(false);
                }
              }}
            >
              {settlingAdj ? "Settling..." : "Confirm"}
            </Button>
          </div>
        </div>
      </Modal>

    </div>
  );
}

export default function PurchasesPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>}>
      <PurchasesPageInner />
    </Suspense>
  );
}
