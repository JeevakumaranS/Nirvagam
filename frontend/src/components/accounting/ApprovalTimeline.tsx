'use client';

import React from 'react';
import { ApprovalHistoryItem } from '@/services/accounting/types';
import { CheckCircle2, XCircle, Send, FileCheck } from 'lucide-react';

export function ApprovalTimeline({ items }: { items: ApprovalHistoryItem[] }) {
  const iconFor = (action: ApprovalHistoryItem['action']) => {
    if (action === 'APPROVED') return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
    if (action === 'REJECTED') return <XCircle className="h-4 w-4 text-rose-500" />;
    if (action === 'POSTED') return <FileCheck className="h-4 w-4 text-accent" />;
    return <Send className="h-4 w-4 text-amber-500" />;
  };

  return (
    <div className="space-y-2">
      {[...items]
        .sort((left, right) =>
          Date.parse(right.timestamp) - Date.parse(left.timestamp) ||
          right.id.localeCompare(left.id),
        )
        .map((item) => (
          <div key={item.id} className="flex items-start gap-2.5 text-xs">
            <div className="mt-0.5">{iconFor(item.action)}</div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-text-primary">
                  {item.action} by {item.actor}
                </span>
                <span className="text-text-tertiary">
                  {new Date(item.timestamp).toLocaleString('en-IN', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
              {item.comment && <p className="mt-0.5 text-text-secondary">{item.comment}</p>}
            </div>
          </div>
        ))}
    </div>
  );
}
