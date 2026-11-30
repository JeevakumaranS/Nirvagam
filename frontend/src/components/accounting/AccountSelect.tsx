'use client';

import React from 'react';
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
}: AccountSelectProps) {
  const filtered = accounts.filter((a) => {
    if (!includeInactive && !a.isActive) return false;
    if (filterTypes && !filterTypes.includes(a.type)) return false;
    if (onlyCashOrBank && !a.isCash && !a.isBank) return false;
    return true;
  });

  const groups = Array.from(new Set(filtered.map((a) => a.groupName)));

  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-50 ${className}`}
    >
      <option value="">{placeholder}</option>
      {groups.map((grp) => (
        <optgroup key={grp} label={grp}>
          {filtered
            .filter((a) => a.groupName === grp)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name} {!a.isActive ? '(Inactive)' : ''}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
