'use client';

import React from 'react';
import { Clock, X } from 'lucide-react';
import { PosHeldBill } from '@/services/pos/types';

interface HeldBillsBarProps {
  heldBills: PosHeldBill[];
  onRecall: (bill: PosHeldBill) => void;
  onDiscard: (billId: string) => void;
}

export function HeldBillsBar({ heldBills, onRecall, onDiscard }: HeldBillsBarProps) {
  if (heldBills.length === 0) {
    return (
      <div className="min-h-[44px] px-3 rounded-xl border border-border bg-surface/60 flex items-center text-xs text-text-tertiary">
        <Clock className="w-3.5 h-3.5 mr-2 shrink-0" />
        <span>No held bills. Press <kbd className="mx-1 px-1.5 py-0.5 rounded border border-border bg-surface text-[10px] font-mono">F8</kbd> to hold the current bill.</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 overflow-x-auto py-0.5">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-text-tertiary shrink-0 flex items-center gap-1">
        <Clock className="w-3.5 h-3.5 text-warning" />
        Held ({heldBills.length}):
      </span>
      {heldBills.map((hb) => (
        <div
          key={hb.id}
          className="inline-flex items-center rounded-xl border border-warning/40 bg-warning/10 overflow-hidden shrink-0"
        >
          <button
            type="button"
            onClick={() => onRecall(hb)}
            className="min-h-[44px] px-3 py-1.5 text-left hover:bg-warning/15 transition-colors flex items-center gap-2"
          >
            <span className="text-xs font-bold text-text-primary">{hb.label}</span>
            <span className="text-[11px] text-text-secondary">
              {hb.items.reduce((s, i) => s + i.qty, 0)} items
            </span>
            <span className="text-xs font-mono font-bold text-warning">₹{hb.total}</span>
          </button>
          <button
            type="button"
            onClick={() => onDiscard(hb.id)}
            aria-label={`Discard ${hb.label}`}
            className="min-w-[36px] min-h-[44px] flex items-center justify-center text-text-tertiary hover:text-danger hover:bg-danger/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
