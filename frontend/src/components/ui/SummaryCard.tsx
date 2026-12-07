'use client';

import React from 'react';
import { clsx } from 'clsx';
import { Button } from './button';

export interface SummaryLineRow {
  label: string;
  value: string;
  tone?: 'default' | 'discount' | 'muted';
  helper?: string;
}

export interface SummaryCardProps {
  title?: string;
  rows: SummaryLineRow[];
  totalLabel?: string;
  totalValue: string;
  amountInWords?: string;
  primaryAction?: {
    label: string;
    onClick: () => void;
    loading?: boolean;
    disabled?: boolean;
  };
  secondaryActions?: Array<{
    label: string;
    onClick: () => void;
    disabled?: boolean;
    variant?: 'secondary' | 'outline' | 'danger' | 'ghost';
  }>;
  footerNote?: React.ReactNode;
  mobileStickyBar?: boolean;
  className?: string;
}

export function SummaryCard({
  title = 'Summary',
  rows,
  totalLabel = 'Total',
  totalValue,
  amountInWords,
  primaryAction,
  secondaryActions = [],
  footerNote,
  mobileStickyBar = true,
  className,
}: SummaryCardProps) {
  return (
    <>
      <aside
        className={clsx(
          'rounded-xl border border-border bg-surface p-6 shadow-card space-y-5 lg:sticky lg:top-4 self-start lg:max-h-[calc(100vh-32px)] lg:overflow-y-auto',
          className,
        )}
      >
        <div className="border-b border-border pb-3">
          <h2 className="font-heading text-lg font-semibold text-text-primary">
            {title}
          </h2>
        </div>

        <div className="space-y-3 text-md">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3">
              <span className="text-text-secondary">{row.label}</span>
              <span
                className={clsx(
                  'tabular-nums font-medium',
                  row.tone === 'discount'
                    ? 'text-success'
                    : row.tone === 'muted'
                      ? 'text-text-tertiary'
                      : 'text-text-primary',
                )}
              >
                {row.value}
              </span>
            </div>
          ))}

          <div className="border-t border-border pt-4 flex items-baseline justify-between gap-3">
            <span className="font-heading text-base font-semibold text-text-primary">
              {totalLabel}
            </span>
            <span className="font-heading text-3xl font-bold tabular-nums text-text-primary">
              {totalValue}
            </span>
          </div>

          {amountInWords && (
            <p className="text-xs text-text-tertiary leading-relaxed">
              <span className="font-medium text-text-secondary">Amount in words: </span>
              {amountInWords}
            </p>
          )}
        </div>

        {(primaryAction || secondaryActions.length > 0) && (
          <div className="space-y-2.5 pt-1">
            {primaryAction && (
              <Button
                type="button"
                variant="primary"
                size="lg"
                loading={primaryAction.loading}
                disabled={primaryAction.disabled}
                onClick={primaryAction.onClick}
                className="w-full min-h-[2.75rem]"
              >
                {primaryAction.label}
              </Button>
            )}
            {secondaryActions.map((act) => (
              <Button
                key={act.label}
                type="button"
                variant={act.variant || 'secondary'}
                size="md"
                disabled={act.disabled}
                onClick={act.onClick}
                className="w-full min-h-[2.75rem]"
              >
                {act.label}
              </Button>
            ))}
          </div>
        )}

        {footerNote && (
          <div className="rounded-lg border border-border bg-surface-secondary/60 p-3.5 text-xs text-text-secondary leading-relaxed">
            {footerNote}
          </div>
        )}
      </aside>

      {mobileStickyBar && primaryAction && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3 lg:hidden">
          <div className="min-w-0">
            <div className="text-xs text-text-secondary">{totalLabel}</div>
            <div className="font-heading text-lg font-bold tabular-nums text-text-primary truncate">
              {totalValue}
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            size="lg"
            loading={primaryAction.loading}
            disabled={primaryAction.disabled}
            onClick={primaryAction.onClick}
            className="min-h-[2.75rem] shrink-0"
          >
            {primaryAction.label}
          </Button>
        </div>
      )}
    </>
  );
}
