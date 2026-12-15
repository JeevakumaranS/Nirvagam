'use client';

import React from 'react';
import { formatCurrency, sumPaise } from '@/services/reports/date-utils';

export interface AgeingRow {
  id: string;
  name: string;
  total: number;
  notYetDue?: number;
  current: number;
  d31_60: number;
  d61_90: number;
  d90Plus: number;
}

export function AgeingTable({ rows }: { rows: AgeingRow[] }) {
  if (!rows.length) return null;

  const totals = {
    notYetDue: sumPaise(rows.map((r) => r.notYetDue || 0)),
    current: sumPaise(rows.map((r) => r.current || 0)),
    d31_60: sumPaise(rows.map((r) => r.d31_60 || 0)),
    d61_90: sumPaise(rows.map((r) => r.d61_90 || 0)),
    d90Plus: sumPaise(rows.map((r) => r.d90Plus || 0)),
    total: sumPaise(rows.map((r) => r.total || 0)),
  };

  return (
    <div className="p-3.5 rounded-xl border border-border bg-surface shadow-subtle">
      <div className="text-xs font-semibold text-text-primary mb-2.5">Ageing Bucket Summary</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        <div className="p-2.5 rounded-lg bg-surface-secondary/60 border border-border/60">
          <div className="text-[11px] text-text-tertiary">Not yet due</div>
          <div className="font-mono font-bold text-text-primary mt-0.5">{formatCurrency(totals.notYetDue)}</div>
        </div>
        <div className="p-2.5 rounded-lg bg-surface-secondary/60 border border-border/60">
          <div className="text-[11px] text-text-tertiary">0–30 Days</div>
          <div className="font-mono font-bold text-text-primary mt-0.5">{formatCurrency(totals.current)}</div>
        </div>
        <div className="p-2.5 rounded-lg bg-surface-secondary/60 border border-border/60">
          <div className="text-[11px] text-text-tertiary">31–60 Days</div>
          <div className="font-mono font-bold text-amber-600 dark:text-amber-400 mt-0.5">{formatCurrency(totals.d31_60)}</div>
        </div>
        <div className="p-2.5 rounded-lg bg-surface-secondary/60 border border-border/60">
          <div className="text-[11px] text-text-tertiary">61–90 Days</div>
          <div className="font-mono font-bold text-amber-600 dark:text-amber-400 mt-0.5">{formatCurrency(totals.d61_90)}</div>
        </div>
        <div className="p-2.5 rounded-lg bg-surface-secondary/60 border border-border/60">
          <div className="text-[11px] text-text-tertiary">90+ Days</div>
          <div className="font-mono font-bold text-danger mt-0.5">{formatCurrency(totals.d90Plus)}</div>
        </div>
        <div className="p-2.5 rounded-lg bg-accent/10 border border-accent/30">
          <div className="text-[11px] text-accent">Total Outstanding</div>
          <div className="font-mono font-bold text-accent mt-0.5">{formatCurrency(totals.total)}</div>
        </div>
      </div>
    </div>
  );
}
