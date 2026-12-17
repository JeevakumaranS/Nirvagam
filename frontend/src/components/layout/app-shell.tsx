'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';
import { CommandPalette } from '../ui/command-palette';
import { useAuth } from '@/lib/auth-context';
import { useBranchScope } from '@/lib/branch-context';

const SIDEBAR_WIDTH_KEY = 'nirvagam_sidebar_width';
const SIDEBAR_COLLAPSED_KEY = 'nirvagam_sidebar_collapsed';
const DEFAULT_SIDEBAR_WIDTH = 224;
const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 400;

const SELECTABLE_INPUT_TYPES = new Set([
  'text',
  'number',
  'search',
  'email',
  'tel',
  'url',
  'password',
]);

function getSelectableBox(
  target: EventTarget | null
): HTMLInputElement | HTMLTextAreaElement | null {
  if (target instanceof HTMLTextAreaElement) {
    return target.disabled || target.readOnly ? null : target;
  }
  if (target instanceof HTMLInputElement) {
    if (target.disabled || target.readOnly) return null;
    const type = (target.type || 'text').toLowerCase();
    return SELECTABLE_INPUT_TYPES.has(type) ? target : null;
  }
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, tenant, loading } = useAuth();
  const { isHeadOffice, selectedBranchId } = useBranchScope();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    let mouseDownTarget: HTMLInputElement | HTMLTextAreaElement | null = null;

    const selectAllIfCollapsed = (el: HTMLInputElement | HTMLTextAreaElement) => {
      if (document.activeElement !== el) return;
      try {
        // selectionStart is null for type="number" in Chromium; select all unless user dragged a range
        if (el.selectionStart === null || el.selectionStart === el.selectionEnd) {
          el.select();
        }
      } catch {
        // Ignore elements that do not support selection
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      const box = getSelectableBox(e.target);
      mouseDownTarget = box && document.activeElement !== box ? box : null;
    };

    const handleFocusIn = (e: FocusEvent) => {
      const box = getSelectableBox(e.target);
      if (!box || box === mouseDownTarget) return;
      selectAllIfCollapsed(box);
    };

    const handleMouseUp = (e: MouseEvent) => {
      const target = mouseDownTarget;
      mouseDownTarget = null;
      if (!target || e.target !== target) return;
      requestAnimationFrame(() => selectAllIfCollapsed(target));
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('mouseup', handleMouseUp, true);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('mouseup', handleMouseUp, true);
    };
  }, []);

  useEffect(() => {
    try {
      const savedWidth = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
      if (!Number.isNaN(savedWidth) && savedWidth >= MIN_SIDEBAR_WIDTH && savedWidth <= MAX_SIDEBAR_WIDTH) {
        setSidebarWidth(savedWidth);
      }
      const savedCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (savedCollapsed === 'true') {
        setSidebarCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const clamped = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, e.clientX));
      setSidebarWidth(clamped);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  useEffect(() => {
    if (isResizing) return;
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    } catch {
      // Ignore storage access errors
    }
  }, [sidebarWidth, isResizing]);

  const isAuthPage = pathname === '/login' || pathname === '/register';
  const isChangePasswordPage = pathname === '/change-password';
  // Only platform superadmins are locked to platform routes
  const isPlatformAdmin = Boolean(
    user?.platformAdmin ||
    user?.roles?.some((r) => r === 'SUPER_ADMIN' || r.startsWith('PLATFORM_'))
  );
  const platformHome = user?.roles?.some((role) => role === 'SUPER_ADMIN' || role === 'PLATFORM_SUPER_ADMIN')
    ? '/platform/dashboard'
    : user?.permissions?.includes('support_requests:view')
      ? '/platform/dashboard'
      : user?.permissions?.some((permission) => ['payments:view', 'subscriptions:view'].includes(permission))
        ? '/platform/finance'
        : '/platform/business-registration';
  const isPlatformSuperAdmin = Boolean(
    user?.roles?.some((role) => role === 'SUPER_ADMIN' || role === 'PLATFORM_SUPER_ADMIN')
  );
  const platformPathPermission: Record<string, string> = {
    '/platform/dashboard': 'platform_dashboard:view',
    '/platform/business-registration': 'platform_tenants:view',
    '/platform/support': 'support_requests:view',
    '/platform/subscriptions': 'subscriptions:view',
    '/platform/finance': 'payments:view',
    '/platform/audit-logs': 'activity_logs:view',
    '/platform/system-roles': 'platform_roles:view',
    '/platform/administrators': 'platform_users:manage',
  };

  useEffect(() => {
    if (!loading && !user && !isAuthPage) {
      router.push('/login');
    }
    if (!loading && user?.mustChangePassword && !isChangePasswordPage) {
      router.replace('/change-password');
    }
    if (!loading && user && !user.mustChangePassword && isChangePasswordPage) {
      router.replace('/dashboard');
    }
    if (!loading && isPlatformAdmin && !pathname.startsWith('/platform')) {
      router.replace(platformHome);
    }
    if (!loading && user && !isPlatformAdmin && pathname.startsWith('/platform')) {
      router.replace('/dashboard');
    }
    if (!loading && isPlatformAdmin && pathname.startsWith('/platform')) {
      const matched = Object.keys(platformPathPermission).find((path) => pathname === path || pathname.startsWith(`${path}/`));
      const permission = matched ? platformPathPermission[matched] : undefined;
      const superAdminOnly = matched === '/platform/system-roles' || matched === '/platform/administrators';
      const hasAccess = superAdminOnly
        ? isPlatformSuperAdmin
        : !permission || isPlatformSuperAdmin || user?.permissions?.includes(permission);
      if (!hasAccess) router.replace(platformHome);
    }
  }, [loading, user, tenant, isAuthPage, isChangePasswordPage, isPlatformAdmin, pathname, router, platformHome]);

  if (isAuthPage || isChangePasswordPage) {
    return <main className="min-h-dvh bg-background">{children}</main>;
  }

  if (loading) {
    return (
      <div className="w-full min-h-dvh flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-accent animate-pulse" />
          <p className="text-xs text-text-tertiary font-mono tracking-tight">Initializing Nirvagam workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (isPlatformAdmin && !pathname.startsWith('/platform')) {
    return null;
  }

  return (
    <div
      style={
        {
          '--sidebar-w': `${sidebarCollapsed ? 0 : sidebarWidth}px`,
        } as React.CSSProperties
      }
      className="min-h-dvh flex bg-background"
    >
      <Sidebar
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
        width={sidebarWidth}
        collapsed={sidebarCollapsed}
        isResizing={isResizing}
      />
      {!sidebarCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          onMouseDown={(e) => {
            e.preventDefault();
            setIsResizing(true);
          }}
          className={`hidden lg:block sticky top-0 h-dvh w-1 shrink-0 cursor-col-resize transition-colors hover:bg-accent/50 ${
            isResizing ? 'bg-accent' : 'bg-transparent'
          }`}
        />
      )}
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          onOpenMobileNav={() => setMobileNavOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebar}
        />
        <main className="flex-1 min-w-0 px-[clamp(1rem,1.5vw,1.5rem)] py-[clamp(1rem,1.4vw,1.5rem)] page-transition">
          <div
            key={isHeadOffice ? selectedBranchId : 'branch-locked'}
            className="app-content-container"
          >
            {children}
          </div>
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
