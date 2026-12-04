'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { apiFetch } from '@/lib/api';
import { createOpeningBalance, loadReconciliationHealth, updateAccountingSettings } from '@/services/accounting/accounting-api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';
import { AccountSelect } from '../AccountSelect';
import { Lock, Unlock, CheckCircle2, AlertTriangle } from 'lucide-react';

export type GovernanceMode = 'OPENING_BALANCES' | 'PERIOD_LOCK' | 'RECON_HEALTH' | 'SETTINGS';

const SYSTEM_ACCOUNT_MAPPINGS = [
  ['AR_CONTROL', 'Accounts Receivable'],
  ['AP_CONTROL', 'Accounts Payable'],
  ['INVENTORY', 'Inventory'],
  ['CASH_DEFAULT', 'Default Cash'],
  ['BANK_DEFAULT', 'Default Bank'],
  ['SALES_REVENUE', 'Sales Revenue'],
  ['SERVICE_INCOME', 'Service Income'],
  ['COGS', 'Cost of Goods Sold'],
  ['PURCHASES', 'Purchases'],
  ['INPUT_CGST', 'Input CGST'],
  ['INPUT_SGST', 'Input SGST'],
  ['INPUT_IGST', 'Input IGST'],
  ['OUTPUT_CGST', 'Output CGST'],
  ['OUTPUT_SGST', 'Output SGST'],
  ['OUTPUT_IGST', 'Output IGST'],
  ['RETAINED_EARNINGS', 'Retained Earnings'],
] as const;

const MAPPING_ACCOUNT_TYPES: Record<string, string> = {
  AR_CONTROL: 'ASSET',
  AP_CONTROL: 'LIABILITY',
  INVENTORY: 'ASSET',
  CASH_DEFAULT: 'ASSET',
  BANK_DEFAULT: 'ASSET',
  SALES_REVENUE: 'INCOME',
  SERVICE_INCOME: 'INCOME',
  COGS: 'EXPENSE',
  PURCHASES: 'EXPENSE',
  INPUT_CGST: 'ASSET',
  INPUT_SGST: 'ASSET',
  INPUT_IGST: 'ASSET',
  OUTPUT_CGST: 'LIABILITY',
  OUTPUT_SGST: 'LIABILITY',
  OUTPUT_IGST: 'LIABILITY',
  RETAINED_EARNINGS: 'EQUITY',
};

const ESSENTIAL_MAPPING_KEYS = new Set([
  'AR_CONTROL', 'AP_CONTROL', 'INVENTORY', 'SALES_REVENUE', 'SERVICE_INCOME',
  'COGS', 'PURCHASES', 'INPUT_CGST', 'INPUT_SGST', 'INPUT_IGST',
  'OUTPUT_CGST', 'OUTPUT_SGST', 'OUTPUT_IGST', 'RETAINED_EARNINGS',
]);

interface SetupAndGovernanceViewProps {
  mode: GovernanceMode;
  state: AccountingState;
  branchId: string;
  actor: string;
  canManageOpening: boolean;
  canLockPeriod: boolean;
  canEditSettings: boolean;
  onRefresh: () => void;
}

export function SetupAndGovernanceView({
  mode,
  state,
  branchId,
  actor,
  canManageOpening,
  canLockPeriod,
  canEditSettings,
  onRefresh,
}: SetupAndGovernanceViewProps) {
  const { toast } = useToast();
  const [openingEdits, setOpeningEdits] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    state.accounts.forEach((a) => {
      map[a.id] = String(a.openingBalance);
    });
    return map;
  });
  const [openingDate, setOpeningDate] = useState(state.settings.openingBalancesDate);
  const [openingSide, setOpeningSide] = useState<'DEBIT' | 'CREDIT'>('DEBIT');
  const [openingTypeFilter, setOpeningTypeFilter] = useState<'ALL' | 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE'>('ALL');
  const [fyName, setFyName] = useState('FY 2027-28');
  const [fyStart, setFyStart] = useState('2027-04-01');
  const [fyEnd, setFyEnd] = useState('2028-03-31');

  const [healthItems, setHealthItems] = useState<any[]>([]);
  const requestedPeriodOverlaps = state.periods.some((period) =>
    fyStart <= period.endDate.slice(0, 10) && fyEnd >= period.startDate.slice(0, 10),
  );
  useEffect(() => {
    if (mode !== 'RECON_HEALTH') return;
    void loadReconciliationHealth({}).then(setHealthItems).catch(() => setHealthItems([]));
  }, [mode, state]);

  const openingAccounts = useMemo(() => state.accounts
    .filter((account) => account.isActive && account.normalBalance === openingSide && (openingTypeFilter === 'ALL' || account.type === openingTypeFilter))
    .sort((a, b) => a.type.localeCompare(b.type) || a.groupName.localeCompare(b.groupName) || a.code.localeCompare(b.code, undefined, { numeric: true })), [openingSide, openingTypeFilter, state.accounts]);
  const debitOpeningAccounts = state.accounts.filter((account) => account.isActive && account.normalBalance === 'DEBIT');
  const creditOpeningAccounts = state.accounts.filter((account) => account.isActive && account.normalBalance === 'CREDIT');
  const debitOpeningTotal = debitOpeningAccounts.reduce((sum, account) => sum + Math.max(0, Number(openingEdits[account.id] || 0)), 0);
  const creditOpeningTotal = creditOpeningAccounts.reduce((sum, account) => sum + Math.max(0, Number(openingEdits[account.id] || 0)), 0);

  const handleSaveOpening = (finalise: boolean) => {
    try {
      const postingBranchId = branchId === 'ALL' ? state.branches[0]?.id : branchId;
      if (!postingBranchId) throw new Error('Select a branch before entering opening balances');
      const lines = Object.entries(openingEdits).map(([accountId, val]) => {
        const amount = Number(val || 0);
        const account = state.accounts.find((item) => item.id === accountId);
        const debitNormal = account?.normalBalance === 'DEBIT';
        return { accountId, debit: amount > 0 && debitNormal ? amount : 0, credit: amount > 0 && !debitNormal ? amount : 0 };
      }).filter((line) => line.debit > 0 || line.credit > 0);
      void createOpeningBalance({ branchId: postingBranchId, openingDate, finalize: finalise, lines })
        .then(() => { toast({ title: finalise ? 'Opening balances finalised' : 'Opening balance draft saved', type: 'success' }); onRefresh(); })
        .catch((err) => toast({ title: 'Opening balance rejected', message: err instanceof Error ? err.message : 'The batch must balance exactly', type: 'error' }));
    } catch (err) {
      toast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to save opening balances',
        type: 'error',
      });
    }
  };

  if (mode === 'OPENING_BALANCES') {
    const renderOpeningSection = (title: string, accounts: typeof openingAccounts, total: number, tone: 'debit' | 'credit') => (
      <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border bg-surface-secondary/60 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
              <p className="mt-0.5 text-xs text-text-secondary">{accounts.length} account{accounts.length === 1 ? '' : 's'}</p>
            </div>
            <span className={`font-mono text-sm font-semibold ${tone === 'debit' ? 'text-accent' : 'text-emerald-600'}`}>
              {formatINR(total)}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-2xl border border-border bg-surface p-1" role="tablist" aria-label="Opening balance side">
              <button type="button" role="tab" aria-selected={openingSide === 'DEBIT'} onClick={() => setOpeningSide('DEBIT')} className={`min-w-24 rounded-xl px-4 py-2 text-sm font-medium transition-all ${openingSide === 'DEBIT' ? 'bg-accent text-white shadow-sm' : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary'}`}>Debit</button>
              <button type="button" role="tab" aria-selected={openingSide === 'CREDIT'} onClick={() => setOpeningSide('CREDIT')} className={`min-w-24 rounded-xl px-4 py-2 text-sm font-medium transition-all ${openingSide === 'CREDIT' ? 'bg-accent text-white shadow-sm' : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary'}`}>Credit</button>
            </div>
            <label className="flex items-center gap-3 text-sm font-medium text-text-secondary">Group by
              <select value={openingTypeFilter} onChange={(event) => setOpeningTypeFilter(event.target.value as typeof openingTypeFilter)} className="accounting-native-select h-10 min-w-44 rounded-xl border border-border bg-surface px-3 text-sm text-text-primary shadow-sm"><option value="ALL">All Types</option><option value="ASSET">Assets</option><option value="LIABILITY">Liabilities</option><option value="EQUITY">Equity</option><option value="INCOME">Income</option><option value="EXPENSE">Expenses</option></select>
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] table-fixed text-left text-sm">
            <colgroup><col className="w-24" /><col /><col className="w-44" /><col className="w-40" /></colgroup>
            <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
              <tr><th className="px-3 py-2.5">Code</th><th className="px-3 py-2.5">Account</th><th className="px-3 py-2.5">Group</th><th className="px-3 py-2.5 text-right">{tone === 'debit' ? 'Debit' : 'Credit'} (₹)</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accounts.length === 0 ? <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-text-tertiary">No accounts in this section.</td></tr> : accounts.map((account) => (
                <tr key={account.id} className="hover:bg-surface-secondary/40">
                  <td className="px-3 py-2 font-mono text-xs text-text-tertiary">{account.code}</td>
                  <td className="truncate px-3 py-2 font-medium text-text-primary" title={account.name}>{account.name}</td>
                  <td className="truncate px-3 py-2 text-xs text-text-secondary" title={account.groupName}>{account.groupName}</td>
                  <td className="px-3 py-2 text-right"><Input type="number" min="0" step="0.01" disabled={!canManageOpening || state.settings.openingBalancesFinalised} value={openingEdits[account.id] ?? '0'} onChange={(event) => setOpeningEdits((previous) => ({ ...previous, [account.id]: event.target.value }))} className="ml-auto w-32 text-right font-mono" /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-border bg-surface-secondary/70"><tr><td colSpan={3} className="px-3 py-2.5 text-right text-xs font-semibold uppercase text-text-secondary">Section total</td><td className="px-3 py-2.5 text-right font-mono font-semibold">{formatINR(total)}</td></tr></tfoot>
          </table>
        </div>
      </section>
    );

    return (
      <div className="space-y-5">
        <div className="accounting-action-bar items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-text-primary">Opening Balance Management</h2>
          </div>
          <div className="flex flex-wrap items-end justify-end gap-2">
            <label className="min-w-[9rem] text-xs font-medium text-text-secondary"><span className="mb-1 block">Opening date</span>
            <CalendarPicker
              mode="date"
              value={openingDate}
              onChange={setOpeningDate}
              aria-label="Opening date"
              className="w-full"
            />
            </label>
            {canManageOpening && !state.settings.openingBalancesFinalised && (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => handleSaveOpening(false)}>
                  Save Draft
                </Button>
                <Button type="button" size="sm" onClick={() => handleSaveOpening(true)}>
                  Finalise Opening Balances
                </Button>
              </>
            )}
          </div>
        </div>

        {renderOpeningSection(openingSide === 'DEBIT' ? 'Debit balances' : 'Credit balances', openingAccounts, openingSide === 'DEBIT' ? debitOpeningTotal : creditOpeningTotal, openingSide === 'DEBIT' ? 'debit' : 'credit')}
      </div>
    );
  }

  if (mode === 'PERIOD_LOCK') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-text-primary">
            Financial Years & Period Locking
          </h2>
          <p className="text-xs text-text-secondary">
            Posting into locked periods or closed financial years is blocked by the accounting engine.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <h3 className="text-sm font-bold text-text-primary">Financial Years</h3>
            {state.financialYears.map((fy) => (
              <div
                key={fy.id}
                className="flex items-center justify-between rounded-lg border border-border p-3 text-sm"
              >
                <div>
                  <div className="font-semibold text-text-primary">{fy.name}</div>
                  <div className="text-xs text-text-secondary">
                    {fy.startDate} to {fy.endDate}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={fy.isClosed ? 'danger' : fy.isActive ? 'success' : 'outline'}>
                    {fy.isClosed ? 'Closed' : fy.isActive ? 'Active' : 'Open'}
                  </Badge>
                  {canLockPeriod && !fy.isClosed && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!window.confirm(`Close ${fy.name}? This locks all periods.`)) return;
                        const yearPeriod = state.periods.find((period) => period.financialYearId === fy.id && period.name === fy.name)
                          || state.periods.find((period) => period.financialYearId === fy.id);
                        if (!yearPeriod) {
                          toast({ title: 'Unable to close financial year', message: 'The financial year period could not be found.', type: 'error' });
                          return;
                        }
                        void apiFetch(`/accounting/fiscal-periods/${yearPeriod.id}/close`, { method: 'POST' })
                          .then(() => { toast({ title: `${fy.name} closed`, type: 'success' }); onRefresh(); })
                          .catch((err) => toast({ title: 'Unable to close financial year', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
                      }}
                    >
                      Close FY
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {canLockPeriod && (
              <div className="flex flex-wrap gap-2 pt-2">
                <Input value={fyName} onChange={(e) => setFyName(e.target.value)} className="w-32" />
                <CalendarPicker
                  mode="range"
                  from={fyStart}
                  to={fyEnd}
                  onChange={({ from, to }) => {
                    setFyStart(from);
                    setFyEnd(to);
                  }}
                  aria-label="Financial year date range"
                  className="w-64"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={requestedPeriodOverlaps || !fyName.trim() || fyStart > fyEnd}
                  onClick={() => {
                    if (requestedPeriodOverlaps) {
                      toast({ title: 'Period overlaps an existing financial year', message: 'Use the existing period or choose a non-overlapping date range.', type: 'error' });
                      return;
                    }
                    void apiFetch('/accounting/fiscal-periods', { method: 'POST', body: JSON.stringify({ name: fyName, startDate: fyStart, endDate: fyEnd }) })
                      .then(() => { toast({ title: 'Financial year period created', type: 'success' }); onRefresh(); })
                      .catch((err) => toast({ title: 'Unable to create period', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
                  }}
                >
                  Add FY
                </Button>
              </div>
            )}
            {requestedPeriodOverlaps && canLockPeriod && (
              <p className="text-xs text-text-secondary">
                The selected dates overlap an existing accounting period. Use that period or choose dates after its end.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
            <h3 className="text-sm font-bold text-text-primary">Accounting Periods</h3>
            {state.periods.length === 0 && (
              <p className="rounded-lg border border-dashed border-border p-3 text-sm text-text-secondary">
                No accounting periods have been created yet.
              </p>
            )}
            {state.periods.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium text-text-primary">{p.name}</span>{' '}
                  <span className="text-xs text-text-tertiary">
                    ({p.startDate} – {p.endDate})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={p.isLocked ? 'danger' : 'success'}>
                    {p.isLocked ? 'Locked' : 'Open'}
                  </Badge>
                  {canLockPeriod && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        void apiFetch(`/accounting/fiscal-periods/${p.id}/${p.isLocked ? 'reopen' : 'lock'}`, { method: 'POST' })
                          .then(() => { toast({ title: p.isLocked ? `${p.name} reopened` : `${p.name} locked`, type: 'info' }); onRefresh(); })
                          .catch((err) => toast({ title: 'Unable to update period', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
                      }}
                    >
                      {p.isLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'RECON_HEALTH') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Reconciliation Health</h2>
          <p className="text-xs text-text-secondary">
            Live tie-out checks across Trial Balance, Balance Sheet, Cash/Bank Books, and AR/AP subledgers.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {healthItems.map((item) => (
            <div key={item.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-text-primary">{item.label}</span>
                {item.status === 'MATCHED' ? (
                  <Badge variant="success">
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Matched
                  </Badge>
                ) : (
                  <Badge variant="warning">
                    <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Diff: {formatINR(item.difference)}
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-text-secondary">{item.detail}</p>
              <div className="mt-2 flex gap-4 font-mono text-xs text-text-tertiary">
                <span>GL/Expected: {formatINR(item.expected)}</span>
                <span>Subledger/Actual: {formatINR(item.actual)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-text-primary">Accounting Settings & Integrations</h2>
        <p className="text-xs text-text-secondary">
          Configure Inventory COGS method, GST defaults, and POS ledger synchronization.
        </p>
      </div>
      <div className="space-y-4 rounded-xl border border-border bg-surface p-4 text-sm">
        <div className="accounting-action-bar justify-between">
          <div>
            <div className="font-semibold text-text-primary">Inventory Accounting Method</div>
            <div className="text-xs text-text-secondary">
              Perpetual posts Inventory Dr on purchase and COGS Dr / Inventory Cr on each sale.
            </div>
          </div>
          <select
            disabled={!canEditSettings}
            value={state.settings.inventoryMethod}
            onChange={(e) => {
              void updateAccountingSettings({ inventoryMethod: e.target.value as 'PERPETUAL' | 'PERIODIC' })
                .then(() => { toast({ title: 'Inventory method updated', type: 'success' }); onRefresh(); })
                .catch((err) => toast({ title: 'Unable to update settings', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
            }}
            className="accounting-native-select rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
          >
            <option value="PERPETUAL">Perpetual (Default)</option>
            <option value="PERIODIC">Periodic</option>
          </select>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex items-start gap-3 rounded-lg border border-border bg-surface p-4">
            <input
              type="checkbox"
              disabled={!canEditSettings}
              checked={Boolean(state.settings.approvalRequired)}
              onChange={(e) => {
                void updateAccountingSettings({ approvalRequired: e.target.checked })
                  .then(() => { toast({ title: 'Approval workflow updated', type: 'success' }); onRefresh(); })
                  .catch((err) => toast({ title: 'Unable to update settings', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
              }}
            />
            <span>
              <span className="block font-semibold text-text-primary">Require journal approval</span>
              <span className="block text-xs text-text-secondary">New journals submitted by non-approvers remain pending until approved.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-lg border border-border bg-surface p-4">
            <input
              type="checkbox"
              disabled={!canEditSettings}
              checked={Boolean(state.settings.allowBackdatedPosting)}
              onChange={(e) => {
                void updateAccountingSettings({ allowBackdatedPosting: e.target.checked })
                  .then(() => { toast({ title: 'Backdated posting setting updated', type: 'success' }); onRefresh(); })
                  .catch((err) => toast({ title: 'Unable to update settings', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
              }}
            />
            <span>
              <span className="block font-semibold text-text-primary">Allow backdated posting</span>
              <span className="block text-xs text-text-secondary">Controls whether authorized workflows may use dates before today.</span>
            </span>
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1 rounded-lg border border-border bg-surface p-4">
            <span className="block font-semibold text-text-primary">Default cash account</span>
            <AccountSelect
              accounts={state.accounts}
              value={state.settings.defaultCashAccountId || ''}
              disabled={!canEditSettings}
              accountPredicate={(account) => Boolean(account.isCash)}
              onChange={(accountId) => void updateAccountingSettings({ defaultCashAccountId: accountId || null }).then(() => { toast({ title: 'Default cash account updated', type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Unable to update settings', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }))}
              placeholder="Not configured"
            />
          </label>
          <label className="space-y-1 rounded-lg border border-border bg-surface p-4">
            <span className="block font-semibold text-text-primary">Default bank account</span>
            <AccountSelect
              accounts={state.accounts}
              value={state.settings.defaultBankAccountId || ''}
              disabled={!canEditSettings}
              accountPredicate={(account) => Boolean(account.isBank)}
              onChange={(accountId) => void updateAccountingSettings({ defaultBankAccountId: accountId || null }).then(() => { toast({ title: 'Default bank account updated', type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Unable to update settings', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }))}
              placeholder="Not configured"
            />
          </label>
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-surface p-4">
          <div>
            <div className="font-semibold text-text-primary">Default account mappings</div>
            <div className="text-xs text-text-secondary">System accounts are initialized automatically for integrated posting workflows.</div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {SYSTEM_ACCOUNT_MAPPINGS.filter(([key]) => ESSENTIAL_MAPPING_KEYS.has(key)).map(([key, label]) => {
              const account = state.accounts.find((item) => item.id === state.settings.accountMappings?.[key]);
              return (
                <div key={key} className="flex items-center justify-between gap-2 rounded border border-border px-3 py-2 text-xs">
                  <span className="text-text-primary">{label}</span>
                  <span className="max-w-[60%] truncate text-right font-medium text-text-secondary" title={account ? `${account.code} — ${account.name}` : 'Not configured'}>
                    {account ? `${account.code} — ${account.name}` : 'Not configured'}
                  </span>
                </div>
              );
            })}
          </div>
          {canEditSettings && (
            <details className="rounded border border-border px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-text-primary">Advanced account mapping</summary>
              <p className="mt-2 text-xs text-text-secondary">Optional overrides for authorized users. Only accounts valid for each function can be selected.</p>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {SYSTEM_ACCOUNT_MAPPINGS.filter(([key]) => key !== 'CASH_DEFAULT' && key !== 'BANK_DEFAULT').map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-2 rounded border border-border px-3 py-2 text-xs">
                    <span className="text-text-primary">{label}</span>
                    <AccountSelect
                      accounts={state.accounts}
                      value={state.settings.accountMappings?.[key] || ''}
                      allowClear
                      accountPredicate={(account) => account.isActive && account.type === MAPPING_ACCOUNT_TYPES[key]}
                      onChange={(accountId) => {
                        const next = { ...(state.settings.accountMappings || {}) };
                        if (accountId) next[key] = accountId;
                        else delete next[key];
                        void updateAccountingSettings({ accountMappings: next })
                          .then(() => { toast({ title: `${label} mapping updated`, type: 'success' }); onRefresh(); })
                          .catch((err) => toast({ title: 'Unable to update mapping', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
                      }}
                      placeholder="Use system default"
                      className="max-w-[60%]"
                    />
                  </label>
                ))}
              </div>
            </details>
          )}
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-surface p-4">
          <div>
            <div className="font-semibold text-text-primary">Cash-flow classifications</div>
            <div className="text-xs text-text-secondary">Override the default statement classification for non-cash accounts.</div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {state.accounts.filter((account) => !account.isCash && !account.isBank).map((account) => {
              const current = state.settings.cashFlowClassifications?.[account.id] || '';
              return <label key={account.id} className="flex items-center justify-between gap-2 rounded border border-border px-3 py-2 text-xs">
                <span className="text-text-primary">{account.code} — {account.name}</span>
                <select
                  disabled={!canEditSettings}
                  value={current}
                  onChange={(e) => {
                    const next = { ...(state.settings.cashFlowClassifications || {}) };
                    if (e.target.value) next[account.id] = e.target.value;
                    else delete next[account.id];
                    void updateAccountingSettings({ cashFlowClassifications: next }).then(() => { toast({ title: 'Cash-flow classification updated', type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Unable to update classification', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
                  }}
                  className="accounting-native-select rounded border border-border bg-surface px-2 py-1 text-xs text-text-primary"
                >
                  <option value="">Default</option>
                  <option value="OPERATING">Operating</option>
                  <option value="INVESTING">Investing</option>
                  <option value="FINANCING">Financing</option>
                  <option value="NON_CASH">Non-cash</option>
                </select>
              </label>;
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
