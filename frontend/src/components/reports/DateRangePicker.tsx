'use client';

import React from 'react';
import { clsx } from 'clsx';
import { resolvePresetRange } from '@/services/reports/date-utils';
import { DateRangePreset } from '@/services/reports/types';

export type ReportPeriodMode = 'DAILY' | 'WEEKLY' | 'YEARLY' | 'CUSTOM';

interface DateRangePickerProps {
  preset: DateRangePreset;
  from: string;
  to: string;
  onChange: (next: { preset: DateRangePreset; from: string; to: string }) => void;
}

const MODES: Array<{ id: ReportPeriodMode; label: string; preset: DateRangePreset }> = [
  { id: 'DAILY', label: 'Daily', preset: 'TODAY' },
  { id: 'WEEKLY', label: 'Weekly', preset: 'THIS_WEEK' },
  { id: 'YEARLY', label: 'Yearly', preset: 'THIS_FY' },
  { id: 'CUSTOM', label: 'Custom', preset: 'CUSTOM' },
];

function getActiveMode(preset: DateRangePreset): ReportPeriodMode {
  if (preset === 'TODAY' || preset === 'YESTERDAY') return 'DAILY';
  if (preset === 'THIS_WEEK' || preset === 'LAST_WEEK') return 'WEEKLY';
  if (preset === 'THIS_FY' || preset === 'LAST_FY') return 'YEARLY';
  return 'CUSTOM';
}

export function DateRangePicker({ preset, from, to, onChange }: DateRangePickerProps) {
  const activeMode = getActiveMode(preset);

  const handleModeClick = (mode: (typeof MODES)[number]) => {
    if (mode.id === 'CUSTOM') {
      onChange({ preset: 'CUSTOM', from, to });
      return;
    }
    const range = resolvePresetRange(mode.preset);
    onChange({ preset: mode.preset, ...range });
  };

  const handleFromChange = (nextFrom: string) => {
    if (!nextFrom) return;
    const safeTo = to && nextFrom > to ? nextFrom : to;
    onChange({ preset: 'CUSTOM', from: nextFrom, to: safeTo });
  };

  const handleToChange = (nextTo: string) => {
    if (!nextTo) return;
    const safeFrom = from && nextTo < from ? nextTo : from;
    onChange({ preset: 'CUSTOM', from: safeFrom, to: nextTo });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Report period"
        className="inline-flex h-8 items-center rounded-sm border border-border bg-surface-secondary p-0.5 text-xs"
      >
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => handleModeClick(m)}
            className={clsx(
              'h-7 rounded-[4px] px-2.5 font-medium transition-colors',
              activeMode === m.id
                ? 'bg-surface text-text-primary shadow-subtle'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="date"
          value={from}
          aria-label="Start date"
          onChange={(e) => handleFromChange(e.target.value)}
          className="h-8 rounded-sm border border-border bg-surface px-2 font-mono text-[11px] text-text-primary transition-colors hover:border-text-tertiary/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
        <span className="text-[11px] text-text-tertiary">to</span>
        <input
          type="date"
          value={to}
          aria-label="End date"
          onChange={(e) => handleToChange(e.target.value)}
          className="h-8 rounded-sm border border-border bg-surface px-2 font-mono text-[11px] text-text-primary transition-colors hover:border-text-tertiary/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
      </div>
    </div>
  );
}
