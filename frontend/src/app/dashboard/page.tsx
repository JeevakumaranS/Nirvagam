"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";
import { useDashboardI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { FinancialPerformanceChart } from "@/components/dashboard/financial-performance-chart";
import {
  BalanceSheetSummary,
  BusinessAlertsSection,
  FinancialPositionSection,
  GstAlertSummary,
  LowStockAlertsSection,
  RecentActivitySection,
  TopSellingProductsSection,
} from "@/components/dashboard/dashboard-sections";
import { FinancialDashboardResponse } from "@/components/dashboard/types";

type PeriodViewMode = "day" | "week" | "month" | "year" | "custom";

function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getTodayUtc(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function addUtcMonths(date: Date, months: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
}

function addUtcYears(date: Date, years: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear() + years, 0, 1));
}

function getPeriodRange(
  mode: PeriodViewMode,
  anchor: Date,
): { start: Date; end: Date } {
  if (mode === "day") {
    return { start: anchor, end: anchor };
  }
  if (mode === "week") {
    const dayOfWeek = anchor.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = addUtcDays(anchor, -diffToMonday);
    const end = addUtcDays(start, 6);
    return { start, end };
  }
  if (mode === "year") {
    const start = new Date(Date.UTC(anchor.getUTCFullYear(), 0, 1));
    const end = new Date(Date.UTC(anchor.getUTCFullYear(), 11, 31));
    return { start, end };
  }
  // month
  const start = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1),
  );
  const end = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0),
  );
  return { start, end };
}

export default function DashboardPage() {
  const { user, tenant, activeBusiness } = useAuth();
  const { locale, t, formatCurrency, formatDate } = useDashboardI18n();

  const isHeadOffice = Boolean(user?.isHeadOffice);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () => activeBusiness?.branchId || "ALL",
  );

  useEffect(() => {
    if (!isHeadOffice) {
      if (activeBusiness?.branchId) {
        setSelectedBranchId(activeBusiness.branchId);
      }
      return;
    }
    let cancelled = false;
    apiFetch<any>("/products/inventory/branches")
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
        setBranches(
          list.map((b: any) => ({
            id: String(b.id),
            name: String(b.name || b.branchName || b.code || b.id),
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setBranches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isHeadOffice, activeBusiness?.branchId]);

  const selectedBranchLabel = useMemo(() => {
    if (!isHeadOffice) {
      return activeBusiness?.branchName || t("noBranchAssigned");
    }
    if (selectedBranchId === "ALL") {
      return "All Branches";
    }
    const matched = branches.find((b) => b.id === selectedBranchId);
    return matched?.name || activeBusiness?.branchName || "All Branches";
  }, [isHeadOffice, selectedBranchId, branches, activeBusiness?.branchName, t]);

  const [viewMode, setViewMode] = useState<PeriodViewMode>("month");
  const [anchorDate, setAnchorDate] = useState<Date>(() => getTodayUtc());
  const [customStart, setCustomStart] = useState<string>(() => {
    const today = getTodayUtc();
    return toUtcDateString(
      new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)),
    );
  });
  const [customEnd, setCustomEnd] = useState<string>(() =>
    toUtcDateString(getTodayUtc()),
  );

  const [dashboard, setDashboard] = useState<FinancialDashboardResponse | null>(
    null,
  );
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetSummary | null>(
    null,
  );
  const [gstAlerts, setGstAlerts] = useState<GstAlertSummary | null>(null);
  const [gstSummary, setGstSummary] = useState<{
    registeredGstins: number;
    outputTax: number;
    eligibleItc: number;
    netPayable: number;
  }>({
    registeredGstins: 0,
    outputTax: 0,
    eligibleItc: 0,
    netPayable: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeRange = useMemo(() => {
    if (viewMode === "custom") {
      const fallback = getTodayUtc();
      const parsedS = customStart
        ? new Date(`${customStart}T00:00:00.000Z`)
        : fallback;
      const parsedE = customEnd
        ? new Date(`${customEnd}T00:00:00.000Z`)
        : fallback;
      const s = Number.isNaN(parsedS.getTime()) ? fallback : parsedS;
      const e = Number.isNaN(parsedE.getTime()) ? fallback : parsedE;
      const start = s.getTime() <= e.getTime() ? s : e;
      const end = s.getTime() <= e.getTime() ? e : s;
      return {
        startDate: toUtcDateString(start),
        endDate: toUtcDateString(end),
        start,
        end,
      };
    }
    const { start, end } = getPeriodRange(viewMode, anchorDate);
    return {
      startDate: toUtcDateString(start),
      endDate: toUtcDateString(end),
      start,
      end,
    };
  }, [viewMode, anchorDate, customStart, customEnd]);

  const canGoNext = useMemo(() => {
    const today = getTodayUtc();
    const { end } = getPeriodRange(viewMode, anchorDate);
    return end.getTime() < today.getTime();
  }, [viewMode, anchorDate]);

  const handleStepPeriod = useCallback(
    (direction: -1 | 1) => {
      setAnchorDate((prev) => {
        if (viewMode === "day") return addUtcDays(prev, direction);
        if (viewMode === "week") return addUtcDays(prev, direction * 7);
        if (viewMode === "year") return addUtcYears(prev, direction);
        return addUtcMonths(prev, direction);
      });
    },
    [viewMode],
  );

  const handleModeChange = useCallback((nextMode: PeriodViewMode) => {
    setViewMode(nextMode);
    setAnchorDate(getTodayUtc());
  }, []);

  const periodDisplayLabel = useMemo(() => {
    const intlLocale = locale === "ta" ? "ta-IN" : "en-IN";
    if (viewMode === "day") {
      return new Intl.DateTimeFormat(intlLocale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(activeRange.start);
    }
    if (viewMode === "week") {
      const startStr = new Intl.DateTimeFormat(intlLocale, {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      }).format(activeRange.start);
      const endStr = new Intl.DateTimeFormat(intlLocale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(activeRange.end);
      return `${startStr} – ${endStr}`;
    }
    if (viewMode === "year") {
      return String(activeRange.start.getUTCFullYear());
    }
    return new Intl.DateTimeFormat(intlLocale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(activeRange.start);
  }, [viewMode, activeRange, locale]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("period", "custom");
      params.set("startDate", activeRange.startDate);
      params.set("endDate", activeRange.endDate);
      if (viewMode === "year") {
        params.set("granularity", "monthly");
      } else if (viewMode !== "custom") {
        params.set("granularity", "daily");
      }

      const monthParam = activeRange.endDate.slice(0, 7);
      const branchQueryValue =
        isHeadOffice && selectedBranchId && selectedBranchId !== "ALL"
          ? selectedBranchId
          : undefined;
      if (branchQueryValue) {
        params.set("branchId", branchQueryValue);
      }
      const bsParams = new URLSearchParams({
        from: activeRange.startDate,
        to: activeRange.endDate,
        ...(isHeadOffice ? { branchId: selectedBranchId || "ALL" } : {}),
      });
      const gstBranchQuery = branchQueryValue
        ? `&branchId=${encodeURIComponent(branchQueryValue)}`
        : "";

      const [dashData, bsRes, gstr1Res, gstr3bRes] = await Promise.all([
        apiFetch<FinancialDashboardResponse>(
          `/reports/dashboard?${params.toString()}`,
        ),
        apiFetch<BalanceSheetSummary>(
          `/accounting/balance-sheet?${bsParams.toString()}`,
        ).catch(() => null),
        apiFetch<any>(`/reports/gstr1?month=${monthParam}${gstBranchQuery}`).catch(() => null),
        apiFetch<any>(`/reports/gstr3b?month=${monthParam}${gstBranchQuery}`).catch(() => null),
      ]);

      setDashboard(dashData);
      setBalanceSheet(bsRes);

      const gstrPayload = gstr1Res?.data || gstr1Res;
      if (gstrPayload?.summary) {
        setGstAlerts({
          period: gstrPayload.period || monthParam,
          errorCount: Number(gstrPayload.summary.errorCount || 0),
          warningCount: Number(gstrPayload.summary.warningCount || 0),
          readyToFile: Boolean(gstrPayload.summary.readyToFile),
          netTax: Number(gstrPayload.summary.netTax || 0),
        });
      } else {
        setGstAlerts(null);
      }

      const gstr3bPayload = gstr3bRes?.data || gstr3bRes;
      if (gstr3bPayload?.summary) {
        const branchesList: any[] = Array.isArray(gstr3bPayload.branches)
          ? gstr3bPayload.branches
          : [];
        const uniqueGstins = new Set(
          branchesList
            .map((b) => String(b?.gstin || "").trim())
            .filter(Boolean),
        );
        if (uniqueGstins.size === 0 && gstr3bPayload.gstin) {
          uniqueGstins.add(String(gstr3bPayload.gstin).trim());
        }
        setGstSummary({
          registeredGstins: uniqueGstins.size,
          outputTax: Number(gstr3bPayload.summary.totalOutputTax || 0),
          eligibleItc: Number(gstr3bPayload.summary.totalEligibleItc || 0),
          netPayable: Number(gstr3bPayload.summary.totalCashPayable || 0),
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load dashboard data.",
      );
    } finally {
      setLoading(false);
    }
  }, [activeRange.startDate, activeRange.endDate, viewMode, isHeadOffice, selectedBranchId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useAutoRefresh(loadDashboard);

  const overviewKpis = useMemo(() => {
    if (!dashboard?.kpis) return [];
    const k = dashboard.kpis;
    const asOfLabel = `${t("asOfDate")} ${formatDate(dashboard.period.endDate)}`;
    return [
      {
        key: "totalSales",
        title: t("kpi_totalSales"),
        value: formatCurrency(k.totalSales.value),
        tooltip: t("kpi_totalSales_tip"),
        changePercent: k.totalSales.changePercent,
        comparisonLabel: t("vsPreviousPeriod"),
        icon: TrendingUp,
        invertPolarity: false,
        tone: "default" as const,
      },
      {
        key: "totalPurchases",
        title: t("kpi_totalPurchases"),
        value: formatCurrency(k.totalPurchases.value),
        tooltip: t("kpi_totalPurchases_tip"),
        changePercent: k.totalPurchases.changePercent,
        comparisonLabel: t("vsPreviousPeriod"),
        icon: ShoppingBag,
        invertPolarity: true,
        tone: "default" as const,
      },
      {
        key: "totalRevenue",
        title: t("kpi_totalRevenue"),
        value: formatCurrency(k.totalRevenue.value),
        tooltip: t("kpi_totalRevenue_tip"),
        changePercent: k.totalRevenue.changePercent,
        comparisonLabel: t("vsPreviousPeriod"),
        icon: ArrowUpRight,
        invertPolarity: false,
        tone: "default" as const,
      },
      {
        key: "totalExpenses",
        title: t("kpi_totalExpenses"),
        value: formatCurrency(k.totalExpenses.value),
        tooltip: t("kpi_totalExpenses_tip"),
        changePercent: k.totalExpenses.changePercent,
        comparisonLabel: t("vsPreviousPeriod"),
        icon: TrendingDown,
        invertPolarity: true,
        tone: "default" as const,
      },
      {
        key: "netProfit",
        title: t("kpi_netProfit"),
        value: formatCurrency(k.netProfit.value),
        tooltip: t("kpi_netProfit_tip"),
        changePercent: k.netProfit.changePercent,
        comparisonLabel: t("vsPreviousPeriod"),
        icon: TrendingUp,
        invertPolarity: false,
        tone: (k.netProfit.value >= 0 ? "positive" : "negative") as
          | "positive"
          | "negative",
      },
      {
        key: "cashBalance",
        title: t("kpi_cashBalance"),
        value: formatCurrency(k.cashBalance.value),
        tooltip: t("kpi_cashBalance_tip"),
        changePercent: k.cashBalance.changePercent,
        comparisonLabel: asOfLabel,
        detail: asOfLabel,
        icon: Wallet,
        invertPolarity: false,
        tone: "default" as const,
      },
      {
        key: "bankBalance",
        title: t("kpi_bankBalance"),
        value: formatCurrency(k.bankBalance.value),
        tooltip: t("kpi_bankBalance_tip"),
        changePercent: k.bankBalance.changePercent,
        comparisonLabel: asOfLabel,
        detail: asOfLabel,
        icon: Landmark,
        invertPolarity: false,
        tone: "default" as const,
      },
      {
        key: "customerOutstanding",
        title: t("kpi_customerOutstanding"),
        value: formatCurrency(k.customerOutstanding.value),
        tooltip: t("kpi_customerOutstanding_tip"),
        detail: `${dashboard.customerCount} ${t("customer").toLowerCase()}s`,
        icon: ArrowDownLeft,
        invertPolarity: false,
        tone: "default" as const,
      },
      {
        key: "supplierOutstanding",
        title: t("kpi_supplierOutstanding"),
        value: formatCurrency(k.supplierOutstanding.value),
        tooltip: t("kpi_supplierOutstanding_tip"),
        detail: `${dashboard.supplierCount} ${t("supplier").toLowerCase()}s`,
        icon: CreditCard,
        invertPolarity: true,
        tone: "default" as const,
      },
      {
        key: "inventoryValue",
        title: t("kpi_inventoryValue"),
        value: formatCurrency(k.inventoryValue.value),
        tooltip: t("kpi_inventoryValue_tip"),
        detail: asOfLabel,
        icon: Package,
        invertPolarity: false,
        tone: "default" as const,
      },
    ];
  }, [dashboard, t, formatCurrency, formatDate]);

  const modeLabels: Record<PeriodViewMode, string> = {
    day: t("viewMode_day"),
    week: t("viewMode_week"),
    month: t("viewMode_month"),
    year: "Year",
    custom: t("viewMode_custom"),
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Compact Dashboard Header */}
      <header className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-heading text-lg font-bold tracking-tight text-text-primary">
                {t("welcomeBack")}, {user?.firstName} {user?.lastName}
              </h1>
              {dashboard?.period && (
                <Badge size="sm" variant="accent">
                  <Calendar className="mr-1 h-3 w-3" />
                  {formatDate(dashboard.period.startDate)} —{" "}
                  {formatDate(dashboard.period.endDate)}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-text-secondary">
              {t("businessLabel")}:{" "}
              <span className="font-medium text-text-primary">
                {activeBusiness?.legalName || tenant?.name || "Your workspace"}
              </span>
              {" · "}
              {isHeadOffice && selectedBranchId === "ALL" ? (
                <span className="font-mono text-text-secondary">
                  All Branches
                </span>
              ) : (
                <>
                  {t("branchLabel")}:{" "}
                  <span className="font-mono text-text-secondary">
                    {selectedBranchLabel}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isHeadOffice && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                aria-label="Select branch scope"
                className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                <option value="ALL">All Branches</option>
                {branches.length === 0 && activeBusiness?.branchId && (
                  <option value={activeBusiness.branchId}>
                    {activeBusiness.branchName || activeBusiness.branchId}
                  </option>
                )}
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            )}
            {/* Day / Week / Month / Year / Custom Period Selector */}
            <div
              role="group"
              aria-label={t("reportingPeriod")}
              className="inline-flex h-8 items-center rounded-lg border border-border bg-surface-secondary p-0.5 text-xs"
            >
              {(["day", "week", "month", "year", "custom"] as PeriodViewMode[]).map(
                (mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleModeChange(mode)}
                    className={`h-7 rounded-md px-2.5 font-medium transition-colors ${
                      viewMode === mode
                        ? "bg-surface text-text-primary shadow-subtle"
                        : "text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {modeLabels[mode]}
                  </button>
                ),
              )}
            </div>

            {viewMode === "custom" ? (
              <CalendarPicker
                mode="range"
                from={customStart}
                to={customEnd}
                onChange={({ from, to }) => {
                  setCustomStart(from);
                  setCustomEnd(to);
                }}
                max={toUtcDateString(getTodayUtc())}
                aria-label={`${t("fromDate")} – ${t("toDate")}`}
              />
            ) : (
              <div className="inline-flex h-8 items-center rounded-lg border border-border bg-surface text-xs">
                <button
                  type="button"
                  onClick={() => handleStepPeriod(-1)}
                  aria-label={t("previousPeriodNav")}
                  title={t("previousPeriodNav")}
                  className="flex h-full w-7 items-center justify-center border-r border-border text-text-secondary transition-colors hover:bg-surface-secondary hover:text-text-primary"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[116px] px-2.5 text-center font-mono text-[11px] font-medium text-text-primary">
                  {periodDisplayLabel}
                </span>
                <button
                  type="button"
                  onClick={() => handleStepPeriod(1)}
                  disabled={!canGoNext}
                  aria-label={t("nextPeriodNav")}
                  title={t("nextPeriodNav")}
                  className="flex h-full w-7 items-center justify-center border-l border-border text-text-secondary transition-colors hover:bg-surface-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <Button
              size="sm"
              variant="secondary"
              onClick={() => void loadDashboard()}
              loading={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              {t("refresh")}
            </Button>
          </div>
        </div>
      </header>

      {/* Error State */}
      {error && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-text-primary">{error}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void loadDashboard()}
          >
            {t("retry")}
          </Button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !dashboard ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      ) : (
        dashboard && (
          <>
            {/* Financial Overview — 10 KPI Cards (2 rows of 5) */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Financial Overview
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                {overviewKpis.map((kpi) => (
                  <KpiCard
                    key={kpi.key}
                    title={kpi.title}
                    value={kpi.value}
                    tooltip={kpi.tooltip}
                    detail={kpi.detail}
                    icon={kpi.icon}
                    changePercent={kpi.changePercent}
                    comparisonLabel={kpi.comparisonLabel}
                    invertPolarity={kpi.invertPolarity}
                    tone={kpi.tone}
                  />
                ))}
              </div>
            </section>

            {/* Financial Performance — Combined Sales, Purchases & Expenses Line Chart */}
            <FinancialPerformanceChart
              salesTrend={dashboard.charts.salesTrend}
              purchaseTrend={dashboard.charts.purchaseTrend}
              expenseTrend={dashboard.charts.expenseTrend}
              formatCurrency={formatCurrency}
              emptyMessage={t("noChartData")}
            />

            {/* Financial Position — Balance Sheet As-Of Summary */}
            <FinancialPositionSection
              cashBalance={dashboard.kpis.cashBalance.value}
              bankBalance={dashboard.kpis.bankBalance.value}
              inventoryValue={dashboard.kpis.inventoryValue.value}
              balanceSheet={balanceSheet}
              asOfDate={dashboard.period.endDate}
              formatCurrency={formatCurrency}
              formatDate={formatDate}
            />

            {/* Business Alerts */}
            <BusinessAlertsSection
              lowStockCount={dashboard.lowStockAlerts.totalCount}
              receivables={dashboard.pendingPayments.receivables}
              payables={dashboard.pendingPayments.payables}
              gstAlerts={gstAlerts}
              formatCurrency={formatCurrency}
            />

            {/* Unified Recent Activity */}
            <RecentActivitySection
              recentInvoices={dashboard.recentInvoices}
              recentTransactions={dashboard.recentTransactions}
              formatCurrency={formatCurrency}
              formatDate={formatDate}
            />

            {/* Inventory Overview — Top Selling Products & Low Stock Alerts */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <TopSellingProductsSection
                items={dashboard.topSellingProducts}
                t={t}
                formatCurrency={formatCurrency}
              />
              <LowStockAlertsSection
                items={dashboard.lowStockAlerts.items}
                totalCount={dashboard.lowStockAlerts.totalCount}
                t={t}
              />
            </div>

            {/* Module 6: GST Management & E-Compliance */}
            <section className="rounded-xl border border-border bg-surface p-5 shadow-subtle">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
                    Module 6: GST Management &amp; E-Compliance
                  </h3>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Multi-GSTIN tax determination, versioned rules, GSTR-2B ITC reconciliation, GSTR-1/3B prep &amp; E-Invoice/E-Way Bill.
                  </p>
                </div>
                <Link href="/gst">
                  <Button size="sm" variant="primary">
                    Open GST Management
                  </Button>
                </Link>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-border/80 bg-surface-secondary/35 p-3.5">
                  <div className="text-[11px] font-medium text-text-secondary">
                    Registered GSTINs
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold text-text-primary">
                    {gstSummary.registeredGstins} Active
                  </p>
                </div>
                <div className="rounded-lg border border-border/80 bg-surface-secondary/35 p-3.5">
                  <div className="text-[11px] font-medium text-text-secondary">
                    Output Tax
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-text-primary">
                    {formatCurrency(gstSummary.outputTax)}
                  </p>
                </div>
                <div className="rounded-lg border border-border/80 bg-surface-secondary/35 p-3.5">
                  <div className="text-[11px] font-medium text-text-secondary">
                    Eligible ITC
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-success">
                    {formatCurrency(gstSummary.eligibleItc)}
                  </p>
                </div>
                <div className="rounded-lg border border-border/80 bg-surface-secondary/35 p-3.5">
                  <div className="text-[11px] font-medium text-text-secondary">
                    Net GST Payable
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-accent">
                    {formatCurrency(gstSummary.netPayable)}
                  </p>
                </div>
              </div>
            </section>
          </>
        )
      )}
    </div>
  );
}
