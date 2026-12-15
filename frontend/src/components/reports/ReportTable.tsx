'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDownUp, ExternalLink, Search } from 'lucide-react';
import { ReportColumn } from '@/services/reports/types';
import { DataTablePagination } from '@/components/ui/DataTablePagination';

interface ReportTableProps {
  columns: ReportColumn[];
  rows: any[];
  totalsRow?: Record<string, any>;
  onClickSourceDoc?: (docNumber: string) => void;
  emptyMessage?: string;
  emptyHint?: string;
}

export function ReportTable({
  columns,
  rows,
  totalsRow,
  onClickSourceDoc,
  emptyMessage = 'No records found for the selected filters',
  emptyHint,
}: ReportTableProps) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        const raw = row[col.key];
        return raw !== undefined && raw !== null && String(raw).toLowerCase().includes(q);
      }),
    );
  }, [rows, columns, search]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = sortDir === 'asc' ? av - bv : bv - av;
      } else {
        cmp =
          sortDir === 'asc'
            ? String(av ?? '').localeCompare(String(bv ?? ''))
            : String(bv ?? '').localeCompare(String(av ?? ''));
      }
      if (cmp !== 0) return cmp;
      return String(a.id ?? '').localeCompare(String(b.id ?? ''));
    });
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  if (rows.length === 0) {
    return (
      <div className="space-y-3">
        <div className="p-8 rounded-xl border border-dashed border-border bg-surface text-center">
          <p className="text-sm font-semibold text-text-primary">{emptyMessage}</p>
          {emptyHint && <p className="text-xs text-text-secondary mt-1 max-w-md mx-auto">{emptyHint}</p>}
        </div>
        <DataTablePagination
          currentPage={safePage}
          pageSize={pageSize}
          totalRecords={sorted.length}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          recordLabel="report rows"
          className="print:hidden"
        />
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-surface shadow-subtle overflow-hidden">
      <div className="p-3 border-b border-border flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-text-tertiary absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search within table..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-border bg-surface-secondary text-xs text-text-primary focus:outline-none focus:border-accent"
          />
        </div>
        <span className="text-[11px] text-text-tertiary font-mono">
          Showing {paged.length} of {sorted.length} row(s)
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-surface-secondary text-[11px] uppercase text-text-tertiary border-b border-border">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-3 py-2.5 font-semibold whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-text-primary"
                    >
                      <span>{col.label}</span>
                      <ArrowDownUp className="w-3 h-3 opacity-60" />
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {paged.map((row, idx) => {
              const docNum = row.sourceDoc || row.billNumber || row.voucher || row.returnNumber;
              return (
                <tr key={row.id || idx} className="hover:bg-surface-secondary/40 transition-colors">
                  {columns.map((col) => {
                    const val = row[col.key];
                    const isDocCell =
                      onClickSourceDoc &&
                      docNum &&
                      ['sourceDoc', 'billNumber', 'voucher', 'returnNumber'].includes(col.key);
                    return (
                      <td
                        key={col.key}
                        className={`px-3 py-2.5 whitespace-nowrap ${
                          col.align === 'right'
                            ? 'text-right font-mono'
                            : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                        } text-text-primary`}
                      >
                        {isDocCell ? (
                          <button
                            type="button"
                            onClick={() => onClickSourceDoc(String(docNum))}
                            className="inline-flex items-center gap-1 text-accent hover:underline font-mono font-semibold"
                          >
                            <span>{col.format ? col.format(val, row) : val}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : col.format ? (
                          col.format(val, row)
                        ) : (
                          val ?? '—'
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          {totalsRow && (
            <tfoot className="bg-surface-secondary font-bold border-t border-border">
              <tr>
                {columns.map((col) => {
                  const val = totalsRow[col.key];
                  return (
                    <td
                      key={col.key}
                      className={`px-3 py-2.5 whitespace-nowrap ${
                        col.align === 'right' ? 'text-right font-mono text-accent' : 'text-left text-text-primary'
                      }`}
                    >
                      {val === '' || val === undefined
                        ? ''
                        : col.format
                        ? col.format(val, totalsRow)
                        : val}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <DataTablePagination
        currentPage={safePage}
        pageSize={pageSize}
        totalRecords={sorted.length}
        totalPages={totalPages}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        recordLabel="report rows"
        className="border-0 border-t border-border rounded-none p-2.5 print:hidden"
      />
    </div>
  );
}
