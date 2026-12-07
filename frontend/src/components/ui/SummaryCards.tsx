'use client';

import React from 'react';
import { clsx } from 'clsx';

export interface SummaryCardItem {
  id: string;
  label: string;
  value: string | number;
  helper?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'warning' | 'success' | 'danger';
}

interface SummaryCardsProps {
  items: SummaryCardItem[];
  loading?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<SummaryCardItem['tone']>, string> = {
  default: 'text-text-primary',
  accent: 'text-accent',
  warning: 'text-warning',
  success: 'text-success',
  danger: 'text-danger',
};

export function SummaryCards({ items, loading = false, className }: SummaryCardsProps) {
  return (
    <div
      className={clsx(
        'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6',
        className,
      )}
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="rounded-xl border border-border bg-surface p-6 shadow-card flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-secondary">
              {item.label}
            </span>
            {item.icon && (
              <span className="text-text-tertiary shrink-0">{item.icon}</span>
            )}
          </div>
          {loading ? (
            <div className="h-9 w-28 rounded-lg bg-surface-secondary animate-pulse" />
          ) : (
            <div
              className={clsx(
                'font-heading text-2xl font-bold tabular-nums leading-tight',
                TONE_CLASSES[item.tone || 'default'],
              )}
            >
              {item.value}
            </div>
          )}
          {item.helper && (
            <p className="text-xs text-text-tertiary">{item.helper}</p>
          )}
        </div>
      ))}
    </div>
  );
}
