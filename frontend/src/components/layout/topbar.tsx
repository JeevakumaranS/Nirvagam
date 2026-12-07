'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Search,
  Moon,
  Sun,
  LogOut,
  ChevronRight,
  Menu,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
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
  const { user, theme, toggleTheme, textSize, setTextSize, logout } = useAuth();
  const { locale, setLocale, t } = useI18n();

  return (
    <header className="min-h-12 px-3 sm:px-5 flex items-center gap-3 macos-vibrancy border-b border-border/80 shrink-0 select-none transition-colors duration-200">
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

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <button
          onClick={() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
          }}
          className="hidden lg:flex items-center gap-2.5 h-7 px-3 text-[12px] text-text-secondary bg-black/5 dark:bg-white/5 hover:bg-black/8 dark:hover:bg-white/10 rounded-full border border-border/60 hover:border-border transition-all duration-150 active:scale-[0.98]"
        >
          <Search className="w-3.5 h-3.5 text-text-tertiary stroke-[1.5]" />
          <span className="text-text-tertiary">{t('quickSearch')}</span>
          <kbd className="text-[10px] bg-background/80 px-1.5 py-0.5 rounded border border-border/80 text-text-secondary font-mono tracking-tight shadow-sm">
            ⌘K
          </kbd>
        </button>

        <div className="inline-flex items-center gap-1.5 h-7 rounded-full border border-border/60 bg-black/5 dark:bg-white/5 px-2.5 text-[12px]">
          <Globe className="w-3.5 h-3.5 text-text-tertiary stroke-[1.5]" />
          <select
            aria-label={t('language')}
            value={locale}
            onChange={(event) => setLocale(event.target.value as SupportedLocale)}
            className="cursor-pointer bg-transparent text-[12px] font-medium text-text-primary focus:outline-none"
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
