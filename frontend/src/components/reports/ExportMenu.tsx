'use client';

import React, { useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { formatIndianNumber } from '@/services/reports/date-utils';
import { ReportColumn } from '@/services/reports/types';

interface ExportMenuProps {
  filename: string;
  title: string;
  columns: ReportColumn[];
  rows: any[];
  totalsRow?: Record<string, any>;
}

function toCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

function formatExportCell(col: ReportColumn, row: any): string | number {
  const raw = col.exportValue ? col.exportValue(row) : row[col.key];
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    return Number.isInteger(raw) ? raw.toLocaleString('en-IN') : formatIndianNumber(raw, 2);
  }
  return raw;
}

export function ExportMenu({ filename, title, columns, rows, totalsRow }: ExportMenuProps) {
  const [open, setOpen] = useState(false);

  const allRows = totalsRow ? [...rows, totalsRow] : rows;

  const exportCsv = () => {
    const header = columns.map((c) => toCsvCell(c.label)).join(',');
    const body = allRows.map((row) =>
      columns
        .map((c) => toCsvCell(formatExportCell(c, row)))
        .join(','),
    );
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setOpen(false);
  };

  const exportExcel = () => {
    const thead = `<tr>${columns.map((c) => `<th>${c.label}</th>`).join('')}</tr>`;
    const tbody = allRows
      .map(
        (r) =>
          `<tr>${columns
            .map((c) => `<td>${formatExportCell(c, r)}</td>`)
            .join('')}</tr>`,
      )
      .join('');
    const html = `<html><head><meta charset="utf-8" /></head><body><h3>${title}</h3><table border="1">${thead}${tbody}</table></body></html>`;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    setOpen(false);
  };

  const exportPdf = () => {
    setOpen(false);
    setTimeout(() => window.print(), 60);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-secondary text-xs font-medium text-text-primary flex items-center gap-1.5"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Export</span>
        <ChevronDown className="w-3.5 h-3.5 text-text-tertiary" />
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-44 z-30 rounded-xl border border-border bg-surface shadow-modal py-1 text-xs divide-y divide-border/50">
          <button
            type="button"
            onClick={exportCsv}
            className="w-full px-3 py-2 text-left hover:bg-surface-secondary flex items-center gap-2 text-text-primary"
          >
            <FileText className="w-3.5 h-3.5 text-accent" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="w-full px-3 py-2 text-left hover:bg-surface-secondary flex items-center gap-2 text-text-primary"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel (.xls)</span>
          </button>
          <button
            type="button"
            onClick={exportPdf}
            className="w-full px-3 py-2 text-left hover:bg-surface-secondary flex items-center gap-2 text-text-primary"
          >
            <Download className="w-3.5 h-3.5 text-danger" />
            <span>Export PDF (Print)</span>
          </button>
        </div>
      )}
    </div>
  );
}
