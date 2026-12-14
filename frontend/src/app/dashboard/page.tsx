"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Globe,
  Landmark,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";
import { gstService } from "@/services/gst/gst.service";
import {
  SUPPORTED_LOCALES,
  SupportedLocale,
  useDashboardI18n,
} from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { KpiCard } from "@/components/dashboard/kpi-card";
import {
  ExpenseCategoryBreakdown,
  TrendChart,
} from "@/components/dashboard/trend-chart";
import {
  LowStockAlertsSection,
  PendingPaymentsSection,
  RecentInvoicesSection,
  RecentTransactionsSection,
  TopSellingProductsSection,
} from "@/components/dashboard/dashboard-sections";
import { FinancialDashboardResponse } from "@/components/dashboard/types";

type PeriodViewMode = "day" | "week" | "month" | "custom";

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
  const { locale, setLocale, t, formatCurrency, formatDate } =
    useDashboardI18n();
  const hasOwnerPrivileges = Boolean(
    user?.roles?.some((role) => ["SUPER_ADMIN", "BUSINESS_OWNER"].includes(role)),
  );
  const canManageTeam = Boolean(
    hasOwnerPrivileges || user?.permissions?.includes("team:access_team_members"),
  );
  const canConfigureBusiness = Boolean(
    hasOwnerPrivileges || user?.permissions?.includes("business_profile:access_business_profile"),
  );
  const canCreateSalesInvoice = Boolean(
    hasOwnerPrivileges || (
      user?.permissions?.includes("sales:access_sales_billing") &&
      user?.permissions?.includes("sales:document_create")
    )
  );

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeRange = useMemo(() => {
    if (viewMode === "custom") {
      const fallback = getTodayUtc();
      const parsedS = customStart ? new Date(`${customStart}T00:00:00.000Z`) : fallback;
      const parsedE = customEnd ? new Date(`${customEnd}T00:00:00.000Z`) : fallback;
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
      if (viewMode !== "custom") {
        params.set("granularity", "daily");
      }
      const data = await apiFetch<FinancialDashboardResponse>(
        `/reports/dashboard?${params.toString()}`,
      );
      setDashboard(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load dashboard data.",
      );
    } finally {
      setLoading(false);
    }
  }, [activeRange.startDate, activeRange.endDate, viewMode]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useAutoRefresh(loadDashboard);

  const primaryKpis = useMemo(() => {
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

  const grossMarginPct = useMemo(() => {
    if (!dashboard?.kpis) return 0;
    const base =
      dashboard.kpis.totalRevenue.value || dashboard.kpis.totalSales.value;
    if (base <= 0) return 0;
    return Number(((dashboard.kpis.grossProfit.value / base) * 100).toFixed(1));
  }, [dashboard]);

  const netMarginPct = useMemo(() => {
    if (!dashboard?.kpis) return 0;
    const base =
      dashboard.kpis.totalRevenue.value || dashboard.kpis.totalSales.value;
    if (base <= 0) return 0;
    return Number(((dashboard.kpis.netProfit.value / base) * 100).toFixed(1));
  }, [dashboard]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      {/* Unified Workspace & Reporting Period Header */}
      <div className="rounded-lg border border-border bg-surface p-4 shadow-subtle">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-text-primary">
              {t("welcomeBack")}, {user?.firstName} {user?.lastName}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              {t("businessLabel")}:{" "}
              <span className="font-medium text-text-primary">
                {activeBusiness?.legalName || tenant?.name || "Your workspace"}
              </span>
              {" · "}
              {t("branchLabel")}:{" "}
              <span className="font-mono text-text-secondary">
                {activeBusiness?.branchName || t("noBranchAssigned")}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManageTeam && (
              <Link href="/team/users">
                <Button size="sm" variant="secondary" icon={<Users className="h-3.5 w-3.5" />}>
                  {t("teamMembers")}
                </Button>
              </Link>
            )}
            {canConfigureBusiness && (
              <Link href="/settings/business">
                <Button size="sm" variant="secondary" icon={<Building className="h-3.5 w-3.5" />}>
                  {t("configureEntity")}
                </Button>
              </Link>
            )}
            {canCreateSalesInvoice && (
              <Link href="/sales">
                <Button size="sm" variant="primary" icon={<Plus className="h-3.5 w-3.5" />}>
                  {t("newTaxInvoice")}
                </Button>
              </Link>
            )}
          </div>
        </div>

        <div className="mt-3.5 flex flex-col justify-between gap-3 border-t border-border/70 pt-3.5 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
              {t("financialDashboard")}
            </h1>
            {dashboard?.period && (
              <Badge size="sm" variant="accent">
                <Calendar className="mr-1 h-3 w-3" />
                {formatDate(dashboard.period.startDate)} —{" "}
                {formatDate(dashboard.period.endDate)}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented Day / Week / Month / Custom Selector */}
            <div
              role="group"
              aria-label={t("reportingPeriod")}
              className="inline-flex h-8 items-center rounded-sm border border-border bg-surface-secondary p-0.5 text-xs"
            >
              {(["day", "week", "month", "custom"] as PeriodViewMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleModeChange(mode)}
                  className={`h-7 rounded-[4px] px-2.5 font-medium transition-colors ${
                    viewMode === mode
                      ? "bg-surface text-text-primary shadow-subtle"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {t(`viewMode_${mode}`)}
                </button>
              ))}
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
              /* Previous / Next Date Navigation */
              <div className="inline-flex h-8 items-center rounded-sm border border-border bg-surface text-xs">
                <button
                  type="button"
                  onClick={() => handleStepPeriod(-1)}
                  aria-label={t("previousPeriodNav")}
                  title={t("previousPeriodNav")}
                  className="flex h-full w-7 items-center justify-center border-r border-border text-text-secondary transition-colors hover:bg-surface-secondary hover:text-text-primary"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[130px] px-2.5 text-center font-mono text-[11px] font-medium text-text-primary">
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
      </div>

      {/* Error State */}
      {error && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-danger/30 bg-danger/5 p-4 sm:flex-row sm:items-center">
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
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-lg" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-60 w-full rounded-lg" />
            <Skeleton className="h-60 w-full rounded-lg" />
          </div>
        </div>
      ) : (
        dashboard && (
          <>
            {/* Main 10 Financial KPI Cards */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {primaryKpis.map((kpi) => (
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

            {/* Secondary Gross Profit & Margin Snapshot */}
            <div className="grid grid-cols-1 gap-3.5 rounded-lg border border-border bg-surface-secondary p-3.5 sm:grid-cols-3">
              <div className="flex items-center justify-between sm:border-r sm:border-border sm:pr-4">
                <div>
                  <span
                    title={t("kpi_grossProfit_tip")}
                    className="font-mono text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
                  >
                    {t("kpi_grossProfit")}
                  </span>
                  <p
                    className={`mt-1 font-mono text-base font-semibold ${
                      dashboard.kpis.grossProfit.value >= 0
                        ? "text-success"
                        : "text-danger"
                    }`}
                  >
                    {formatCurrency(dashboard.kpis.grossProfit.value)}
                  </p>
                </div>
                {dashboard.kpis.grossProfit.changePercent !== null && (
                  <Badge
                    size="sm"
                    variant={
                      dashboard.kpis.grossProfit.changePercent >= 0
                        ? "success"
                        : "danger"
                    }
                  >
                    {dashboard.kpis.grossProfit.changePercent > 0
                      ? `+${dashboard.kpis.grossProfit.changePercent}%`
                      : `${dashboard.kpis.grossProfit.changePercent}%`}
                  </Badge>
                )}
              </div>

              <div className="flex items-center justify-between sm:border-r sm:border-border sm:pr-4">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t("grossMargin")}
                </span>
                <span className="font-mono text-sm font-semibold text-text-primary">
                  {grossMarginPct}%
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t("netMargin")}
                </span>
                <span className="font-mono text-sm font-semibold text-text-primary">
                  {netMarginPct}%
                </span>
              </div>
            </div>

            {/* Dashboard Charts: Sales, Purchase, Expense & Expense Categories */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <TrendChart
                title={t("salesTrendTitle")}
                data={dashboard.charts.salesTrend}
                accentColor="accent"
                currentLabel={t("currentPeriod")}
                previousLabel={t("previousPeriod")}
                emptyMessage={t("noChartData")}
                formatCurrency={formatCurrency}
              />
              <TrendChart
                title={t("purchaseTrendTitle")}
                data={dashboard.charts.purchaseTrend}
                accentColor="warning"
                currentLabel={t("currentPeriod")}
                previousLabel={t("previousPeriod")}
                emptyMessage={t("noChartData")}
                formatCurrency={formatCurrency}
              />
              <TrendChart
                title={t("expenseTrendTitle")}
                data={dashboard.charts.expenseTrend}
                accentColor="danger"
                currentLabel={t("currentPeriod")}
                previousLabel={t("previousPeriod")}
                emptyMessage={t("noChartData")}
                formatCurrency={formatCurrency}
              />
              <ExpenseCategoryBreakdown
                title={t("expenseCategories")}
                categories={dashboard.charts.expenseByCategory}
                emptyMessage={t("noChartData")}
                formatCurrency={formatCurrency}
              />
            </div>

            {/* Top-Selling Products & Pending Payments */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <TopSellingProductsSection
                items={dashboard.topSellingProducts}
                t={t}
                formatCurrency={formatCurrency}
              />
              <PendingPaymentsSection
                receivables={dashboard.pendingPayments.receivables}
                payables={dashboard.pendingPayments.payables}
                t={t}
                formatCurrency={formatCurrency}
                formatDate={formatDate}
              />
            </div>

            {/* Recent Invoices */}
            <RecentInvoicesSection
              items={dashboard.recentInvoices}
              t={t}
              formatCurrency={formatCurrency}
              formatDate={formatDate}
            />

            {/* Recent Transactions & Low-Stock Alerts */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <RecentTransactionsSection
                  items={dashboard.recentTransactions}
                  t={t}
                  formatCurrency={formatCurrency}
                  formatDate={formatDate}
                />
              </div>
              <div>
                <LowStockAlertsSection
                  items={dashboard.lowStockAlerts.items}
                  totalCount={dashboard.lowStockAlerts.totalCount}
                  t={t}
                />
              </div>
            </div>

            {/* Separate Module 6: GST Management Section */}
            <section className="rounded-lg border border-border bg-surface p-4 shadow-subtle">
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
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(() => {
                  const gstSummary = gstService.getLiabilitySummary('ALL', '2026-11');
                  const gstCount = gstService.getState().gstins.length;
                  return (
                    <>
                      <div className="rounded-md border border-border/70 bg-surface-secondary/50 p-3">
                        <div className="text-[11px] text-text-secondary">Registered GSTINs</div>
                        <div className="mt-1 font-mono text-sm font-semibold text-text-primary">{gstCount} Active</div>
                      </div>
                      <div className="rounded-md border border-border/70 bg-surface-secondary/50 p-3">
                        <div className="text-[11px] text-text-secondary">Output Tax</div>
                        <div className="mt-1 font-mono text-sm font-semibold text-text-primary">{formatCurrency(gstSummary.totalOutput)}</div>
                      </div>
                      <div className="rounded-md border border-border/70 bg-surface-secondary/50 p-3">
                        <div className="text-[11px] text-text-secondary">Eligible ITC</div>
                        <div className="mt-1 font-mono text-sm font-semibold text-success">{formatCurrency(gstSummary.totalItc)}</div>
                      </div>
                      <div className="rounded-md border border-border/70 bg-surface-secondary/50 p-3">
                        <div className="text-[11px] text-text-secondary">Net GST Payable</div>
                        <div className="mt-1 font-mono text-sm font-semibold text-accent">{formatCurrency(gstSummary.netPayable)}</div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </section>
          </>
        )
      )}
    </div>
  );
}
