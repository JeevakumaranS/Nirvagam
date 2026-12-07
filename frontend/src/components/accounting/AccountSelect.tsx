'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Account, AccountType } from '@/services/accounting/types';

interface AccountSelectProps {
  accounts: Account[];
  value: string;
  onChange: (accountId: string) => void;
  filterTypes?: AccountType[];
  onlyCashOrBank?: boolean;
  includeInactive?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  accountPredicate?: (account: Account) => boolean;
  allowClear?: boolean;
}

export function AccountSelect({
  accounts,
  value,
  onChange,
  filterTypes,
  onlyCashOrBank,
  includeInactive = false,
  placeholder = 'Select account...',
  className = '',
  disabled = false,
  accountPredicate,
  allowClear = false,
}: AccountSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const eligible = useMemo(() => accounts.filter((a) => {
    if (!includeInactive && !a.isActive) return false;
    if (filterTypes && !filterTypes.includes(a.type)) return false;
    if (onlyCashOrBank && !a.isCash && !a.isBank) return false;
    if (accountPredicate && !accountPredicate(a)) return false;
    return true;
  }), [accounts, includeInactive, filterTypes, onlyCashOrBank, accountPredicate]);

  const selected = accounts.find((account) => account.id === value);
  const normalizedSearch = search.trim().toLowerCase();
  const filtered = eligible.filter((account) => {
    if (!normalizedSearch) return true;
    const code = String(account.code || '').toLowerCase();
    const name = String(account.name || '').toLowerCase();
    const group = String(account.groupName || account.type || '').toLowerCase();
    return code.includes(normalizedSearch) || name.includes(normalizedSearch) || group.includes(normalizedSearch);
  });
  const groups = Array.from(new Set(filtered.map((a) => a.groupName || a.type || 'Other')));

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const choose = (accountId: string) => {
    onChange(accountId);
    setOpen(false);
    setSearch('');
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-9 w-full items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-left text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-50"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`truncate ${selected ? '' : 'text-text-tertiary'}`}>
          {selected ? `${selected.code} — ${selected.name}${selected.isActive ? '' : ' (Inactive)'}` : placeholder}
        </span>
        <span className="ml-2 text-xs text-text-tertiary">⌄</span>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[260px] rounded-lg border border-border bg-surface p-2 shadow-lg">
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search code or account name..."
            className="mb-2 w-full rounded border border-border bg-surface-secondary px-2.5 py-2 text-xs text-text-primary outline-none focus:border-accent"
          />
          <div className="max-h-64 overflow-y-auto" role="listbox">
            {allowClear && (
              <button type="button" role="option" onClick={() => choose('')} className="mb-1 block w-full rounded px-2 py-2 text-left text-xs text-text-secondary hover:bg-surface-secondary">
                Use system default
              </button>
            )}
            {!filtered.length && <div className="px-2 py-3 text-xs text-text-tertiary">No eligible accounts found.</div>}
            {groups.map((group) => (
              <div key={String(group)}>
                <div className="sticky top-0 bg-surface px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{group}</div>
                {filtered.filter((account) => (account.groupName || account.type || 'Other') === group).map((account) => (
                  <button
                    key={account.id}
                    type="button"
                    role="option"
                    aria-selected={account.id === value}
                    onClick={() => choose(account.id)}
                    className={`block w-full rounded px-2 py-2 text-left text-xs hover:bg-surface-secondary ${account.id === value ? 'bg-accent/10 text-accent' : 'text-text-primary'}`}
                  >
                    <span className="font-mono text-[11px] text-text-secondary">{account.code}</span> — {account.name}
                    {!account.isActive && <span className="ml-1 text-rose-500">(Inactive)</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
