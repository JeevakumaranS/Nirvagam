'use client';

import React from 'react';
import { clsx } from 'clsx';
import { resolvePresetRange } from '@/services/reports/date-utils';
import { DateRangePreset } from '@/services/reports/types';
import { CalendarPicker } from '@/components/ui/calendar-picker';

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

      <CalendarPicker
        mode="range"
        from={from}
        to={to}
        onChange={(range) => onChange({ preset: 'CUSTOM', ...range })}
        aria-label="Report date range"
      />
    </div>
  );
}
