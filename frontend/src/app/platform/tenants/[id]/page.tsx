'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ArrowLeft, Building2, History, Save, ShieldCheck } from 'lucide-react';

interface TenantDetail {
  id: string;
  slug: string;
  displayName: string;
  schemaName: string;
  status: 'active' | 'suspended' | 'disabled';
  planId: string | null;
  region: string | null;
  createdAt: string;
  suspendedAt: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  usage: {
    users: number;
    branches: number;
    invoices: number;
    products: number;
    estimatedStorageMb: number;
  };
  config: {
    planTier: 'STARTER' | 'BUSINESS' | 'PROFESSIONAL' | 'ENTERPRISE';
    limits: {
      maxUsers: number;
      maxStorageMb: number;
      maxRecords: number;
      apiRateLimitPerMin: number;
    };
    featureToggles: {
      pos: boolean;
      sales: boolean;
      purchases: boolean;
      inventory: boolean;
      accounting: boolean;
      gst: boolean;
      reports: boolean;
    };
    accessValidity: {
      startDate: string | null;
      expiryDate: string | null;
    };
    ipAllowlist: string[];
    sessionTimeoutMinutes: number;
  };
  auditLogs: Array<{
    id: string;
    action: string;
    actor_id: string | null;
    metadata: any;
    created_at: string;
  }>;
}

const MODULE_LABELS: Array<{ key: keyof TenantDetail['config']['featureToggles']; label: string }> = [
  { key: 'pos', label: 'POS Checkout' },
  { key: 'sales', label: 'Sales & Billing' },
  { key: 'purchases', label: 'Purchases & GRN' },
  { key: 'inventory', label: 'Inventory & Stock' },
  { key: 'accounting', label: 'Double-Entry Accounting' },
  { key: 'gst', label: 'GST Management' },
  { key: 'reports', label: 'Reports & Analytics' },
];

export default function SuperAdminTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const tenantId = params?.id;
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<TenantDetail | null>(null);

  // Editable configuration state
  const [status, setStatus] = useState<'active' | 'suspended' | 'disabled'>('active');
  const [planTier, setPlanTier] = useState<'STARTER' | 'BUSINESS' | 'PROFESSIONAL' | 'ENTERPRISE'>('BUSINESS');
  const [maxUsers, setMaxUsers] = useState('25');
  const [maxStorageMb, setMaxStorageMb] = useState('5120');
  const [maxRecords, setMaxRecords] = useState('100000');
  const [apiRateLimitPerMin, setApiRateLimitPerMin] = useState('120');
  const [featureToggles, setFeatureToggles] = useState<TenantDetail['config']['featureToggles']>({
    pos: true,
    sales: true,
    purchases: true,
    inventory: true,
    accounting: true,
    gst: true,
    reports: true,
  });
  const [startDate, setStartDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [ipAllowlistText, setIpAllowlistText] = useState('');
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState('480');

  const loadDetail = useCallback(async () => {
    if (!tenantId) return;
    try {
      setLoading(true);
      const res = await apiFetch<any>(`/tenants/${tenantId}`);
      const data: TenantDetail = res?.data || res;
      setDetail(data);
      setStatus((data.status as any) || 'active');
      setPlanTier(data.config.planTier);
      setMaxUsers(String(data.config.limits.maxUsers));
      setMaxStorageMb(String(data.config.limits.maxStorageMb));
      setMaxRecords(String(data.config.limits.maxRecords));
      setApiRateLimitPerMin(String(data.config.limits.apiRateLimitPerMin));
      setFeatureToggles(data.config.featureToggles);
      setStartDate(data.config.accessValidity.startDate || '');
      setExpiryDate(data.config.accessValidity.expiryDate || '');
      setIpAllowlistText((data.config.ipAllowlist || []).join(', '));
      setSessionTimeoutMinutes(String(data.config.sessionTimeoutMinutes || 480));
    } catch (err: any) {
      toast({ type: 'error', title: 'Failed to load tenant', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [tenantId, toast]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (startDate && expiryDate && expiryDate < startDate) {
      toast({
        type: 'warning',
        title: 'Invalid Validity Dates',
        message: 'Expiry date cannot be earlier than start date.',
      });
      return;
    }

    try {
      setSaving(true);
      const ipAllowlist = ipAllowlistText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiFetch<any>(`/tenants/${tenantId}/config`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          config: {
            planTier,
            limits: {
              maxUsers: Number(maxUsers || 1),
              maxStorageMb: Number(maxStorageMb || 100),
              maxRecords: Number(maxRecords || 100),
              apiRateLimitPerMin: Number(apiRateLimitPerMin || 60),
            },
            featureToggles,
            accessValidity: {
              startDate: startDate || null,
              expiryDate: expiryDate || null,
            },
            ipAllowlist,
            sessionTimeoutMinutes: Number(sessionTimeoutMinutes || 480),
          },
        }),
      });
      const updated: TenantDetail = res?.data || res;
      setDetail(updated);
      toast({ type: 'success', title: 'Tenant configuration saved' });
    } catch (err: any) {
      toast({ type: 'error', title: 'Save failed', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-3">
        <Link href="/platform/business-registration">
          <Button variant="secondary" size="sm" icon={<ArrowLeft className="h-3.5 w-3.5" />}>
            Back to Tenants
          </Button>
        </Link>
        <p className="text-sm text-text-secondary">Tenant not found.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/platform/business-registration">
            <Button variant="secondary" size="sm" icon={<ArrowLeft className="h-3.5 w-3.5" />}>
              Back
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-accent" />
              <h1 className="text-lg font-bold text-text-primary">{detail.displayName}</h1>
              <Badge
                size="sm"
                variant={
                  detail.status === 'active'
                    ? 'success'
                    : detail.status === 'suspended'
                      ? 'warning'
                      : 'danger'
                }
              >
                {detail.status}
              </Badge>
            </div>
            <p className="text-xs text-text-secondary font-mono">
              {detail.slug} · {detail.contactEmail || 'No email'} · {detail.contactPhone || 'No phone'} · Created{' '}
              {new Date(detail.createdAt).toLocaleDateString('en-IN')}
            </p>
          </div>
        </div>
      </div>

      {/* Usage Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Active Users</div>
          <div className="mt-1 font-mono text-lg font-bold text-text-primary">
            {detail.usage.users} / {detail.config.limits.maxUsers}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Branches</div>
          <div className="mt-1 font-mono text-lg font-bold text-text-primary">
            {detail.usage.branches}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Records (Invoices + Products)</div>
          <div className="mt-1 font-mono text-lg font-bold text-text-primary">
            {detail.usage.invoices + detail.usage.products} / {detail.config.limits.maxRecords}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Est. Storage</div>
          <div className="mt-1 font-mono text-lg font-bold text-text-primary">
            {detail.usage.estimatedStorageMb} MB / {detail.config.limits.maxStorageMb} MB
          </div>
        </div>
      </div>

      {/* Configuration Section */}
      <form
        onSubmit={handleSaveConfig}
        className="rounded-xl border border-border bg-surface p-5 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-bold text-text-primary">
              Tenant Configuration &amp; Access Controls
            </h2>
          </div>
          <Button type="submit" size="sm" loading={saving} icon={<Save className="h-3.5 w-3.5" />}>
            Save Configuration
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Tenant Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-primary"
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended (Blocks Login &amp; API)</option>
              <option value="disabled">Disabled (Blocks Login &amp; API)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Subscription Plan Tier
            </label>
            <select
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value as any)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-primary"
            >
              <option value="STARTER">Starter</option>
              <option value="BUSINESS">Business</option>
              <option value="PROFESSIONAL">Professional</option>
              <option value="ENTERPRISE">Enterprise</option>
            </select>
          </div>
          <div className="lg:col-span-2">
            <CalendarPicker
              mode="range"
              from={startDate}
              to={expiryDate}
              onChange={({ from, to }) => {
                setStartDate(from);
                setExpiryDate(to);
              }}
              label="Access period"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Input
            label="Max Users"
            type="number"
            min="1"
            value={maxUsers}
            onChange={(e) => setMaxUsers(e.target.value)}
          />
          <Input
            label="Max Storage (MB)"
            type="number"
            min="10"
            value={maxStorageMb}
            onChange={(e) => setMaxStorageMb(e.target.value)}
          />
          <Input
            label="Max Records"
            type="number"
            min="10"
            value={maxRecords}
            onChange={(e) => setMaxRecords(e.target.value)}
          />
          <Input
            label="API Rate Limit (req/min)"
            type="number"
            min="10"
            value={apiRateLimitPerMin}
            onChange={(e) => setApiRateLimitPerMin(e.target.value)}
          />
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-text-primary">
            Module Feature Toggles (Enforced on Backend Guards)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {MODULE_LABELS.map((m) => (
              <div
                key={m.key}
                className="flex items-center justify-between rounded-lg border border-border bg-surface-secondary/30 px-3 py-2 text-xs"
              >
                <span className="font-medium text-text-primary">{m.label}</span>
                <Switch
                  checked={featureToggles[m.key]}
                  onChange={(checked) =>
                    setFeatureToggles((prev) => ({ ...prev, [m.key]: checked }))
                  }
                />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="IP Allowlist (comma-separated, optional)"
            value={ipAllowlistText}
            onChange={(e) => setIpAllowlistText(e.target.value)}
            placeholder="e.g. 103.21.44.10, 127.0.0.1"
          />
          <Input
            label="Session Timeout (minutes)"
            type="number"
            min="5"
            value={sessionTimeoutMinutes}
            onChange={(e) => setSessionTimeoutMinutes(e.target.value)}
          />
        </div>
      </form>

      {/* Audit Log */}
      <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-text-secondary" />
          <h2 className="text-sm font-bold text-text-primary">Configuration Audit Log</h2>
        </div>
        {detail.auditLogs.length === 0 ? (
          <p className="text-xs text-text-tertiary">No configuration changes logged yet.</p>
        ) : (
          <div className="divide-y divide-border text-xs">
            {detail.auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-semibold text-text-primary">{log.action}</span>{' '}
                  <span className="text-text-secondary">
                    by {log.metadata?.actorEmail || log.actor_id || 'Super Admin'}
                  </span>
                  {log.metadata?.previousStatus && log.metadata?.nextStatus && (
                    <span className="ml-2 text-text-tertiary">
                      ({log.metadata.previousStatus} → {log.metadata.nextStatus})
                    </span>
                  )}
                </div>
                <span className="font-mono text-text-tertiary">
                  {new Date(log.created_at).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
