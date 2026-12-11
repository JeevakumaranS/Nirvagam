'use client';

import React from 'react';
import { VoucherAuditEntry } from '@/services/accounting/types';
import { Clock } from 'lucide-react';

export function AuditLogPanel({ entries }: { entries: VoucherAuditEntry[] }) {
  return (
    <div className="rounded-lg border border-border bg-surface-secondary/50 p-3">
      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-secondary">
        <Clock className="h-3.5 w-3.5" /> Audit Trail
      </h4>
      <div className="space-y-2">
        {entries.length === 0 ? (
          <p className="text-xs text-text-tertiary">No audit events recorded for this voucher.</p>
        ) : (
          [...entries]
            .sort((left, right) =>
              Date.parse(right.timestamp) - Date.parse(left.timestamp) ||
              right.id.localeCompare(left.id),
            )
            .map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 border-l-2 border-accent/40 pl-2.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-text-primary">{entry.action}</span>{' '}
                  <span className="text-text-secondary">by {entry.actor}</span>
                  {entry.details && <p className="mt-0.5 break-words text-text-tertiary">{entry.details}</p>}
                </div>
                <span className="shrink-0 text-right text-text-tertiary">
                  {new Date(entry.timestamp).toLocaleString('en-IN', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
            ))
        )}
      </div>
    </div>
  );
}
