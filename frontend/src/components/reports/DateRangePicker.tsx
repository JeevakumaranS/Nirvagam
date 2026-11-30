'use client';

import React from 'react';
import { resolvePresetRange } from '@/services/reports/date-utils';
import { DateRangePreset } from '@/services/reports/types';

interface DateRangePickerProps {
  preset: DateRangePreset;
  from: string;
  to: string;
  onChange: (next: { preset: DateRangePreset; from: string; to: string }) => void;
}

const PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'TODAY', label: 'Today' },
  { id: 'YESTERDAY', label: 'Yesterday' },
  { id: 'THIS_WEEK', label: 'This Week' },
  { id: 'THIS_MONTH', label: 'This Month' },
  { id: 'LAST_MONTH', label: 'Last Month' },
  { id: 'THIS_QUARTER', label: 'This Quarter' },
  { id: 'THIS_FY', label: 'This Financial Year' },
  { id: 'CUSTOM', label: 'Custom' },
];

export function DateRangePicker({ preset, from, to, onChange }: DateRangePickerProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={preset}
        aria-label="Date range preset"
        onChange={(e) => {
          const nextPreset = e.target.value as DateRangePreset;
          if (nextPreset === 'CUSTOM') {
            onChange({ preset: 'CUSTOM', from, to });
          } else {
            const range = resolvePresetRange(nextPreset);
            onChange({ preset: nextPreset, ...range });
          }
        }}
        className="h-9 px-2.5 rounded-lg border border-border bg-surface text-xs font-medium text-text-primary focus:outline-none focus:border-accent"
      >
        {PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-1.5">
        <input
          type="date"
          value={from}
          aria-label="From date"
          onChange={(e) => onChange({ preset: 'CUSTOM', from: e.target.value, to })}
          className="h-9 px-2 rounded-lg border border-border bg-surface text-xs font-mono text-text-primary focus:outline-none focus:border-accent"
        />
        <span className="text-xs text-text-tertiary">to</span>
        <input
          type="date"
          value={to}
          aria-label="To date"
          onChange={(e) => onChange({ preset: 'CUSTOM', from, to: e.target.value })}
          className="h-9 px-2 rounded-lg border border-border bg-surface text-xs font-mono text-text-primary focus:outline-none focus:border-accent"
        />
      </div>
    </div>
  );
}
