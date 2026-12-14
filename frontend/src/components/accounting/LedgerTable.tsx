'use client';

import React, { useState } from 'react';
import { LedgerEntryRow } from '@/services/accounting/accounting.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Download, Printer, Search } from 'lucide-react';
import { exportToExcel, formatINR } from './format';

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
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const q = search.trim().toLowerCase();
  const orderedEntries = sortOrder === 'oldest' ? [...entries].reverse() : entries;
  const filtered = orderedEntries.filter(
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
  const isCashBankBook = /cash book|bank book/i.test(title);

  const handleExcel = () => {
    exportToExcel(
      `${title.toLowerCase().replace(/\s+/g, '-')}.xlsx`,
      ['Date', 'Voucher', 'Type', 'Narration', 'Source Doc', isCashBankBook ? 'Money In' : 'Debit', isCashBankBook ? 'Money Out' : 'Credit', 'Running Balance'],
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
    <div className="accounting-print-root space-y-4">
      <h2 className="hidden text-base font-semibold text-black print:block">{title}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface-secondary/50 p-3.5">
          <div className="text-xs text-text-secondary">Opening Balance</div>
          <div className="mt-1 font-mono text-base font-bold text-text-primary">
            {formatINR(openingBalance)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface-secondary/50 p-3.5">
          <div className="text-xs text-text-secondary">{isCashBankBook ? 'Money In' : 'Total Debit'}</div>
          <div className="mt-1 font-mono text-base font-bold text-text-primary">
            {formatINR(totalDr)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface-secondary/50 p-3.5">
          <div className="text-xs text-text-secondary">{isCashBankBook ? 'Money Out' : 'Total Credit'}</div>
          <div className="mt-1 font-mono text-base font-bold text-text-primary">
            {formatINR(totalCr)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface-secondary/50 p-3.5">
          <div className="text-xs text-text-secondary">Closing Balance</div>
          <div className="mt-1 font-mono text-base font-bold text-accent">
            {formatINR(closingBalance)}
          </div>
        </div>
      </div>

      <div className="accounting-print-controls flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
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
        <div className="flex items-center gap-2">
          <select
            aria-label="Sort entries"
            value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value as 'newest' | 'oldest');
              setPage(1);
            }}
            className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <option value="newest">Newest to Oldest</option>
            <option value="oldest">Oldest to Newest</option>
          </select>
          <Button type="button" variant="outline" size="sm" onClick={handleExcel}>
            <Download className="mr-1.5 h-4 w-4" /> Export Excel
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[1040px] table-fixed text-left text-sm">
          <colgroup>
            <col className="w-32" />
            <col className="w-48" />
            <col className="w-28" />
            <col />
            <col className="w-36" />
            <col className="w-36" />
            <col className="w-40" />
          </colgroup>
          <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Voucher #</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Narration</th>
              <th className="px-4 py-3 text-right">{isCashBankBook ? 'Money In' : 'Debit'}</th>
              <th className="px-4 py-3 text-right">{isCashBankBook ? 'Money Out' : 'Credit'}</th>
              <th className="px-4 py-3 text-right">Running Balance</th>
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
                  <td className="overflow-hidden px-4 py-3 text-xs text-text-secondary">
                    <span className="block truncate" title={row.date}>{String(row.date).slice(0, 10)}</span>
                  </td>
                  <td className="overflow-hidden px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onSelectVoucherId(row.voucherId)}
                      className="block max-w-full truncate font-mono text-xs font-semibold text-accent hover:underline"
                      title={row.voucherNumber}
                    >
                      {row.voucherNumber}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{row.voucherType}</Badge>
                  </td>
                  <td className="px-4 py-3 text-text-primary">
                    <div className="truncate" title={row.narration}>{row.narration}</div>
                    {row.sourceDocNumber && (
                      <div className="truncate text-xs text-text-tertiary">Ref: {row.sourceDocNumber}</div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums">
                    {row.debit > 0 ? formatINR(row.debit) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums">
                    {row.credit > 0 ? formatINR(row.credit) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold tabular-nums text-text-primary">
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
