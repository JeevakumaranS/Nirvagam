'use client';

import React from 'react';
import { clsx } from 'clsx';

export type OrderStatusTone =
  | 'draft'
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled';

export interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: OrderStatusTone;
  className?: string;
}

function inferStatusMeta(raw: string): { label: string; tone: OrderStatusTone } {
  const s = String(raw || '').toUpperCase().trim();
  switch (s) {
    case 'DRAFT':
      return { label: 'Draft', tone: 'draft' };
    case 'PENDING':
    case 'PENDING_APPROVAL':
    case 'PARTIAL':
    case 'PARTIALLY_PAID':
    case 'PARTIALLY_RECEIVED':
    case 'UNPAID':
      return {
        label:
          s === 'PARTIALLY_RECEIVED'
            ? 'Partially Received'
            : s === 'PARTIALLY_PAID' || s === 'PARTIAL'
              ? 'Partial'
              : 'Pending',
        tone: 'pending',
      };
    case 'CONFIRMED':
    case 'APPROVED':
    case 'ISSUED':
    case 'ORDER_PLACED':
    case 'PACKED':
      return {
        label:
          s === 'ORDER_PLACED'
            ? 'Order Placed'
            : s === 'ISSUED'
              ? 'Confirmed'
              : s === 'APPROVED'
                ? 'Approved'
                : s === 'PACKED'
                  ? 'Packed'
                  : 'Confirmed',
        tone: 'confirmed',
      };
    case 'COMPLETED':
    case 'DELIVERED':
    case 'CLOSED':
    case 'PAID':
    case 'POSTED':
    case 'RECEIVED':
    case 'CONVERTED':
      return {
        label:
          s === 'DELIVERED'
            ? 'Delivered'
            : s === 'RECEIVED'
              ? 'Received'
              : s === 'CLOSED'
                ? 'Completed'
                : s === 'PAID'
                  ? 'Paid'
                  : s === 'POSTED'
                    ? 'Posted'
                    : s === 'CONVERTED'
                      ? 'Converted'
                      : 'Completed',
        tone: 'completed',
      };
    case 'CANCELLED':
    case 'CANCELED':
    case 'REJECTED':
    case 'VOID':
      return { label: 'Cancelled', tone: 'cancelled' };
    default:
      return {
        label: raw ? raw.replace(/_/g, ' ') : 'Draft',
        tone: 'draft',
      };
  }
}

const TONE_STYLES: Record<
  OrderStatusTone,
  { pill: string; dot: string }
> = {
  draft: {
    pill: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700',
    dot: 'bg-slate-500 dark:bg-slate-400',
  },
  pending: {
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
    dot: 'bg-amber-500 dark:bg-amber-400',
  },
  confirmed: {
    pill: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
    dot: 'bg-blue-600 dark:bg-blue-400',
  },
  completed: {
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
  },
  cancelled: {
    pill: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60',
    dot: 'bg-red-600 dark:bg-red-400',
  },
};

export function StatusBadge({ status, label, tone, className }: StatusBadgeProps) {
  const inferred = inferStatusMeta(status);
  const finalLabel = label || inferred.label;
  const finalTone = tone || inferred.tone;
  const styles = TONE_STYLES[finalTone];

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold leading-tight whitespace-nowrap select-none',
        styles.pill,
        className,
      )}
    >
      <span className={clsx('h-2 w-2 rounded-full shrink-0', styles.dot)} aria-hidden="true" />
      <span>{finalLabel}</span>
    </span>
  );
}
