'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  CheckCheck,
  ChevronRight,
  Clock,
  CalendarDays,
  Globe,
  LogOut,
  Menu,
  Moon,
  PackageX,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Sun,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { useAuth } from '@/lib/auth-context';
import { useBranchScope } from '@/lib/branch-context';
import { BranchScopeSelector } from './branch-scope-selector';
import { SUPPORTED_LOCALES, SupportedLocale, useI18n } from '@/lib/i18n';
import { REPORT_GROUPS, REPORT_REGISTRY } from '@/services/reports/report-registry';

type BreadcrumbItem = {
  label: string;
  href?: string;
};

function formatSegmentLabel(segment: string): string {
  return segment
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function TopbarBreadcrumbContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const groupParam = searchParams.get('group');

  const items: BreadcrumbItem[] = useMemo(() => {
    const rawSegments = pathname.split('/').filter(Boolean);
    if (rawSegments.length === 0) {
      return [{ label: 'Dashboard' }];
    }

    if (rawSegments[0] === 'reports') {
      if (rawSegments.length === 1) {
        const activeGroup = groupParam
          ? REPORT_GROUPS.find((group) => group.id === groupParam)
          : undefined;
        if (activeGroup) {
          return [
            { label: 'Reports', href: '/reports' },
            { label: activeGroup.label },
          ];
        }
        return [{ label: 'Reports' }];
      }

      const reportId = rawSegments[1];
      const report = REPORT_REGISTRY.find((item) => item.id === reportId);
      if (report) {
        const group = REPORT_GROUPS.find((item) => item.id === report.group);
        return [
          { label: 'Reports', href: '/reports' },
          ...(group
            ? [{ label: group.label, href: `/reports?group=${group.id}` }]
            : []),
          { label: report.title },
        ];
      }

      return [
        { label: 'Reports', href: '/reports' },
        { label: formatSegmentLabel(reportId) },
      ];
    }

    return rawSegments.map((segment, index) => ({
      label: formatSegmentLabel(segment),
      href:
        index < rawSegments.length - 1 && segment !== 'settings' && segment !== 'platform'
          ? `/${rawSegments.slice(0, index + 1).join('/')}`
          : undefined,
    }));
  }, [pathname, groupParam]);

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1 text-[12px] text-text-secondary">
      <div className="hidden sm:flex items-center gap-1.5 min-w-0">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <React.Fragment key={`${item.label}-${index}`}>
              {index > 0 && (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-text-tertiary stroke-[1.5]" />
              )}
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="truncate font-normal text-text-secondary hover:text-text-primary transition-colors"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  className={`truncate ${
                    isLast ? 'font-medium text-text-primary' : 'font-normal text-text-secondary'
                  }`}
                >
                  {item.label}
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>
      <span className="sm:hidden block truncate font-medium text-text-primary">
        {items.length > 1
          ? `${items[0].label} · ${items[items.length - 1].label}`
          : items[0]?.label}
      </span>
    </nav>
  );
}

export function Topbar({
  onOpenMobileNav,
  sidebarCollapsed = false,
  onToggleSidebar,
}: {
  onOpenMobileNav: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}) {
  const router = useRouter();
  const { user, activeBusiness, subscription, theme, toggleTheme, textSize, setTextSize, logout } = useAuth();
  const { user, theme, toggleTheme, textSize, setTextSize, logout } = useAuth();
  const {
    isHeadOffice,
    selectedBranchId,
  } = useBranchScope();
  const { locale, setLocale, t } = useI18n();
  const isPlatformAdmin = Boolean(
    user?.platformAdmin ||
      user?.roles?.some((role) => role === 'SUPER_ADMIN' || role.startsWith('PLATFORM_')),
  );
  const subscriptionDays = subscription?.remainingDays ?? 0;
  const subscriptionIsActive = ['ACTIVE', 'TRIALING'].includes(subscription?.status || '');
  const subscriptionIconColor = !subscriptionIsActive || subscriptionDays <= 7
    ? 'text-danger'
    : subscriptionDays <= 30
      ? 'text-warning'
      : 'text-success';

  const [notifOpen, setNotifOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'STOCK' | 'PAYABLE' | 'DUE'>('ALL');
  const [alerts, setAlerts] = useState<
    Array<{
      id: string;
      category: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'SUPPLIER_PAYABLE' | 'CUSTOMER_DUE';
      severity: 'CRITICAL' | 'WARNING';
      title: string;
      message: string;
      href: string;
      date?: string;
    }>
  >([]);
  const [alertCounts, setAlertCounts] = useState({
    total: 0,
    outOfStock: 0,
    lowStock: 0,
    supplierPayables: 0,
    customerDues: 0,
  });
  const [readIds, setReadIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('nirvagam_read_alerts');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const notifBoxRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const subscriptionRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; right: number }>({
    top: 52,
    right: 16,
  });

  const updatePopoverPosition = useCallback(() => {
    const el = notifBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPopoverPos({
      top: rect.bottom + 8,
      right: Math.max(12, window.innerWidth - rect.right),
    });
  }, []);

  const loadAlerts = useCallback(async () => {
    if (!user || user.platformAdmin) {
      setAlerts([]);
      setAlertCounts({ total: 0, outOfStock: 0, lowStock: 0, supplierPayables: 0, customerDues: 0 });
      return;
    }
    setNotifLoading(true);
    try {
      const branchQuery =
        isHeadOffice && selectedBranchId && selectedBranchId !== 'ALL'
          ? `?branchId=${encodeURIComponent(selectedBranchId)}`
          : '';
      const res = await apiFetch(`/reports/alerts${branchQuery}`);
      const data = res?.data || res;
      if (data && Array.isArray(data.alerts)) {
        setAlerts(data.alerts);
        setAlertCounts(
          data.counts || {
            total: data.alerts.length,
            outOfStock: 0,
            lowStock: 0,
            supplierPayables: 0,
            customerDues: 0,
          },
        );
      }
    } catch {
      // keep silent in global topbar
    } finally {
      setNotifLoading(false);
    }
  }, [user, isHeadOffice, selectedBranchId]);

  useEffect(() => {
    void loadAlerts();
    const interval = window.setInterval(() => {
      void loadAlerts();
    }, 120000);
    return () => window.clearInterval(interval);
  }, [loadAlerts]);

  useAutoRefresh(loadAlerts, { enabled: Boolean(user) });

  useEffect(() => {
    if (!notifOpen) return;
    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [notifOpen, updatePopoverPosition]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        notifBoxRef.current &&
        !notifBoxRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setNotifOpen(false);
      }
      if (subscriptionRef.current && !subscriptionRef.current.contains(target)) {
        setSubscriptionOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const unreadCount = useMemo(
    () => alerts.filter((a) => !readSet.has(a.id)).length,
    [alerts, readSet],
  );

  const markRead = (ids: string[]) => {
    setReadIds((prev) => {
      const next = Array.from(new Set([...prev, ...ids])).slice(-200);
      try {
        localStorage.setItem('nirvagam_read_alerts', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const filteredAlerts = useMemo(() => {
    if (notifFilter === 'ALL') return alerts;
    if (notifFilter === 'STOCK') {
      return alerts.filter((a) => a.category === 'OUT_OF_STOCK' || a.category === 'LOW_STOCK');
    }
    if (notifFilter === 'PAYABLE') {
      return alerts.filter((a) => a.category === 'SUPPLIER_PAYABLE');
    }
    return alerts.filter((a) => a.category === 'CUSTOMER_DUE');
  }, [alerts, notifFilter]);

  return (
    <header className="sticky top-0 z-[var(--z-shell)] h-[var(--header-h)] min-h-[var(--header-h)] min-w-0 px-3 sm:px-5 flex items-center gap-3 macos-vibrancy border-b border-border/80 shrink-0 select-none transition-colors duration-200">
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label="Open navigation"
        className="lg:hidden w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5"
      >
        <Menu className="w-4 h-4" />
      </button>
      {onToggleSidebar && (
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
          aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
          className="hidden lg:flex w-7 h-7 shrink-0 rounded-lg items-center justify-center text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 stroke-[1.5]" />
          ) : (
            <PanelLeftClose className="w-4 h-4 stroke-[1.5]" />
          )}
        </button>
      )}
      <TopbarBreadcrumbContent />

      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-3">
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <BranchScopeSelector />
        <button
          onClick={() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
          }}
          className="hidden lg:flex items-center gap-2.5 h-7 px-3 text-xs text-text-secondary bg-black/5 dark:bg-white/5 hover:bg-black/8 dark:hover:bg-white/10 rounded-full border border-border/60 hover:border-border transition-all duration-150 active:scale-[0.98]"
        >
          <Search className="w-3.5 h-3.5 text-text-tertiary stroke-[1.5]" />
          <span className="text-text-tertiary">{t('quickSearch')}</span>
          <kbd className="text-[0.625rem] bg-background/80 px-1.5 py-0.5 rounded border border-border/80 text-text-secondary font-mono tracking-tight shadow-sm">
            ⌘K
          </kbd>
        </button>

        <div className="inline-flex items-center gap-1.5 h-7 rounded-full border border-border/60 bg-black/5 dark:bg-white/5 px-2.5 text-xs">
          <Globe className="w-3.5 h-3.5 text-text-tertiary stroke-[1.5]" />
          <select
            aria-label={t('language')}
            value={locale}
            onChange={(event) => setLocale(event.target.value as SupportedLocale)}
            className="cursor-pointer appearance-none [-webkit-appearance:none] bg-transparent pr-1 text-xs font-medium text-text-primary focus:outline-none"
          >
            {SUPPORTED_LOCALES.map((item) => (
              <option key={item.code} value={item.code} className="bg-surface text-text-primary">
                {item.nativeLabel}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Text size"
          className="hidden sm:inline-flex items-center rounded-lg border border-border bg-surface-secondary/70 p-0.5"
        >
          {(
            [
              { id: 'small' as const, label: 'S', title: 'Text size: Small (14px)' },
              { id: 'medium' as const, label: 'M', title: 'Text size: Medium (16px)' },
              { id: 'large' as const, label: 'L', title: 'Text size: Large (18px)' },
            ] as const
          ).map((opt) => {
            const active = textSize === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-label={opt.title}
                aria-pressed={active}
                onClick={() => setTextSize(opt.id)}
                className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  active
                    ? 'bg-accent text-white shadow-subtle'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={toggleTheme}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          aria-label="Toggle color theme"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all"
        >
          {theme === 'light' ? (
            <Moon className="w-3.5 h-3.5 stroke-[1.5]" />
          ) : (
            <Sun className="w-3.5 h-3.5 stroke-[1.5]" />
          )}
        </button>

        {/* Notifications Bell (Top-Right) */}
        <div className="relative" ref={notifBoxRef}>
          <button
            type="button"
            onClick={() => {
              const next = !notifOpen;
              if (next) {
                updatePopoverPosition();
                void loadAlerts();
              }
              setNotifOpen(next);
            }}
            title="Operational Alerts & Notifications"
            aria-label="Notifications"
            aria-expanded={notifOpen}
            className="relative w-8 h-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all"
          >
            <Bell className="w-4 h-4 stroke-[1.75]" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold leading-4 text-white text-center tabular-nums shadow-sm">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={popoverRef}
                style={{ top: popoverPos.top, right: popoverPos.right }}
                className="fixed w-[calc(100vw-24px)] max-w-[400px] rounded-xl border border-border bg-surface shadow-2xl z-[var(--z-popover)] overflow-hidden"
              >
              <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-text-primary">
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 tabular-nums">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markRead(alerts.map((a) => a.id))}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent/10"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadAlerts()}
                    title="Refresh alerts"
                    className="rounded-md p-1 text-text-tertiary hover:bg-surface-secondary hover:text-text-primary"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${notifLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 border-b border-border bg-surface-secondary/40 px-3 py-2 text-[11px]">
                {[
                  { id: 'ALL' as const, label: `All (${alertCounts.total})` },
                  {
                    id: 'STOCK' as const,
                    label: `Stock (${alertCounts.outOfStock + alertCounts.lowStock})`,
                  },
                  {
                    id: 'PAYABLE' as const,
                    label: `Payables (${alertCounts.supplierPayables})`,
                  },
                  {
                    id: 'DUE' as const,
                    label: `Customer Dues (${alertCounts.customerDues})`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setNotifFilter(f.id)}
                    className={`rounded-md px-2 py-1 font-medium transition-colors ${
                      notifFilter === f.id
                        ? 'bg-accent text-white shadow-sm'
                        : 'text-text-secondary hover:bg-surface hover:text-text-primary'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="max-h-[380px] overflow-y-auto divide-y divide-border/70">
                {filteredAlerts.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-text-secondary">
                    No active alerts in this category.
                  </div>
                ) : (
                  filteredAlerts.map((alert) => {
                    const isUnread = !readSet.has(alert.id);
                    const icon =
                      alert.category === 'OUT_OF_STOCK' ? (
                        <PackageX className="w-4 h-4 text-rose-600" />
                      ) : alert.category === 'LOW_STOCK' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                      ) : alert.category === 'SUPPLIER_PAYABLE' ? (
                        <Wallet
                          className={`w-4 h-4 ${
                            alert.severity === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'
                          }`}
                        />
                      ) : (
                        <Clock
                          className={`w-4 h-4 ${
                            alert.severity === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'
                          }`}
                        />
                      );
                    return (
                      <button
                        key={alert.id}
                        type="button"
                        onClick={() => {
                          markRead([alert.id]);
                          setNotifOpen(false);
                          router.push(alert.href);
                        }}
                        className={`w-full px-4 py-3 text-left transition-colors hover:bg-surface-secondary/60 flex items-start gap-3 ${
                          isUnread ? 'bg-accent/5' : ''
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">{icon}</div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold text-text-primary">
                              {alert.title}
                            </span>
                            {isUnread && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-rose-600" />
                            )}
                          </div>
                          <p className="mt-0.5 text-[12px] text-text-secondary">
                            {alert.message}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )}
        </div>

        {!isPlatformAdmin && (
          <div className="relative" ref={subscriptionRef}>
            <button
              type="button"
              onClick={() => setSubscriptionOpen((open) => !open)}
              title="Subscription details"
              aria-label="Subscription details"
              aria-expanded={subscriptionOpen}
              className={`relative w-8 h-8 rounded-lg flex items-center justify-center ${subscriptionIconColor} hover:opacity-80 hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all`}
            >
              <BadgeCheck className="w-4 h-4 stroke-[1.75]" />
            </button>

            {subscriptionOpen && (
              <div className="absolute right-0 top-10 z-[var(--z-popover)] w-[280px] overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
                <div className="border-b border-border bg-surface-secondary/50 px-4 py-3">
                  <p className="text-sm font-semibold text-text-primary">Subscription</p>
                  <p className="mt-0.5 text-[11px] text-text-tertiary">Current workspace access</p>
                </div>
                <div className="space-y-3 px-4 py-4 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-text-secondary">Plan</span>
                    <span className="font-semibold text-text-primary">
                      {subscription?.planName || (subscription?.subscriptionType === 'TRIAL' ? 'Free trial' : 'No plan')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-text-secondary">Type</span>
                    <span className="font-semibold text-text-primary">
                      {subscription?.subscriptionType === 'TRIAL' ? 'Trial' : subscription?.subscriptionType === 'PAID' ? 'Paid' : 'Not assigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-text-secondary">Status</span>
                    <span className={`font-semibold ${['ACTIVE', 'TRIALING'].includes(subscription?.status || '') ? 'text-success' : 'text-warning'}`}>
                      {subscription?.status || 'Loading'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                    <span className="flex items-center gap-1.5 text-text-secondary"><CalendarDays className="h-3.5 w-3.5" /> Expires</span>
                    <span className="font-semibold text-text-primary">
                      {subscription?.periodEnd ? new Date(subscription.periodEnd).toLocaleDateString() : '—'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-accent-subtle px-3 py-2 text-center font-semibold text-accent">
                    {subscription?.remainingDays ?? 0} days remaining
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 sm:gap-2.5 sm:pl-3 sm:border-l border-border/70">
          <div className="w-6 h-6 rounded-full bg-accent/15 text-accent flex items-center justify-center font-semibold text-[11px] shadow-sm">
            {user?.firstName?.[0] || 'U'}
          </div>
          <div className="hidden lg:block text-left">
            <p className="text-[12px] font-medium text-text-primary leading-tight">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="hidden lg:block text-[10px] text-text-tertiary font-mono leading-tight">
              {user?.roles?.[0] || 'Staff'}
            </p>
          </div>
          <button
            onClick={logout}
            title={t('signOut')}
            aria-label={t('signOut')}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-text-tertiary hover:text-danger hover:bg-danger/10 active:scale-95 transition-all"
          >
            <LogOut className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
        </div>
      </div>
    </header>
  );
}
