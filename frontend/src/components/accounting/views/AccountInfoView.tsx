'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Info, ExternalLink } from 'lucide-react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { AccountSelect } from '../AccountSelect';
import { formatINR } from '../format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface AccountInfoViewProps {
  state: AccountingState;
  initialAccountId?: string;
  onOpenLedger: (accountId: string) => void;
}

export function AccountInfoView({ state, initialAccountId, onOpenLedger }: AccountInfoViewProps) {
  const [accountId, setAccountId] = useState(initialAccountId || state.accounts[0]?.id || '');
  const account = useMemo(() => state.accounts.find((item) => item.id === accountId), [state.accounts, accountId]);

  useEffect(() => {
    if (initialAccountId && state.accounts.some((item) => item.id === initialAccountId)) {
      setAccountId(initialAccountId);
    }
  }, [initialAccountId, state.accounts]);

  return (
    <div className="space-y-5">
      <div className="accounting-action-bar border-b border-border pb-4">
        <h2 className="text-lg font-bold text-text-primary">Account Information</h2>
        <p className="text-xs text-text-secondary">Review the selected ledger account and its posted balance direction.</p>
      </div>

      <div className="max-w-xl">
        <label className="mb-1 block text-xs font-medium text-text-secondary">Account</label>
        <AccountSelect accounts={state.accounts} includeInactive value={accountId} onChange={setAccountId} />
      </div>

      {!account ? (
        <div className="rounded-xl border border-border bg-surface-secondary/40 p-6 text-sm text-text-secondary">
          Select an account to view its information.
        </div>
      ) : (
        <div className="max-w-3xl rounded-xl border border-border bg-surface">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-5">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-accent/10 p-2 text-accent"><Info className="h-5 w-5" /></div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-text-primary">{account.name}</h3>
                  <Badge variant={account.isActive ? 'success' : 'warning'}>{account.isActive ? 'Active' : 'Inactive'}</Badge>
                </div>
                <p className="mt-1 font-mono text-xs text-text-secondary">{account.code} · {account.groupName}</p>
              </div>
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={() => onOpenLedger(account.id)}>
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Open General Ledger
            </Button>
          </div>

          <dl className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
            {[
              ['Account type', account.type],
              ['Normal balance', account.normalBalance === 'DEBIT' ? 'Debit' : 'Credit'],
              ['Current balance', `${formatINR(account.balance ?? account.openingBalance)} ${account.normalBalance === 'DEBIT' ? 'Dr' : 'Cr'}`],
              ['Account status', account.isActive ? 'Available for posting' : 'Inactive — posting blocked'],
              ['Cash account', account.isCash ? 'Yes' : 'No'],
              ['Bank account', account.isBank ? 'Yes' : 'No'],
              ['System account', account.isSystem ? 'Yes' : 'No'],
              ['Account ID', account.id],
            ].map(([label, value]) => (
              <div key={label} className="bg-surface px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-text-tertiary">{label}</dt>
                <dd className="mt-1 break-words text-sm font-medium text-text-primary">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="border-t border-border bg-surface-secondary/40 px-5 py-4 text-xs text-text-secondary">
            {account.normalBalance === 'DEBIT'
              ? 'Debits increase this account and credits decrease it.'
              : 'Credits increase this account and debits decrease it.'}
          </div>
        </div>
      )}
    </div>
  );
}
