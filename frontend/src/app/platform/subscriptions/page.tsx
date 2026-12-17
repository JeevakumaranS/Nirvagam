'use client';

import { useEffect, useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';

type Item = {
  tenantId: string;
  displayName: string;
  subscriptionType: string;
  planName?: string;
  effectiveStatus: string;
  periodStart?: string;
  periodEnd?: string;
  remainingDays: number;
};

type AccessType = 'NONE' | 'TRIAL' | 'PAID';

export default function PlatformSubscriptionsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [selected, setSelected] = useState<Item | null>(null);
  const [accessType, setAccessType] = useState<AccessType>('TRIAL');
  const [duration, setDuration] = useState('14');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [pauseTarget, setPauseTarget] = useState<Item | null>(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const canManage = Boolean(user?.roles?.some((role) => ['SUPER_ADMIN', 'PLATFORM_SUPER_ADMIN'].includes(role)) || user?.permissions?.includes('subscriptions:manage'));

  const load = async (fresh = false) => {
    try {
      setLoading(true);
      setItems(await apiFetch<Item[]>(`/platform/subscriptions?search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}&type=${encodeURIComponent(type)}`, fresh ? { cache: 'reload' } : {}));
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to load subscriptions', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [search, status, type]);

  const metrics = useMemo(() => ({
    total: items.length,
    paid: items.filter((item) => item.subscriptionType === 'PAID').length,
    trials: items.filter((item) => item.subscriptionType === 'TRIAL').length,
    unassigned: items.filter((item) => item.effectiveStatus === 'UNASSIGNED').length,
    expiring: items.filter((item) => item.effectiveStatus === 'EXPIRING_SOON').length,
    expired: items.filter((item) => item.effectiveStatus === 'EXPIRED').length,
    suspended: items.filter((item) => item.effectiveStatus === 'SUSPENDED').length,
  }), [items]);

  const openAccess = (item: Item, next: AccessType) => {
    setSelected(item);
    setAccessType(next);
    setDuration(next === 'TRIAL' ? '14' : '30');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate('');
  };

  const saveAccess = async () => {
    if (!selected) return;
    if (accessType === 'TRIAL' && (!startDate || Number(duration) < 1)) {
      toast({ type: 'error', title: 'Trial details required', message: 'Enter a valid start date and trial duration.' });
      return;
    }
    if (accessType === 'PAID' && (!startDate || !endDate || new Date(endDate) <= new Date(startDate))) {
      toast({ type: 'error', title: 'Paid subscription dates required', message: 'Enter a start date and an end date after the start date.' });
      return;
    }
    setBusy(selected.tenantId);
    try {
      const body: Record<string, unknown> = { type: accessType, reason: `Subscription access updated for ${selected.displayName}` };
      if (accessType === 'TRIAL') { body.durationDays = Number(duration); body.startDate = startDate; }
      if (accessType === 'PAID') { body.startDate = startDate; body.endDate = endDate; }
      await apiFetch(`/platform/tenants/${selected.tenantId}/subscription`, { method: 'POST', body: JSON.stringify(body) });
      setSelected(null);
      await load(true);
      toast({ type: 'success', title: 'Subscription updated', message: 'Access entitlement updated.' });
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to update subscription', message: err.message });
    } finally { setBusy(null); }
  };

  const pause = async () => {
    if (!pauseTarget) return;
    setBusy(pauseTarget.tenantId);
    try {
      await apiFetch(`/platform/tenants/${pauseTarget.tenantId}/pause`, { method: 'POST', body: JSON.stringify({ reason: 'Temporarily paused by administrator' }) });
      setPauseTarget(null);
      await load(true);
      toast({ type: 'success', title: 'Access paused', message: 'Dates are preserved until access is resumed.' });
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to pause access', message: err.message });
    } finally { setBusy(null); }
  };

  const resume = async (item: Item) => {
    setBusy(item.tenantId);
    try {
      const result = await apiFetch<any>(`/platform/tenants/${item.tenantId}/resume`, { method: 'POST' });
      const resumed = result?.data ?? result;
      const nextStatus = String(resumed?.status || '').toUpperCase();
      if (!['ACTIVE', 'TRIALING'].includes(nextStatus)) throw new Error('The server did not activate the subscription.');
      const periodEnd = resumed?.periodEnd ? new Date(resumed.periodEnd) : null;
      const remainingDays = periodEnd ? Math.max(0, Math.ceil((periodEnd.getTime() - Date.now()) / 86400000)) : item.remainingDays;
      await load(true);
      setItems((current) => current.map((row) => row.tenantId === item.tenantId ? { ...row, effectiveStatus: nextStatus, periodStart: resumed.periodStart || row.periodStart, periodEnd: resumed.periodEnd || row.periodEnd, remainingDays } : row));
      toast({ type: 'success', title: 'Access resumed', message: 'Access is active from today with the remaining subscription days.' });
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to resume access', message: err.message });
    } finally { setBusy(null); }
  };

  const canPause = (value: string) => !['UNASSIGNED', 'EXPIRED', 'SUSPENDED'].includes(value);

  return (
    <div className="space-y-5">
      <div><h1 className="text-lg font-semibold">Subscriptions</h1><p className="mt-1 text-xs text-text-secondary">Every registered business appears here, including businesses awaiting assignment.</p></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-7">{Object.entries(metrics).map(([key, value]) => <div key={key} className="rounded-lg border border-border bg-surface p-3"><div className="text-xs capitalize text-text-secondary">{key}</div><div className="mt-1 text-xl font-semibold">{value}</div></div>)}</div>
      <div className="flex flex-wrap gap-2"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search business" className="rounded border border-border bg-background px-3 py-2 text-xs" /><select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded border border-border bg-background px-3 py-2 text-xs"><option value="">All statuses</option><option>ACTIVE</option><option>TRIALING</option><option>EXPIRING_SOON</option><option>SUSPENDED</option><option>EXPIRED</option><option>UNASSIGNED</option></select><select value={type} onChange={(event) => setType(event.target.value)} className="rounded border border-border bg-background px-3 py-2 text-xs"><option value="">All types</option><option>TRIAL</option><option>PAID</option><option>NONE</option></select></div>
      <div className="overflow-x-auto rounded-lg border border-border bg-surface"><table className="w-full min-w-[900px] text-left text-xs"><thead><tr className="border-b border-border text-text-secondary"><th className="p-3">Business</th><th className="p-3">Type / Plan</th><th className="p-3">Status</th><th className="p-3">Start</th><th className="p-3">Expiry</th><th className="p-3">Remaining</th>{canManage && <th className="p-3">Actions</th>}</tr></thead><tbody>{items.map((item) => <tr key={item.tenantId} className="border-b border-border/60"><td className="p-3">{item.displayName}</td><td className="p-3">{item.subscriptionType === 'NONE' ? 'Assign later' : `${item.subscriptionType} · ${item.planName || '—'}`}</td><td className="p-3"><Badge size="sm" variant={['ACTIVE', 'TRIALING'].includes(item.effectiveStatus) ? 'success' : 'warning'}>{item.effectiveStatus}</Badge></td><td className="p-3">{item.periodStart ? new Date(item.periodStart).toLocaleDateString() : '—'}</td><td className="p-3">{item.periodEnd ? new Date(item.periodEnd).toLocaleDateString() : '—'}</td><td className="p-3">{item.remainingDays} days</td>{canManage && <td className="p-3"><div className="flex items-center gap-2"><select value={item.subscriptionType === 'TRIAL' ? 'TRIAL' : item.subscriptionType === 'PAID' ? 'PAID' : 'NONE'} onChange={(event) => openAccess(item, event.target.value as AccessType)} disabled={busy === item.tenantId} className="appearance-auto rounded border border-border bg-background px-2 py-1 pr-7 text-xs"><option value="NONE">Assign later</option><option value="TRIAL">Free trial</option><option value="PAID">Paid subscription</option></select>{item.effectiveStatus === 'SUSPENDED' ? <button disabled={busy === item.tenantId} title="Resume access" aria-label={`Resume access for ${item.displayName}`} className="rounded border border-success/30 p-2 text-success hover:bg-success/10 disabled:opacity-50" onClick={() => resume(item)}><Play className="h-3.5 w-3.5" /></button> : canPause(item.effectiveStatus) ? <button disabled={busy === item.tenantId} title="Pause access" aria-label={`Pause access for ${item.displayName}`} className="rounded border border-warning/30 p-2 text-warning hover:bg-warning/10 disabled:opacity-50" onClick={() => setPauseTarget(item)}><Pause className="h-3.5 w-3.5" /></button> : null}</div></td>}</tr>)}</tbody></table>{loading ? <p className="p-5 text-sm text-text-secondary">Loading businesses…</p> : items.length === 0 ? <p className="p-5 text-sm text-text-secondary">No businesses found.</p> : null}</div>

      <Modal isOpen={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Update access · ${selected.displayName}` : 'Update access'} maxWidth="md">
        <select value={accessType} onChange={(event) => setAccessType(event.target.value as AccessType)} className="w-full rounded border border-border bg-background px-3 py-2 text-sm"><option value="NONE">Assign later — no access</option><option value="TRIAL">Free trial</option><option value="PAID">Paid subscription</option></select>
        {accessType !== 'NONE' && <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><CalendarPicker mode="date" label="Start date" value={startDate} onChange={setStartDate} className="h-10 text-sm" />{accessType === 'TRIAL' ? <label className="text-xs text-text-secondary">Duration (days)<input type="number" min="1" value={duration} onChange={(event) => setDuration(event.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-2 text-sm" /></label> : <CalendarPicker mode="date" label="End date" value={endDate} onChange={setEndDate} className="h-10 text-sm" />}</div>}
        <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="secondary" onClick={() => setSelected(null)}>Cancel</Button><Button variant="primary" disabled={!selected || busy === selected.tenantId} onClick={saveAccess}>Save access</Button></div>
      </Modal>
      <Modal isOpen={Boolean(pauseTarget)} onClose={() => setPauseTarget(null)} title={pauseTarget ? `Pause access · ${pauseTarget.displayName}` : 'Pause access'} maxWidth="sm"><p className="text-sm text-text-secondary">The subscription start and expiry dates will remain unchanged. Access stays paused until you press Resume.</p><div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setPauseTarget(null)}>Cancel</Button><Button variant="primary" disabled={!pauseTarget || busy === pauseTarget.tenantId} onClick={pause}>Pause access</Button></div></Modal>
    </div>
  );
}
