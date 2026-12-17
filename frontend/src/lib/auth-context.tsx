'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { apiFetch, isSubscriptionAccessError } from './api';
import { clearReportDataset } from '../services/reports/live-dataset';

export interface UserSession {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  branchId?: string;
  isHeadOffice?: boolean;
  platformAdmin?: boolean;
  mustChangePassword?: boolean;
}

export interface TenantSession {
  id: string;
  name: string;
  slug: string;
  status: string;
}

export interface ActiveBusinessSession {
  id: string;
  legalName: string;
  tradeName: string;
  branchId: string;
  branchName: string;
}

export interface SubscriptionSession {
  planName?: string | null;
  subscriptionType: string;
  status: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  remainingDays: number;
}

export type TextSizePreference = 'small' | 'medium' | 'large';

const TEXT_SIZE_PX: Record<TextSizePreference, string> = {
  small: '14px',
  medium: '16px',
  large: '18px',
};

function accessSignature(profile: any): string {
  const roles = (profile.userRoles || profile.roles || [])
    .map((item: any) => item.role?.name || item.role || item)
    .sort();
  const permissions = [...(profile.permissions || [])].sort();
  return JSON.stringify({ roles, permissions });
}

interface AuthContextType {
  user: UserSession | null;
  tenant: TenantSession | null;
  activeBusiness: ActiveBusinessSession | null;
  subscription: SubscriptionSession | null;
  token: string | null;
  loading: boolean;
  theme: 'light' | 'dark';
  textSize: TextSizePreference;
  login: (credentials: any) => Promise<any>;
  logout: () => void;
  toggleTheme: () => void;
  setTextSize: (size: TextSizePreference) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [tenant, setTenant] = useState<TenantSession | null>(null);
  const [activeBusiness, setActiveBusiness] = useState<ActiveBusinessSession | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionSession | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [textSize, setTextSizeState] = useState<TextSizePreference>('medium');
  const [accessChangeNotice, setAccessChangeNotice] = useState(false);
  const [subscriptionNotice, setSubscriptionNotice] = useState<string | null>(null);
  const accessSignatureRef = useRef<string | null>(null);

  const applyTextSize = (size: TextSizePreference) => {
    setTextSizeState(size);
    document.documentElement.style.setProperty('--text-size-root', TEXT_SIZE_PX[size]);
  };

  useEffect(() => {
    const handleSubscriptionBlocked = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      const notice = /suspended|paused/i.test(message || '')
        ? 'Your organization’s subscription is currently paused. Please contact your platform administrator to resume access.'
        : /expired|validity/i.test(message || '')
          ? 'Your organization’s subscription has expired. Please contact your platform administrator to renew access.'
          : 'Your organization does not have an active trial or paid subscription. Please contact your platform administrator to activate access.';
      setSubscriptionNotice(
        notice,
      );
    };
    window.addEventListener('nirvagam:subscription-blocked', handleSubscriptionBlocked);
    return () => window.removeEventListener('nirvagam:subscription-blocked', handleSubscriptionBlocked);
  }, []);

  useEffect(() => {
    // Check saved theme
    const savedTheme = localStorage.getItem('nirvagam_theme') as 'light' | 'dark' | null;
    const initialTheme = savedTheme || 'light';
    setTheme(initialTheme);
    document.documentElement.setAttribute('data-theme', initialTheme);

    // Check saved text size
    const savedTextSize = localStorage.getItem('nirvagam_text_size') as TextSizePreference | null;
    if (savedTextSize && TEXT_SIZE_PX[savedTextSize]) {
      applyTextSize(savedTextSize);
    } else {
      applyTextSize('medium');
    }

    const applyProfile = (profile: any) => {
      if (!profile) return;
      const nextAccessSignature = accessSignature(profile);
      if (
        accessSignatureRef.current &&
        accessSignatureRef.current !== nextAccessSignature
      ) {
        setAccessChangeNotice(true);
        return;
      }
      accessSignatureRef.current = nextAccessSignature;
      const assignments = Array.isArray(profile.branchAssignments) ? profile.branchAssignments : [];
      const isHeadOffice = Boolean(
        profile.isHeadOffice ??
          assignments.some((ba: any) => Boolean(ba?.branch?.isHeadOffice)),
      );
      setUser({
        id: profile.id,
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
        roles: profile.userRoles?.map((ur: any) => ur.role?.name || ur.role || ur) || [],
        permissions: profile.permissions || [],
        branchId: profile.branchId ?? assignments[0]?.branch?.id,
        isHeadOffice,
        platformAdmin: Boolean(profile.platformAdmin),
        mustChangePassword: Boolean(profile.mustChangePassword),
      });
      const perUserSize = localStorage.getItem(
        `nirvagam_text_size_${profile.id}`,
      ) as TextSizePreference | null;
      if (perUserSize && TEXT_SIZE_PX[perUserSize]) applyTextSize(perUserSize);
      setTenant(profile.tenant || null);
      setSubscription(profile.subscription || null);
      if (profile.branchAssignments?.[0]?.branch) {
        const b = profile.branchAssignments[0].branch;
        setActiveBusiness({
          id: b.business.id,
          legalName: b.business.legalName,
          tradeName: b.business.tradeName,
          branchId: b.id,
          branchName: b.name,
        });
      } else {
        setActiveBusiness(null);
      }
    };

    // Check token and initialize profile
    const storedToken = token || localStorage.getItem('nirvagam_access_token');
    if (storedToken) {
      setToken(storedToken);
      const refreshProfile = () => apiFetch('/auth/me').then(applyProfile);
      const handleFocus = () => { void refreshProfile().catch(() => {}); };
      const eventController = new AbortController();
      const accessEventsUrl = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/auth/access-events`;
      void fetch(accessEventsUrl, {
        headers: {
          Authorization: `Bearer ${storedToken}`,
          Accept: 'text/event-stream',
        },
        cache: 'no-store',
        signal: eventController.signal,
      }).then(async (response) => {
        if (!response.ok || !response.body) return;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!eventController.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() || '';
          if (events.some((event) => event.includes('access_changed'))) {
            setAccessChangeNotice(true);
            break;
          }
        }
      }).catch(() => {});
      window.addEventListener('focus', handleFocus);
      // Keep access changes reliable even if the SSE connection is interrupted
      // or the role was edited from another server instance.
      const accessCheckInterval = window.setInterval(() => {
        void refreshProfile().catch(() => {});
      }, 10000);
      refreshProfile()
        .catch((error: any) => {
          if (isSubscriptionAccessError(error)) {
            return;
          }
          localStorage.removeItem('nirvagam_access_token');
          localStorage.removeItem('nirvagam_refresh_token');
          setToken(null);
          setUser(null);
        })
        .finally(() => setLoading(false));
      return () => {
        window.removeEventListener('focus', handleFocus);
        window.clearInterval(accessCheckInterval);
        eventController.abort();
      };
    } else {
      setLoading(false);
    }
  }, [token]);

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    localStorage.setItem('nirvagam_theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  const setTextSize = (size: TextSizePreference) => {
    applyTextSize(size);
    localStorage.setItem('nirvagam_text_size', size);
    if (user?.id) {
      localStorage.setItem(`nirvagam_text_size_${user.id}`, size);
    }
  };

  const login = async (credentials: any) => {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });

    if (data.workspaceSelectionRequired) {
      return data;
    }

    localStorage.setItem('nirvagam_access_token', data.accessToken);
    localStorage.setItem('nirvagam_refresh_token', data.refreshToken);
    clearReportDataset();
    setToken(data.accessToken);
    setUser(data.user);
    accessSignatureRef.current = accessSignature(data.user);
    setAccessChangeNotice(false);
    setTenant(data.tenant);
    setActiveBusiness(data.activeBusiness);
    setSubscription(data.subscription || null);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('nirvagam_access_token');
    localStorage.removeItem('nirvagam_refresh_token');
    clearReportDataset();
    setToken(null);
    setUser(null);
    setTenant(null);
    setActiveBusiness(null);
    setSubscription(null);
    accessSignatureRef.current = null;
    setAccessChangeNotice(false);
    setSubscriptionNotice(null);
    window.location.href = '/login';
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        activeBusiness,
        subscription,
        token,
        loading,
        theme,
        textSize,
        login,
        logout,
        toggleTheme,
        setTextSize,
      }}
    >
      {children}
      {accessChangeNotice && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-modal">
            <h2 className="text-base font-semibold text-text-primary">Access updated</h2>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              Your role or permissions have changed. Please log in again to continue with the updated access.
            </p>
            <button
              type="button"
              onClick={logout}
              className="mt-5 min-h-10 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:opacity-90"
            >
              Log in again
            </button>
          </div>
        </div>
      )}
      {subscriptionNotice && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="subscription-access-title"
            className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
          >
            <div className="border-b border-border bg-surface-secondary/60 px-6 py-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warning/15 text-warning">
                <span className="text-xl font-semibold">!</span>
              </div>
              <h2 id="subscription-access-title" className="mt-3 text-lg font-semibold text-text-primary">
                Workspace access unavailable
              </h2>
            </div>
            <div className="px-6 py-5 text-center">
              <p className="text-sm leading-6 text-text-secondary">
                Access to this workspace is currently unavailable.
              </p>
              <p className="mt-2 text-sm leading-6 text-text-secondary">{subscriptionNotice}</p>
              <p className="mt-2 text-xs leading-5 text-text-tertiary">
                After the administrator updates access, sign in again to continue.
              </p>
              <button
                type="button"
                onClick={logout}
                className="mt-6 min-h-10 rounded-lg bg-accent px-5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                Return to sign in
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
