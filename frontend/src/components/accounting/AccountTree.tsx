'use client';

import React, { useState } from 'react';
import { Account, AccountGroup, AccountType } from '@/services/accounting/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, Lock, Power, Trash2, BookOpen } from 'lucide-react';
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
}

const TYPE_ORDER: AccountType[] = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];

export function AccountTree({
  groups,
  accounts,
  balances,
  search,
  typeFilter,
  canManage,
  onToggleActive,
  onDelete,
  onViewLedger,
}: AccountTreeProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleGroup = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const q = search.trim().toLowerCase();

  return (
    <div className="space-y-4">
      {TYPE_ORDER.filter((t) => typeFilter === 'ALL' || typeFilter === t).map((type) => {
        const typeGroups = groups.filter((g) => g.type === type);
        const typeTotal = accounts
          .filter((a) => a.type === type)
          .reduce((s, a) => s + (balances.get(a.id) ?? a.openingBalance), 0);

        return (
          <div key={type} className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border bg-surface-secondary/70 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-text-primary">
                  {type}
                </span>
                <Badge variant="outline">{typeGroups.length} groups</Badge>
              </div>
              <span className="font-mono text-sm font-semibold text-text-primary">
                {formatINR(typeTotal)}
              </span>
            </div>

            <div className="divide-y divide-border">
              {typeGroups.map((grp) => {
                const grpAccounts = accounts.filter(
                  (a) =>
                    a.groupId === grp.id &&
                    (!q ||
                      a.name.toLowerCase().includes(q) ||
                      a.code.toLowerCase().includes(q) ||
                      grp.name.toLowerCase().includes(q)),
                );
                if (q && grpAccounts.length === 0) return null;
                const isClosed = !!collapsed[grp.id];
                const grpSum = grpAccounts.reduce(
                  (s, a) => s + (balances.get(a.id) ?? a.openingBalance),
                  0,
                );

                return (
                  <div key={grp.id}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(grp.id)}
                      className="flex w-full items-center justify-between px-4 py-2 text-left hover:bg-surface-secondary/40"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                        {isClosed ? (
                          <ChevronRight className="h-4 w-4 text-text-tertiary" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-text-tertiary" />
                        )}
                        <span>{grp.name}</span>
                        <span className="text-xs font-normal text-text-tertiary">
                          ({grpAccounts.length})
                        </span>
                      </div>
                      <span className="font-mono text-xs font-medium text-text-secondary">
                        {formatINR(grpSum)}
                      </span>
                    </button>

                    {!isClosed && (
                      <div className="divide-y divide-border/60 bg-surface-secondary/20">
                        {grpAccounts.length === 0 ? (
                          <div className="px-10 py-2 text-xs text-text-tertiary">
                            No accounts in this group yet.
                          </div>
                        ) : (
                          grpAccounts.map((acc) => {
                            const bal = balances.get(acc.id) ?? acc.openingBalance;
                            return (
                              <div
                                key={acc.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 pl-10 text-sm hover:bg-surface-secondary/40"
                              >
                                <div className="flex items-center gap-2.5">
                                  <span className="rounded bg-surface-secondary px-1.5 py-0.5 font-mono text-xs text-text-secondary">
                                    {acc.code}
                                  </span>
                                  <span
                                    className={`font-medium ${
                                      acc.isActive
                                        ? 'text-text-primary'
                                        : 'text-text-tertiary line-through'
                                    }`}
                                  >
                                    {acc.name}
                                  </span>
                                  {acc.isSystem && (
                                    <span title="System account (protected)">
                                      <Lock className="h-3.5 w-3.5 text-text-tertiary" />
                                    </span>
                                  )}
                                  {!acc.isActive && <Badge variant="warning">Inactive</Badge>}
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="font-mono text-xs font-semibold text-text-primary">
                                    {formatINR(bal)} {acc.normalBalance === 'DEBIT' ? 'Dr' : 'Cr'}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onViewLedger(acc.id)}
                                    title="Open General Ledger"
                                  >
                                    <BookOpen className="h-3.5 w-3.5" />
                                  </Button>
                                  {canManage && !acc.isSystem && (
                                    <>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onToggleActive(acc.id)}
                                        title={acc.isActive ? 'Deactivate' : 'Activate'}
                                      >
                                        <Power className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onDelete(acc.id)}
                                        title="Delete account"
                                      >
                                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
