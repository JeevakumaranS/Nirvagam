'use client';

import React, { useState } from 'react';
import { LedgerEntryRow } from '@/services/accounting/accounting.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Download, Search } from 'lucide-react';
import { exportToCsv, formatINR } from './format';

interface LedgerTableProps {
  title: string;
  openingBalance: number;
  closingBalance: number;
  entries: LedgerEntryRow[];
  onSelectVoucherId: (voucherId: string) => void;
}

export function LedgerTable({
  title,
  openingBalance,
  closingBalance,
  entries,
  onSelectVoucherId,
}: LedgerTableProps) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const q = search.trim().toLowerCase();
  const filtered = entries.filter(
    (e) =>
      !q ||
      e.voucherNumber.toLowerCase().includes(q) ||
      e.narration.toLowerCase().includes(q) ||
      (e.sourceDocNumber || '').toLowerCase().includes(q),
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const totalDr = entries.reduce((s, e) => s + e.debit, 0);
  const totalCr = entries.reduce((s, e) => s + e.credit, 0);

  const handleCsv = () => {
    exportToCsv(
      `${title.toLowerCase().replace(/\s+/g, '-')}.csv`,
      ['Date', 'Voucher', 'Type', 'Narration', 'Source Doc', 'Debit', 'Credit', 'Running Balance'],
      filtered.map((e) => [
        e.date,
        e.voucherNumber,
        e.voucherType,
        e.narration,
        e.sourceDocNumber || '',
        e.debit,
        e.credit,
        e.runningBalance,
      ]),
    );
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Opening Balance</div>
          <div className="mt-1 font-mono text-base font-bold text-text-primary">
            {formatINR(openingBalance)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Total Debit</div>
          <div className="mt-1 font-mono text-base font-bold text-text-primary">
            {formatINR(totalDr)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Total Credit</div>
          <div className="mt-1 font-mono text-base font-bold text-text-primary">
            {formatINR(totalCr)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Closing Balance</div>
          <div className="mt-1 font-mono text-base font-bold text-accent">
            {formatINR(closingBalance)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-tertiary" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search voucher, narration..."
            className="pl-9"
          />
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleCsv}>
          <Download className="mr-1.5 h-4 w-4" /> Export CSV
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
            <tr>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Voucher #</th>
              <th className="px-3 py-2.5">Type</th>
              <th className="px-3 py-2.5">Narration</th>
              <th className="px-3 py-2.5 text-right">Debit</th>
              <th className="px-3 py-2.5 text-right">Credit</th>
              <th className="px-3 py-2.5 text-right">Running Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-text-tertiary">
                  No ledger entries found for the selected filter.
                </td>
              </tr>
            ) : (
              paged.map((row) => (
                <tr key={row.id} className="hover:bg-surface-secondary/40">
                  <td className="px-3 py-2 text-xs text-text-secondary">{row.date}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onSelectVoucherId(row.voucherId)}
                      className="font-mono text-xs font-semibold text-accent hover:underline"
                    >
                      {row.voucherNumber}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="outline">{row.voucherType}</Badge>
                  </td>
                  <td className="px-3 py-2 text-text-primary">
                    <div>{row.narration}</div>
                    {row.sourceDocNumber && (
                      <div className="text-xs text-text-tertiary">Ref: {row.sourceDocNumber}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {row.debit > 0 ? formatINR(row.debit) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {row.credit > 0 ? formatINR(row.credit) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-text-primary">
                    {formatINR(row.runningBalance)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-text-secondary">
          <span>
            Page {page} of {totalPages} ({filtered.length} entries)
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
