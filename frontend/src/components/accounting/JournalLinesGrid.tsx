'use client';

import React from 'react';
import { Account, Department, JournalLine, PartySummary, VoucherType } from '@/services/accounting/types';
import { AccountSelect } from './AccountSelect';
import { BalanceIndicator } from './BalanceIndicator';
import { Button } from '@/components/ui/button';
import { Plus, Trash2 } from 'lucide-react';

interface JournalLinesGridProps {
  lines: JournalLine[];
  accounts: Account[];
  customers: PartySummary[];
  suppliers: PartySummary[];
  departments: Department[];
  onChange: (lines: JournalLine[]) => void;
  readOnly?: boolean;
  voucherType?: VoucherType;
}

export function JournalLinesGrid({
  lines,
  accounts,
  customers,
  suppliers,
  departments,
  onChange,
  readOnly = false,
  voucherType,
}: JournalLinesGridProps) {
  const totalDebit = Math.round(lines.reduce((s, l) => s + Number(l.debit || 0), 0) * 100) / 100;
  const totalCredit = Math.round(lines.reduce((s, l) => s + Number(l.credit || 0), 0) * 100) / 100;

  const updateLine = (idx: number, patch: Partial<JournalLine>) => {
    const next = [...lines];
    next[idx] = { ...next[idx], ...patch };
    // Enforce single-sided Dr/Cr
    if (patch.debit !== undefined && Number(patch.debit) > 0) {
      next[idx].credit = 0;
    }
    if (patch.credit !== undefined && Number(patch.credit) > 0) {
      next[idx].debit = 0;
    }
    onChange(next);
  };

  const addLine = () => {
    onChange([
      ...lines,
      {
        id: `jl-${Date.now()}-${lines.length}`,
        accountId: '',
        debit: 0,
        credit: 0,
      },
    ]);
  };

  const removeLine = (idx: number) => {
    if (lines.length <= 2) return;
    onChange(lines.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
            <tr>
              <th className="px-3 py-2">Account</th>
              <th className="px-3 py-2 w-40">Party (Optional)</th>
              <th className="px-3 py-2 w-36">Department</th>
              <th className="px-3 py-2 w-32 text-right">Debit (₹)</th>
              <th className="px-3 py-2 w-32 text-right">Credit (₹)</th>
              <th className="px-3 py-2">Line Narration</th>
              {!readOnly && <th className="px-2 py-2 w-10" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {lines.map((line, idx) => {
              const lineSide = line.debit > 0 ? 'DEBIT' : line.credit > 0 ? 'CREDIT' : null;
              const accountPredicate = (account: Account) => {
                if (voucherType === 'CONTRA') return Boolean(account.isCash || account.isBank);
                if (voucherType === 'PAYMENT' && !lineSide) return true;
                if (voucherType === 'PAYMENT') return lineSide === 'CREDIT'
                  ? Boolean(account.isCash || account.isBank)
                  : !account.isCash && !account.isBank;
                if (voucherType === 'RECEIPT' && !lineSide) return true;
                if (voucherType === 'RECEIPT') return lineSide === 'DEBIT'
                  ? Boolean(account.isCash || account.isBank)
                  : !account.isCash && !account.isBank;
                return true;
              };
              const partyVal =
                line.partyType && line.partyId ? `${line.partyType}:${line.partyId}` : '';
              return (
                <tr key={line.id} className="align-top">
                  <td className="px-2 py-2 min-w-[210px]">
                    <AccountSelect
                      accounts={accounts}
                      value={line.accountId}
                      disabled={readOnly}
                      accountPredicate={accountPredicate}
                      onChange={(accountId) => updateLine(idx, { accountId })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      disabled={readOnly}
                      value={partyVal}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) {
                          updateLine(idx, {
                            partyType: undefined,
                            partyId: undefined,
                            partyName: undefined,
                          });
                        } else {
                          const [pt, pid] = val.split(':') as ['CUSTOMER' | 'SUPPLIER', string];
                          const list = pt === 'CUSTOMER' ? customers : suppliers;
                          const p = list.find((x) => x.id === pid);
                          updateLine(idx, {
                            partyType: pt,
                            partyId: pid,
                            partyName: p?.name,
                          });
                        }
                      }}
                      className="accounting-native-select w-full rounded-lg border border-border bg-surface px-2 py-2 text-xs text-text-primary focus:border-accent focus:outline-none disabled:opacity-50"
                    >
                      <option value="">None</option>
                      <optgroup label="Customers">
                        {customers.map((c) => (
                          <option key={c.id} value={`CUSTOMER:${c.id}`}>
                            {c.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Suppliers">
                        {suppliers.map((s) => (
                          <option key={s.id} value={`SUPPLIER:${s.id}`}>
                            {s.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <select
                      disabled={readOnly}
                      value={line.departmentId || ''}
                      onChange={(e) =>
                        updateLine(idx, { departmentId: e.target.value || undefined })
                      }
                      className="accounting-native-select w-full rounded-lg border border-border bg-surface px-2 py-2 text-xs text-text-primary focus:border-accent focus:outline-none disabled:opacity-50"
                    >
                      <option value="">—</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={readOnly}
                      value={line.debit || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        updateLine(idx, { debit: Math.max(0, Number(e.target.value || 0)) })
                      }
                      className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-right font-mono text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-50"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={readOnly}
                      value={line.credit || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        updateLine(idx, { credit: Math.max(0, Number(e.target.value || 0)) })
                      }
                      className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-right font-mono text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-50"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      disabled={readOnly}
                      value={line.narration || ''}
                      placeholder="Line memo..."
                      onChange={(e) => updateLine(idx, { narration: e.target.value })}
                      className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary focus:border-accent focus:outline-none disabled:opacity-50"
                    />
                  </td>
                  {!readOnly && (
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        disabled={lines.length <= 2}
                        onClick={() => removeLine(idx)}
                        className="rounded p-1.5 text-text-tertiary hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-30"
                        title="Remove line"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!readOnly && (
        <div className="flex justify-start">
          <Button type="button" variant="outline" size="sm" onClick={addLine}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Journal Line
          </Button>
        </div>
      )}

      <BalanceIndicator totalDebit={totalDebit} totalCredit={totalCredit} />
    </div>
  );
}
