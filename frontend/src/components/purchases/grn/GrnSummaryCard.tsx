'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface GrnSummaryCardProps {
  totalItems: number;
  receivingNowTotal: number;
  pendingAfterTotal: number;
  poResultLabel: string;
  isFullyReceived: boolean;
  submitting: boolean;
  onConfirmReceipt: () => void;
  onSaveDraft: () => void;
  onCancel: () => void;
}

export function GrnSummaryCard({
  totalItems,
  receivingNowTotal,
  pendingAfterTotal,
  poResultLabel,
  isFullyReceived,
  submitting,
  onConfirmReceipt,
  onSaveDraft,
  onCancel,
}: GrnSummaryCardProps) {
  const fmtQty = (n: number) =>
    Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, '');

  return (
    <aside className="rounded-xl border border-border bg-surface p-6 shadow-card">
      <h2 className="font-heading text-lg font-semibold text-text-primary">Receipt Summary</h2>
      <div className="my-3 border-t border-border" />

      <div className="text-sm" data-summary-rows>
        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="total-items">
          <span className="text-text-secondary">Total items</span>
          <span className="font-sans tabular-nums font-semibold text-text-primary">
            {totalItems}
          </span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="receiving-now">
          <span className="text-text-secondary">Receiving now</span>
          <span className="font-sans tabular-nums font-semibold text-text-primary">
            {fmtQty(receivingNowTotal)}
          </span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="pending-after">
          <span className="text-text-secondary">Pending after GRN</span>
          <span className="font-sans tabular-nums font-semibold text-text-primary">
            {fmtQty(pendingAfterTotal)}
          </span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="po-result">
          <span className="text-text-secondary">PO status</span>
          <StatusBadge
            status={isFullyReceived ? 'COMPLETED' : 'PARTIALLY_RECEIVED'}
            label={poResultLabel}
            tone={isFullyReceived ? 'completed' : 'pending'}
          />
        </div>
      </div>

      <div className="my-3 border-t border-border" />

      <div className="rounded-xl bg-surface-secondary/60 border border-border p-4 text-xs text-text-secondary leading-relaxed">
        Stock will increase for these items when you confirm.
      </div>

      <div className="mt-4 space-y-2.5">
        <Button
          type="button"
          variant="primary"
          size="lg"
          loading={submitting}
          onClick={onConfirmReceipt}
          className="w-full min-h-[44px]"
        >
          Confirm Receipt
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="md"
          disabled={submitting}
          onClick={onSaveDraft}
          className="w-full min-h-[44px]"
        >
          Save as Draft
        </Button>

        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="w-full min-h-[40px] text-md font-medium text-text-primary hover:bg-surface-secondary transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Cancel
        </button>
      </div>
    </aside>
  );
}
