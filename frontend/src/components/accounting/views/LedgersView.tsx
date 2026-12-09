'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { loadLedger } from '@/services/accounting/accounting-api';
import { AccountSelect } from '../AccountSelect';
import { LedgerTable } from '../LedgerTable';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';

export type LedgerMode = 'GENERAL' | 'CASH_BOOK' | 'BANK_BOOK' | 'CUSTOMER' | 'SUPPLIER';

interface LedgersViewProps {
  mode: LedgerMode;
  state: AccountingState;
  branchId: string;
  initialAccountId?: string;
  initialPartyId?: string;
  onSelectVoucherId: (voucherId: string) => void;
}

export function LedgersView({
  mode,
  state,
  branchId,
  initialAccountId,
  initialPartyId,
  onSelectVoucherId,
}: LedgersViewProps) {
  const bankAccounts = useMemo(() => state.accounts.filter((a) => a.isBank), [state.accounts]);
  const cashAccounts = useMemo(() => state.accounts.filter((a) => a.isCash), [state.accounts]);
  const [accountId, setAccountId] = useState(
    initialAccountId || (mode === 'BANK_BOOK' ? bankAccounts[0]?.id || '' : ''),
  );
  const [partyId, setPartyId] = useState(
    initialPartyId || (mode === 'CUSTOMER' ? state.customers[0]?.id || '' : state.suppliers[0]?.id || ''),
  );
  const [fromDate, setFromDate] = useState(state.financialYears.find((year) => year.isActive)?.startDate?.slice(0, 10) || new Date(new Date().getFullYear(), 3, 1).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [financialYearId, setFinancialYearId] = useState(state.financialYears.find((year) => year.isActive)?.id || '');
  const [result, setResult] = useState<{ openingBalance: number; closingBalance: number; entries: any[] }>({ openingBalance: 0, closingBalance: 0, entries: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleMap: Record<LedgerMode, string> = {
    GENERAL: 'General Ledger',
    CASH_BOOK: 'Cash Book',
    BANK_BOOK: 'Bank Book (incl. UPI & Card)',
    CUSTOMER: 'Customer Ledger',
    SUPPLIER: 'Supplier Ledger',
  };

  useEffect(() => {
    let cancelled = false;
    const selectedAccount = mode === 'BANK_BOOK' ? accountId || bankAccounts[0]?.id : accountId;
    if ((mode === 'GENERAL' || mode === 'BANK_BOOK') && !selectedAccount && mode === 'GENERAL') return;
    if ((mode === 'CUSTOMER' || mode === 'SUPPLIER') && !partyId) return;
    setLoading(true);
    setError(null);
    void loadLedger(mode, { accountId: selectedAccount, partyId, from: fromDate, to: toDate, branchId, financialYearId: financialYearId || undefined })
      .then((next) => { if (!cancelled) setResult(next); })
      .catch((err) => {
        if (!cancelled) {
          setResult({ openingBalance: 0, closingBalance: 0, entries: [] });
          setError(err instanceof Error ? err.message : 'Unable to load ledger transactions');
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [mode, accountId, partyId, fromDate, toDate, branchId, bankAccounts, financialYearId]);

  return (
    <div className="space-y-5">
      <div className="accounting-action-bar border-b border-border pb-4">
        <h2 className="text-lg font-bold leading-tight text-text-primary">{titleMap[mode]}</h2>
        <p className="text-xs text-text-secondary">
        </p>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border bg-surface-secondary/50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">Financial Year</label>
          <select value={financialYearId} onChange={(event) => setFinancialYearId(event.target.value)} className="accounting-native-select h-8 w-full rounded-lg border border-border bg-surface px-3 text-xs text-text-primary" aria-label="Ledger financial year">
            <option value="">Custom date range</option>
            {state.financialYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.isClosed ? ' · Closed' : ''}</option>)}
          </select>
        </div>
        {mode === 'GENERAL' && (
          <div className="min-w-0 sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">Account</label>
            <AccountSelect
              accounts={state.accounts}
              includeInactive
              value={accountId}
              onChange={setAccountId}
            />
          </div>
        )}
        {mode === 'BANK_BOOK' && (
          <div className="min-w-0 sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Bank Account
            </label>
            <AccountSelect
              accounts={state.accounts}
              value={accountId}
              includeInactive
              accountPredicate={(account) => Boolean(account.isBank)}
              onChange={setAccountId}
              placeholder="Select bank account..."
            />
          </div>
        )}
        {mode === 'CASH_BOOK' && (
          <div className="min-w-0 sm:col-span-2">
            <div className="mb-1 text-xs font-medium text-text-secondary">Cash accounts</div>
            <div className="flex min-h-8 items-center rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary">
              <span className="truncate">{cashAccounts.map((account) => `${account.code} — ${account.name}`).join(', ') || 'Configured cash accounts'}</span>
            </div>
          </div>
        )}
        {(mode === 'CUSTOMER' || mode === 'SUPPLIER') && (
          <div className="min-w-0 sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              {mode === 'CUSTOMER' ? 'Customer' : 'Supplier'}
            </label>
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              className="accounting-native-select h-8 w-full rounded-lg border border-border bg-surface px-3 text-xs text-text-primary"
            >
              {(mode === 'CUSTOMER' ? state.customers : state.suppliers).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.phone})
                </option>
              ))}
            </select>
          </div>
        )}
        <CalendarPicker
          mode="range"
          from={fromDate}
          to={toDate}
          onChange={({ from, to }) => {
            setFromDate(from);
            setToDate(to);
          }}
          label="Ledger date range"
        />
      </div>

      {loading ? <div className="rounded-xl border border-border bg-surface p-6 text-sm text-text-secondary">Loading ledger transactions…</div> : error ? <div className="rounded-xl border border-danger/30 bg-danger/5 p-6 text-sm text-danger">{error}</div> : <LedgerTable
          title={titleMap[mode]}
          openingBalance={result.openingBalance}
          closingBalance={result.closingBalance}
          entries={result.entries}
          onSelectVoucherId={onSelectVoucherId}
        />}
    </div>
  );
}
