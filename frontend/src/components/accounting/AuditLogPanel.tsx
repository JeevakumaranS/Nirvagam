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
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="flex items-start justify-between gap-2 border-l-2 border-accent/40 pl-2.5 text-xs"
          >
            <div>
              <span className="font-semibold text-text-primary">{entry.action}</span>{' '}
              <span className="text-text-secondary">by {entry.actor}</span>
              {entry.details && <p className="mt-0.5 text-text-tertiary">{entry.details}</p>}
            </div>
            <span className="shrink-0 text-text-tertiary">
              {new Date(entry.timestamp).toLocaleString('en-IN', {
                dateStyle: 'short',
                timeStyle: 'short',
              })}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
