'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { apiFetch } from '@/lib/api';
import { createOpeningBalance, finalizeOpeningBalance, loadOpeningBalanceBatches, loadReconciliationHealth, updateAccountingSettings } from '@/services/accounting/accounting-api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';
import { AccountSelect } from '../AccountSelect';
import { Lock, Unlock, Plus, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp, ClipboardList } from 'lucide-react';

const formatHealthAmount = (value: unknown) => value === null || value === undefined ? 'Unavailable' : formatINR(Number(value));
const formatHealthValue = (item: any, value: unknown) => {
  if (value === null || value === undefined) return 'Unavailable';
  if (item.id === 'bank-reconciliation' || item.id === 'source-duplicates') return new Intl.NumberFormat('en-IN').format(Number(value));
  return formatHealthAmount(value);
};

type HealthFilter = 'ALL' | 'MATCHED' | 'UNMATCHED' | 'UNAVAILABLE';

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

const formatPeriodDate = (value: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value));
const indianFinancialYearDefaults = () => {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return { name: `FY ${startYear}-${String(startYear + 1).slice(-2)}`, start: `${startYear}-04-01`, end: `${startYear + 1}-03-31` };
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
  canApproveOpening?: boolean;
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
  canApproveOpening = false,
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
  const [fyName, setFyName] = useState(() => indianFinancialYearDefaults().name);
  const [fyStart, setFyStart] = useState(() => indianFinancialYearDefaults().start);
  const [fyEnd, setFyEnd] = useState(() => indianFinancialYearDefaults().end);
  const [financialYearModalOpen, setFinancialYearModalOpen] = useState(false);
  const [selectedFinancialYearId, setSelectedFinancialYearId] = useState<string | null>(null);
  const [openingDrafts, setOpeningDrafts] = useState<any[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [selectedDraft, setSelectedDraft] = useState<any | null>(null);
  const [finalizingDraftId, setFinalizingDraftId] = useState<string | null>(null);

  const [healthItems, setHealthItems] = useState<any[]>([]);
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('ALL');
  const healthSummary = useMemo(() => healthItems.reduce((summary, item) => {
    summary.total += 1;
    if (item.status === 'MATCHED') summary.matched += 1;
    else if (item.status === 'UNAVAILABLE') summary.unavailable += 1;
    else summary.discrepancies += 1;
    return summary;
  }, { total: 0, matched: 0, discrepancies: 0, unavailable: 0 }), [healthItems]);
  const visibleHealthItems = useMemo(() => {
    const statusRank: Record<string, number> = { MISMATCH: 0, UNAVAILABLE: 1, MATCHED: 2 };
    return [...healthItems]
      .filter((item) => healthFilter === 'ALL' || item.status === healthFilter || (healthFilter === 'UNMATCHED' && item.status === 'MISMATCH'))
      .sort((a, b) => (statusRank[a.status] ?? 3) - (statusRank[b.status] ?? 3) || String(a.label).localeCompare(String(b.label)));
  }, [healthFilter, healthItems]);
  const requestedPeriodOverlaps = state.periods.some((period) =>
    fyStart <= period.endDate.slice(0, 10) && fyEnd >= period.startDate.slice(0, 10),
  );
  useEffect(() => {
    if (mode !== 'RECON_HEALTH') return;
    void loadReconciliationHealth({ branchId: branchId === 'ALL' ? undefined : branchId, to: new Date().toISOString() }).then(setHealthItems).catch(() => setHealthItems([]));
  }, [branchId, mode, state]);

  useEffect(() => {
    if (mode !== 'OPENING_BALANCES') return;
    void loadOpeningBalanceBatches()
      .then((batches) => setOpeningDrafts((batches || []).filter((batch: any) => batch.status === 'DRAFT')))
      .catch(() => setOpeningDrafts([]));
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

  const handleFinalizeDraft = (draftId: string) => {
    setFinalizingDraftId(draftId);
    void finalizeOpeningBalance(draftId)
      .then(() => {
        toast({ title: 'Opening balance draft finalised', type: 'success' });
        setOpeningDrafts((drafts) => drafts.filter((draft) => draft.id !== draftId));
        setSelectedDraft(null);
        onRefresh();
      })
      .catch((err) => toast({ title: 'Unable to finalise draft', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }))
      .finally(() => setFinalizingDraftId(null));
  };

  if (mode === 'OPENING_BALANCES') {
    const renderOpeningSection = (title: string, accounts: typeof openingAccounts, total: number, tone: 'debit' | 'credit') => (
      <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border bg-surface-secondary/60 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
              <p className="mt-0.5 text-xs text-text-secondary">{accounts.length} account{accounts.length === 1 ? '' : 's'}</p>
            </div>
            <span className={`font-mono text-sm font-semibold ${tone === 'debit' ? 'text-accent' : 'text-emerald-600'}`}>
              {formatINR(total)}
            </span>
          </div>
          <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex w-fit rounded-lg border border-border bg-surface p-1" role="tablist" aria-label="Opening balance side">
              <button type="button" role="tab" aria-selected={openingSide === 'DEBIT'} onClick={() => setOpeningSide('DEBIT')} className={`min-w-24 rounded-md px-4 py-2 text-sm font-medium transition-all ${openingSide === 'DEBIT' ? 'bg-accent text-white shadow-sm' : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary'}`}>Debit</button>
              <button type="button" role="tab" aria-selected={openingSide === 'CREDIT'} onClick={() => setOpeningSide('CREDIT')} className={`min-w-24 rounded-md px-4 py-2 text-sm font-medium transition-all ${openingSide === 'CREDIT' ? 'bg-accent text-white shadow-sm' : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary'}`}>Credit</button>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm font-medium text-text-secondary sm:justify-end">Group by
              <select value={openingTypeFilter} onChange={(event) => setOpeningTypeFilter(event.target.value as typeof openingTypeFilter)} className="accounting-native-select h-10 min-w-40 rounded-lg border border-border bg-surface px-3 text-sm text-text-primary shadow-sm"><option value="ALL">All Types</option><option value="ASSET">Assets</option><option value="LIABILITY">Liabilities</option><option value="EQUITY">Equity</option><option value="INCOME">Income</option><option value="EXPENSE">Expenses</option></select>
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-left text-sm">
            <colgroup><col className="w-[15%]" /><col className="w-[35%]" /><col className="w-[25%]" /><col className="w-[25%]" /></colgroup>
            <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
              <tr><th className="px-4 py-2.5 font-semibold">Code</th><th className="px-4 py-2.5 font-semibold">Account</th><th className="px-4 py-2.5 font-semibold">Group</th><th className="px-4 py-2.5 text-right font-semibold">{tone === 'debit' ? 'Debit' : 'Credit'} (₹)</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accounts.length === 0 ? <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-text-tertiary">No accounts in this section.</td></tr> : accounts.map((account) => (
                <tr key={account.id} className="hover:bg-surface-secondary/40">
                  <td className="px-4 py-2.5 font-mono text-xs text-text-tertiary">{account.code}</td>
                  <td className="truncate px-4 py-2.5 font-medium text-text-primary" title={account.name}>{account.name}</td>
                  <td className="truncate px-4 py-2.5 text-xs text-text-secondary" title={account.groupName}>{account.groupName}</td>
                  <td className="px-4 py-2.5 text-right"><Input type="number" min="0" step="0.01" disabled={!canManageOpening || state.settings.openingBalancesFinalised} value={openingEdits[account.id] ?? '0'} onChange={(event) => setOpeningEdits((previous) => ({ ...previous, [account.id]: event.target.value }))} className="ml-auto h-9 w-full max-w-32 text-right font-mono" /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-border bg-surface-secondary/70"><tr><td colSpan={3} className="px-4 py-2.5 text-right text-xs font-semibold uppercase text-text-secondary">Section total</td><td className="px-4 py-2.5 text-right font-mono font-semibold">{formatINR(total)}</td></tr></tfoot>
          </table>
        </div>
      </section>
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-4 border-b border-border pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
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
          </div>
          <div className="relative flex flex-wrap items-center gap-2 lg:justify-end">
            <div className="relative">
              <Button type="button" variant="secondary" size="sm" className="h-10 border-accent/40 px-3 text-accent shadow-sm hover:border-accent/60 hover:bg-accent/10" onClick={() => setDraftsOpen((open) => !open)} aria-expanded={draftsOpen} aria-controls="opening-balance-drafts">
                <ClipboardList className="h-4 w-4" />
                Drafts ({openingDrafts.length})
                {draftsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </Button>
              {draftsOpen && (
                <div id="opening-balance-drafts" className="absolute right-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface p-2 shadow-xl">
                  <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
                    {openingDrafts.length === 0 ? (
                      <div className="rounded-xl px-3 py-5 text-center text-sm text-text-secondary">No opening balance drafts found.</div>
                    ) : openingDrafts.map((draft) => (
                      <div key={draft.id} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-surface-secondary">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-text-primary">{draft.branch?.name || 'Branch'}</div>
                          <div className="mt-0.5 text-xs text-text-secondary">{new Date(draft.openingDate).toLocaleDateString('en-IN')} · {draft.lines?.length || 0} lines</div>
                        </div>
                        <Button type="button" variant="ghost" size="sm" className="shrink-0 text-accent hover:bg-accent/10 hover:text-accent" onClick={() => { setSelectedDraft(draft); setDraftsOpen(false); }}>View</Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {canManageOpening && !state.settings.openingBalancesFinalised && (
              <>
                <Button type="button" variant="secondary" size="sm" className="h-10 border-accent/40 px-3 text-accent shadow-sm hover:border-accent/60 hover:bg-accent/10" onClick={() => handleSaveOpening(false)}>
                  Save Draft
                </Button>
                <Button type="button" variant="primary" size="sm" className="h-10 px-3 shadow-md" onClick={() => handleSaveOpening(true)}>
                  Finalise Opening Balances
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-surface px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Total Debit</div>
            <div className="mt-1 font-mono text-base font-semibold text-accent">{formatINR(debitOpeningTotal)}</div>
          </div>
          <div className="rounded-lg border border-border bg-surface px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Total Credit</div>
            <div className="mt-1 font-mono text-base font-semibold text-emerald-600">{formatINR(creditOpeningTotal)}</div>
          </div>
          <div className={`rounded-lg border px-4 py-3 ${Math.abs(debitOpeningTotal - creditOpeningTotal) < 0.005 ? 'border-emerald-500/20 bg-emerald-500/5' : 'border-amber-500/20 bg-amber-500/5'}`}>
            <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Difference</div>
            <div className={`mt-1 font-mono text-base font-semibold ${Math.abs(debitOpeningTotal - creditOpeningTotal) < 0.005 ? 'text-emerald-600' : 'text-amber-600'}`}>{formatINR(Math.abs(debitOpeningTotal - creditOpeningTotal))}</div>
          </div>
        </div>

        <Modal isOpen={Boolean(selectedDraft)} onClose={() => setSelectedDraft(null)} title="Review opening balance draft" description={selectedDraft ? `${selectedDraft.branch?.name || 'Branch'} · ${new Date(selectedDraft.openingDate).toLocaleDateString('en-IN')}` : undefined} maxWidth="3xl">
          {selectedDraft && (() => {
            const draftDebitTotal = (selectedDraft.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
            const draftCreditTotal = (selectedDraft.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-border bg-surface-secondary/50 px-3 py-2.5"><div className="text-xs text-text-secondary">Total Debit</div><div className="mt-1 font-mono font-semibold text-accent">{formatINR(draftDebitTotal)}</div></div>
                  <div className="rounded-lg border border-border bg-surface-secondary/50 px-3 py-2.5"><div className="text-xs text-text-secondary">Total Credit</div><div className="mt-1 font-mono font-semibold text-emerald-600">{formatINR(draftCreditTotal)}</div></div>
                  <div className="rounded-lg border border-border bg-surface-secondary/50 px-3 py-2.5"><div className="text-xs text-text-secondary">Difference</div><div className="mt-1 font-mono font-semibold text-emerald-600">{formatINR(Math.abs(draftDebitTotal - draftCreditTotal))}</div></div>
                </div>
                <div className="overflow-hidden rounded-lg border border-border"><table className="w-full table-fixed text-left text-xs"><colgroup><col className="w-[55%]" /><col className="w-[22.5%]" /><col className="w-[22.5%]" /></colgroup><thead className="bg-surface-secondary text-text-secondary"><tr><th className="px-3 py-2.5 font-semibold">Account</th><th className="px-3 py-2.5 text-right font-semibold">Debit</th><th className="px-3 py-2.5 text-right font-semibold">Credit</th></tr></thead><tbody className="divide-y divide-border">{(selectedDraft.lines || []).map((line: any) => <tr key={line.id}><td className="break-words px-3 py-2.5 font-medium text-text-primary">{line.account?.code ? `${line.account.code} · ` : ''}{line.account?.name || 'Account'}</td><td className="px-3 py-2.5 text-right font-mono">{formatINR(Number(line.debit || 0))}</td><td className="px-3 py-2.5 text-right font-mono">{formatINR(Number(line.credit || 0))}</td></tr>)}</tbody></table></div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
                  <Button type="button" variant="secondary" size="sm" className="h-10 px-4" onClick={() => setSelectedDraft(null)}>Close</Button>
                  {canApproveOpening && <Button type="button" variant="primary" size="sm" className="h-10 px-4" loading={finalizingDraftId === selectedDraft.id} onClick={() => handleFinalizeDraft(selectedDraft.id)}>Finalise Draft</Button>}
                </div>
              </div>
            );
          })()}
        </Modal>

        {renderOpeningSection(openingSide === 'DEBIT' ? 'Debit balances' : 'Credit balances', openingAccounts, openingSide === 'DEBIT' ? debitOpeningTotal : creditOpeningTotal, openingSide === 'DEBIT' ? 'debit' : 'credit')}
      </div>
    );
  }

  if (mode === 'PERIOD_LOCK') {
    const selectedFinancialYear = state.financialYears.find((year) => year.id === selectedFinancialYearId) || state.financialYears[0];
    const selectedPeriods = selectedFinancialYear ? state.periods.filter((period) => period.financialYearId === selectedFinancialYear.id) : [];
    const createFinancialYear = () => {
      if (requestedPeriodOverlaps) {
        toast({ title: 'Period overlaps an existing financial year', message: 'Use the existing period or choose a non-overlapping date range.', type: 'error' });
        return;
      }
      void apiFetch('/accounting/fiscal-periods', { method: 'POST', body: JSON.stringify({ name: fyName, startDate: fyStart, endDate: fyEnd }) })
        .then(() => { setFinancialYearModalOpen(false); toast({ title: 'Financial year created', message: 'Monthly accounting periods were generated.', type: 'success' }); onRefresh(); })
        .catch((err) => toast({ title: 'Unable to create financial year', message: err instanceof Error ? err.message : 'Request failed', type: 'error' }));
    };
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

          <section className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div><h3 className="text-sm font-bold text-text-primary">Financial Years</h3><p className="mt-0.5 text-xs text-text-secondary">Select a year to manage its accounting periods.</p></div>
              <span className="text-xs text-text-tertiary">{state.financialYears.length} year{state.financialYears.length === 1 ? '' : 's'}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-surface-secondary text-xs uppercase tracking-wide text-text-secondary"><tr><th className="px-4 py-3 font-semibold">Financial Year</th><th className="px-4 py-3 font-semibold">Start Date</th><th className="px-4 py-3 font-semibold">End Date</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 text-right font-semibold">Actions</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {state.financialYears.map((fy) => {
                    const periods = state.periods.filter((period) => period.financialYearId === fy.id);
                    const closed = periods.length > 0 && periods.every((period) => period.isLocked);
                    const upcoming = new Date(fy.startDate).getTime() > Date.now() && !closed;
                    const status = closed ? 'Closed' : upcoming ? 'Upcoming' : 'Active';
                    return <tr key={fy.id} className={selectedFinancialYear?.id === fy.id ? 'bg-accent/5' : undefined}>
                      <td className="px-4 py-3 font-semibold text-text-primary"><button type="button" className="text-left hover:text-accent" onClick={() => setSelectedFinancialYearId(fy.id)}>{fy.name}</button></td>
                      <td className="whitespace-nowrap px-4 py-3 text-text-secondary">{formatPeriodDate(fy.startDate)}</td><td className="whitespace-nowrap px-4 py-3 text-text-secondary">{formatPeriodDate(fy.endDate)}</td>
                      <td className="px-4 py-3"><Badge variant={status === 'Closed' ? 'danger' : status === 'Active' ? 'success' : 'outline'}>{status}</Badge></td>
                      <td className="px-4 py-3 text-right">{canLockPeriod && !closed && <Button type="button" size="sm" variant="outline" className="h-9 whitespace-nowrap px-3" onClick={() => { const period = periods[0]; const reason = period && window.prompt(`Reason for closing ${fy.name}`)?.trim(); if (!period || !reason || !window.confirm(`Close ${fy.name}? All periods will be locked.`)) return; void apiFetch(`/accounting/fiscal-periods/${period.id}/close`, { method: 'POST', body: JSON.stringify({ reason }) }).then(() => { toast({ title: `${fy.name} closed`, type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Unable to close financial year', message: err instanceof Error ? err.message : 'Request failed', type: 'error' })); }}>Close FY</Button>}{canLockPeriod && closed && <Button type="button" size="sm" variant="outline" className="h-9 whitespace-nowrap px-3" onClick={() => { const reason = window.prompt(`Reason for reopening ${fy.name}`)?.trim(); if (!reason || !window.confirm(`Reopen ${fy.name}? All periods will be unlocked.`)) return; void apiFetch(`/accounting/financial-years/${fy.id}/reopen`, { method: 'POST', body: JSON.stringify({ reason }) }).then(() => { toast({ title: `${fy.name} reopened`, type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Unable to reopen financial year', message: err instanceof Error ? err.message : 'Request failed', type: 'error' })); }}>Reopen FY</Button>}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
              {state.financialYears.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">No financial years have been created yet.</p>}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex flex-col gap-2 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="text-sm font-bold text-text-primary">Accounting Periods</h3><p className="mt-0.5 text-xs text-text-secondary">{selectedFinancialYear ? `Periods for ${selectedFinancialYear.name}` : 'Select a financial year to view its periods.'}</p></div>{selectedFinancialYear && <Badge variant="outline">{selectedPeriods.length} periods</Badge>}</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-surface-secondary text-xs uppercase tracking-wide text-text-secondary"><tr><th className="px-4 py-3 font-semibold">Month / Period</th><th className="px-4 py-3 font-semibold">Date Range</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 text-right font-semibold">Action</th></tr></thead><tbody className="divide-y divide-border">
                {selectedPeriods.map((p) => <tr key={p.id}><td className="px-4 py-3 font-medium text-text-primary">{p.name.includes(' · ') ? p.name.split(' · ')[1] : p.name}</td><td className="whitespace-nowrap px-4 py-3 text-text-secondary">{formatPeriodDate(p.startDate)} – {formatPeriodDate(p.endDate)}</td><td className="px-4 py-3"><Badge variant={p.isLocked ? 'danger' : 'success'}>{p.isLocked ? 'Locked' : 'Open'}</Badge></td><td className="px-4 py-3 text-right">{canLockPeriod && <Button type="button" size="sm" variant="ghost" className="h-9 whitespace-nowrap px-3" onClick={() => { const reason = window.prompt(`${p.isLocked ? 'Reason for reopening' : 'Reason for locking'} ${p.name}`)?.trim(); if (!reason) return; void apiFetch(`/accounting/fiscal-periods/${p.id}/${p.isLocked ? 'reopen' : 'lock'}`, { method: 'POST', body: JSON.stringify({ reason }) }).then(() => { toast({ title: p.isLocked ? `${p.name} reopened` : `${p.name} locked`, type: 'info' }); onRefresh(); }).catch((err) => toast({ title: 'Unable to update period', message: err instanceof Error ? err.message : 'Request failed', type: 'error' })); }}>{p.isLocked ? <><Unlock className="mr-1.5 h-4 w-4" />Unlock</> : <><Lock className="mr-1.5 h-4 w-4" />Lock</>}</Button>}</td></tr>)}
              </tbody></table>
              {!selectedFinancialYear && <p className="p-6 text-center text-sm text-text-secondary">No accounting periods are available.</p>}
              {selectedFinancialYear && selectedPeriods.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">No periods have been generated for this financial year.</p>}
            </div>
          </section>
        </div>
        <Modal isOpen={financialYearModalOpen} onClose={() => setFinancialYearModalOpen(false)} title="Add Financial Year" description="Create a financial year and generate its monthly accounting periods." maxWidth="md">
          <div className="space-y-4">
            <div><label className="mb-1.5 block text-xs font-semibold text-text-secondary">Financial year name</label><Input value={fyName} onChange={(event) => setFyName(event.target.value)} placeholder="FY 2026-27" className="h-10 w-full" /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><CalendarPicker mode="date" label="Start date" value={fyStart} onChange={setFyStart} className="h-10 w-full" /><CalendarPicker mode="date" label="End date" value={fyEnd} onChange={setFyEnd} className="h-10 w-full" /></div>
            {requestedPeriodOverlaps && <p className="text-xs text-danger">These dates overlap an existing financial year.</p>}
            {fyStart >= fyEnd && <p className="text-xs text-danger">End date must be after the start date.</p>}
            <div className="flex justify-end gap-2 border-t border-border pt-4"><Button type="button" size="sm" variant="secondary" className="h-10 px-4" onClick={() => setFinancialYearModalOpen(false)}>Cancel</Button><Button type="button" size="sm" className="h-10 px-4" disabled={requestedPeriodOverlaps || !fyName.trim() || fyStart >= fyEnd} onClick={createFinancialYear}>Create Financial Year</Button></div>
          </div>
        </Modal>
      </div>
    );
  }

  if (mode === 'RECON_HEALTH') {
    return (
      <div className="min-w-0 space-y-5">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <h2 className="break-words text-lg font-bold leading-tight text-text-primary">Reconciliation Health</h2>
          <label className="flex shrink-0 items-center gap-2 text-sm font-medium text-text-secondary sm:justify-end">
            <span>Filter by</span>
            <select value={healthFilter} onChange={(event) => setHealthFilter(event.target.value as HealthFilter)} className="accounting-native-select h-9 min-w-40 rounded-lg border border-border bg-surface px-3 text-sm text-text-primary shadow-sm" aria-label="Filter reconciliation checks">
              <option value="ALL">All checks</option>
              <option value="MATCHED">Matched</option>
              <option value="UNMATCHED">Unmatched</option>
              <option value="UNAVAILABLE">Unavailable</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="min-w-0 rounded-xl border border-border bg-surface px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Total Checks</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">{healthSummary.total}</div>
          </div>
          <div className="min-w-0 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Matched</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{healthSummary.matched}</div>
          </div>
          <div className="min-w-0 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">Discrepancies</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">{healthSummary.discrepancies}</div>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-surface-secondary/50 px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Unavailable</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-text-secondary">{healthSummary.unavailable}</div>
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 md:grid-cols-2">
          {visibleHealthItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center text-sm text-text-secondary md:col-span-2">No reconciliation checks match this filter.</div>
          ) : visibleHealthItems.map((item) => (
            <div key={item.id} className="flex min-h-44 min-w-0 flex-col rounded-xl border border-border bg-surface p-4">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <span className="min-w-0 break-words pr-2 text-sm font-semibold leading-5 text-text-primary">{item.label}</span>
                {item.status === 'MATCHED' ? (
                  <Badge variant="success" className="shrink-0 whitespace-nowrap">
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />Matched
                  </Badge>
                ) : item.status === 'UNAVAILABLE' ? (
                  <Badge variant="outline" className="shrink-0 whitespace-nowrap">Unavailable</Badge>
                ) : (
                  <Badge variant="warning" className="shrink-0 whitespace-nowrap">
                    <AlertTriangle className="mr-1 h-3.5 w-3.5" />Discrepancy
                  </Badge>
                )}
              </div>
              <p className="mt-2 flex-1 text-sm leading-5 text-text-secondary">{item.detail}</p>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border/70 pt-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-text-tertiary">Expected</div>
                  <div className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-text-primary" title={formatHealthValue(item, item.expected)}>{formatHealthValue(item, item.expected)}</div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-text-tertiary">Actual</div>
                  <div className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-text-primary" title={formatHealthValue(item, item.actual)}>{formatHealthValue(item, item.actual)}</div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-text-tertiary">Difference</div>
                  <div className={`mt-1 truncate font-mono text-sm font-semibold tabular-nums ${item.status === 'MATCHED' ? 'text-emerald-600 dark:text-emerald-400' : item.status === 'UNAVAILABLE' ? 'text-text-secondary' : 'text-amber-600 dark:text-amber-400'}`} title={formatHealthValue(item, item.difference)}>{formatHealthValue(item, item.difference)}</div>
                </div>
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
