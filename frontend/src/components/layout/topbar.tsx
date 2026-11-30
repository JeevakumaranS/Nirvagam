'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Search, Moon, Sun, LogOut, ChevronRight, Menu, Globe, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { SUPPORTED_LOCALES, SupportedLocale, useI18n } from '@/lib/i18n';

export function Topbar({
  onOpenMobileNav,
  sidebarCollapsed = false,
  onToggleSidebar,
}: {
  onOpenMobileNav: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}) {
  const pathname = usePathname();
  const { user, theme, toggleTheme, logout } = useAuth();
  const { locale, setLocale, t } = useI18n();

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
          ? REPORT_GROUPS.find((g) => g.id === groupParam)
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
      const reportMeta = REPORT_REGISTRY.find((r) => r.id === reportId);
      if (reportMeta) {
        const groupMeta = REPORT_GROUPS.find((g) => g.id === reportMeta.group);
        return [
          { label: 'Reports', href: '/reports' },
          ...(groupMeta
            ? [{ label: groupMeta.label, href: `/reports?group=${groupMeta.id}` }]
            : []),
          { label: reportMeta.title },
        ];
      }

      return [
        { label: 'Reports', href: '/reports' },
        { label: formatSegmentLabel(reportId) },
      ];
    }

    return rawSegments.map((seg, idx) => ({
      label: formatSegmentLabel(seg),
      href:
        idx < rawSegments.length - 1 && seg !== 'settings' && seg !== 'platform'
          ? `/${rawSegments.slice(0, idx + 1).join('/')}`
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

export function Topbar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { user, theme, toggleTheme, logout } = useAuth();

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
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1 text-[12px] text-text-secondary">
        <div className="hidden sm:flex items-center gap-1.5 min-w-0">
          <span className="shrink-0 font-normal text-text-secondary">Nirvagam</span>
          {segments.map((segment, index) => (
            <React.Fragment key={`${segment}-${index}`}>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-text-tertiary stroke-[1.5]" />
              <span
                className={`truncate ${
                  index === segments.length - 1
                    ? 'font-medium text-text-primary'
                    : 'font-normal text-text-secondary'
                }`}
              >
                {segment}
              </span>
            </React.Fragment>
          ))}
        </div>
        <span className="sm:hidden block truncate font-medium text-text-primary">
          {segments.length > 1 ? `${segments[0]} · ${segments[segments.length - 1]}` : segments[0]}
        </span>
      </nav>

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
            onChange={(e) => setLocale(e.target.value as SupportedLocale)}
            className="cursor-pointer bg-transparent text-[12px] font-medium text-text-primary focus:outline-none"
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc.code} value={loc.code} className="bg-surface text-text-primary">
                {loc.nativeLabel}
              </option>
            ))}
          </select>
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
