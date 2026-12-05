'use client';

import React, { useState } from 'react';
import { Account, AccountGroup, AccountType } from '@/services/accounting/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, Pencil, Power, Trash2 } from 'lucide-react';
import { formatINR } from './format';

interface AccountTreeProps {
  groups: AccountGroup[];
  accounts: Account[];
  balances: Map<string, number>;
  search: string;
  typeFilter: AccountType | 'ALL';
  canManage: boolean;
  onToggleActive: (id: string) => void;
  onDelete: (id: string) => void;
  onViewLedger: (accountId: string) => void;
  onEditAccount: (account: Account) => void;
}

const TYPE_ORDER: AccountType[] = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];
const TYPE_LABELS: Record<AccountType, string> = { ASSET: 'Assets', LIABILITY: 'Liabilities', EQUITY: 'Equity', INCOME: 'Income', EXPENSE: 'Expenses' };

function AccountRow({ account, balance, canManage, onToggleActive, onDelete, onViewLedger, onEditAccount }: { account: Account; balance: number; canManage: boolean; onToggleActive: (id: string) => void; onDelete: (id: string) => void; onViewLedger: (id: string) => void; onEditAccount: (account: Account) => void }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 pl-10 text-sm hover:bg-surface-secondary/40">
    <div className="flex min-w-0 items-center gap-2.5"><span className="rounded bg-surface-secondary px-1.5 py-0.5 font-mono text-xs text-text-secondary">{account.code}</span><button type="button" onClick={() => onViewLedger(account.id)} title={account.name} className={`min-w-0 truncate text-left font-medium transition-transform duration-150 hover:-translate-y-0.5 ${account.isActive ? 'text-accent' : 'text-text-tertiary line-through'}`}>{account.name}{account.isBank && <span className="ml-1 inline-flex items-center rounded-full border border-accent/20 bg-accent/5 px-2 py-0.5 text-[11px] font-medium text-accent">Bank</span>}{!account.isBank && account.isCash && <span className="ml-1 inline-flex items-center rounded-full border border-accent/20 bg-accent/5 px-2 py-0.5 text-[11px] font-medium text-accent">Cash</span>}</button>{!account.isActive && <Badge variant="warning">Inactive</Badge>}</div>
    <div className="flex items-center gap-2"><span className="whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-text-primary">{formatINR(balance)} {account.normalBalance === 'DEBIT' ? 'Dr' : 'Cr'}</span>{canManage && !account.isSystem && <><Button type="button" variant="ghost" size="sm" onClick={() => onEditAccount(account)} title="Edit account" aria-label="Edit account" className="text-accent hover:text-accent/80"><Pencil className="h-3.5 w-3.5 text-accent" /></Button><Button type="button" variant="ghost" size="sm" onClick={() => onToggleActive(account.id)} title={account.isActive ? 'Deactivate account' : 'Activate account'} aria-label={account.isActive ? 'Deactivate account' : 'Activate account'} className={account.isActive ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}><Power className={account.isActive ? 'h-3.5 w-3.5 text-amber-600' : 'h-3.5 w-3.5 text-emerald-600'} /></Button><Button type="button" variant="ghost" size="sm" onClick={() => onDelete(account.id)} title="Delete account" aria-label="Delete account" className="text-rose-600 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5 text-rose-600" /></Button></>}</div>
  </div>;
}

export function AccountTree({ groups: _groups, accounts, balances, search, typeFilter, canManage, onToggleActive, onDelete, onViewLedger, onEditAccount }: AccountTreeProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => Object.fromEntries(TYPE_ORDER.map((type) => [type, true])));
  const query = search.trim().toLowerCase();
  const toggle = (type: AccountType) => setCollapsed((previous) => ({ ...previous, [type]: !previous[type] }));

  return <div className="space-y-2">{TYPE_ORDER.filter((type) => typeFilter === 'ALL' || typeFilter === type).map((type) => {
    const typeAccounts = accounts.filter((account) => account.type === type && (!query || account.name.toLowerCase().includes(query) || account.code.toLowerCase().includes(query) || account.groupName.toLowerCase().includes(query)));
    const total = accounts.filter((account) => account.type === type).reduce((sum, account) => sum + (balances.get(account.id) ?? account.openingBalance), 0);
    const closed = collapsed[type] && !query;
    return <div key={type} className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border bg-surface-secondary/70 px-4 py-2.5"><button type="button" onClick={() => toggle(type)} aria-expanded={!closed} className="flex min-w-0 flex-1 items-center gap-2 text-left">{closed ? <ChevronRight className="h-4 w-4 text-text-tertiary" /> : <ChevronDown className="h-4 w-4 text-text-tertiary" />}<span className="text-xs font-bold uppercase tracking-wider text-text-primary">{TYPE_LABELS[type]}</span><span className="text-xs text-text-tertiary">{typeAccounts.length} accounts</span></button><span className="font-mono text-sm font-semibold text-text-primary">{formatINR(total)}</span></div>
      {!closed && <div className="divide-y divide-border">{!typeAccounts.length && <div className="px-4 py-3 text-xs text-text-tertiary">No accounts in this type yet.</div>}{typeAccounts.map((account) => <AccountRow key={account.id} account={account} balance={balances.get(account.id) ?? account.openingBalance} canManage={canManage} onToggleActive={onToggleActive} onDelete={onDelete} onViewLedger={onViewLedger} onEditAccount={onEditAccount} />)}</div>}
    </div>;
  })}</div>;
}
