'use client';

import React, { useMemo, useState } from 'react';
import { AccountingState, accountingService } from '@/services/accounting/accounting.service';
import { AccountSelect } from '../AccountSelect';
import { LedgerTable } from '../LedgerTable';
import { Input } from '@/components/ui/input';

export type LedgerMode = 'GENERAL' | 'CASH_BOOK' | 'BANK_BOOK' | 'CUSTOMER' | 'SUPPLIER';

interface LedgersViewProps {
  mode: LedgerMode;
  state: AccountingState;
  branchId: string;
  initialAccountId?: string;
  onSelectVoucherId: (voucherId: string) => void;
}

export function LedgersView({
  mode,
  state,
  branchId,
  initialAccountId,
  onSelectVoucherId,
}: LedgersViewProps) {
  const bankAccounts = state.accounts.filter((a) => a.isBank);
  const [accountId, setAccountId] = useState(
    initialAccountId || (mode === 'BANK_BOOK' ? bankAccounts[0]?.id || 'acc-1010' : 'acc-1000'),
  );
  const [partyId, setPartyId] = useState(
    mode === 'CUSTOMER' ? state.customers[0]?.id || '' : state.suppliers[0]?.id || '',
  );
  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));

  const titleMap: Record<LedgerMode, string> = {
    GENERAL: 'General Ledger',
    CASH_BOOK: 'Cash Book',
    BANK_BOOK: 'Bank Book (incl. UPI & Card)',
    CUSTOMER: 'Customer Ledger',
    SUPPLIER: 'Supplier Ledger',
  };

  const result = useMemo(() => {
    if (mode === 'CASH_BOOK') {
      return accountingService.getGeneralLedger('acc-1000', fromDate, toDate, branchId);
    }
    if (mode === 'BANK_BOOK') {
      return accountingService.getGeneralLedger(
        accountId || bankAccounts[0]?.id || 'acc-1010',
        fromDate,
        toDate,
        branchId,
      );
    }
    if (mode === 'GENERAL') {
      return accountingService.getGeneralLedger(accountId, fromDate, toDate, branchId);
    }
    const partyRes = accountingService.getPartyLedger(
      mode === 'CUSTOMER' ? 'CUSTOMER' : 'SUPPLIER',
      partyId,
      fromDate,
      toDate,
      branchId,
    );
    return {
      openingBalance: 0,
      entries: partyRes.entries,
      closingBalance: partyRes.closingBalance,
    };
  }, [mode, accountId, partyId, fromDate, toDate, branchId, bankAccounts]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-text-primary">{titleMap[mode]}</h2>
        <p className="text-xs text-text-secondary">
          Running balance ledger with drill-down to source vouchers and CSV export.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-3 sm:grid-cols-4">
        {mode === 'GENERAL' && (
          <div className="sm:col-span-2">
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
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Bank Account
            </label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode === 'CASH_BOOK' && (
          <div className="sm:col-span-2 flex items-end pb-1 text-sm font-medium text-text-primary">
            Account: 1000 — Cash-in-Hand
          </div>
        )}
        {(mode === 'CUSTOMER' || mode === 'SUPPLIER') && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              {mode === 'CUSTOMER' ? 'Customer' : 'Supplier'}
            </label>
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              {(mode === 'CUSTOMER' ? state.customers : state.suppliers).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.phone})
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">From Date</label>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">To Date</label>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </div>

      <LedgerTable
        title={titleMap[mode]}
        openingBalance={result.openingBalance}
        closingBalance={result.closingBalance}
        entries={result.entries}
        onSelectVoucherId={onSelectVoucherId}
      />
    </div>
  );
}
