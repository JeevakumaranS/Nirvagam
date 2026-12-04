'use client';

import React from 'react';
import { clsx } from 'clsx';
import { ArrowDownRight, ArrowUpRight, Info, LucideIcon } from 'lucide-react';

export interface KpiCardProps {
  title: string;
  value: string;
  tooltip?: string;
  detail?: string;
  icon: LucideIcon;
  changePercent?: number | null;
  comparisonLabel?: string;
  invertPolarity?: boolean;
  tone?: 'default' | 'positive' | 'negative';
}

export function KpiCard({
  title,
  value,
  tooltip,
  detail,
  icon: Icon,
  changePercent,
  comparisonLabel,
  invertPolarity = false,
  tone = 'default',
}: KpiCardProps) {
  const hasChange = typeof changePercent === 'number' && !Number.isNaN(changePercent);
  const isUp = hasChange && changePercent > 0;
  const isDown = hasChange && changePercent < 0;

  // For expenses/payables, an increase is visually negative and decrease is positive
  const isGood = invertPolarity ? isDown : isUp;
  const isBad = invertPolarity ? isUp : isDown;

  return (
    <div className="group flex h-full flex-col justify-between rounded-lg border border-border bg-surface p-3.5 shadow-subtle transition-colors hover:border-text-tertiary/40">
      <div>
        <div className="flex items-center justify-between gap-2 text-text-tertiary">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-mono text-[10px] font-semibold tracking-wider text-text-secondary">
            {title}
          </span>
          {tooltip && (
            <span
              title={tooltip}
              aria-label={tooltip}
              className="inline-flex shrink-0 cursor-help text-text-tertiary hover:text-text-primary"
            >
              <Info className="h-3 w-3" />
            </span>
          )}
        </div>
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-surface-secondary text-text-secondary">
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>

      <p
        className={clsx(
          'mt-2 truncate font-mono text-lg font-semibold tracking-tight',
          tone === 'positive' && 'text-success',
          tone === 'negative' && 'text-danger',
          tone === 'default' && 'text-text-primary',
        )}
      >
        {value}
      </p>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        {hasChange ? (
          <span
            className={clsx(
              'inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[10px] font-medium',
              isGood && 'bg-success/10 text-success',
              isBad && 'bg-danger/10 text-danger',
              !isGood && !isBad && 'bg-surface-secondary text-text-tertiary',
            )}
          >
            {isUp ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : isDown ? (
              <ArrowDownRight className="h-3 w-3" />
            ) : null}
            {changePercent > 0 ? `+${changePercent}%` : `${changePercent}%`}
          </span>
        ) : (
          <span className="text-text-tertiary truncate">{detail || '—'}</span>
        )}
        {hasChange && comparisonLabel && (
          <span className="truncate text-[10px] text-text-tertiary">{comparisonLabel}</span>
        )}
      </div>
    </div>
  );
}
