'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { clsx } from 'clsx';

export interface DateRangeValue {
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
}

interface DateRangeCalendarProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  placeholder?: string;
  className?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDisplayDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function DateRangeCalendar({
  value,
  onChange,
  placeholder = 'Select date range',
  className,
}: DateRangeCalendarProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hoverDate, setHoverDate] = useState('');

  const initialRef = useMemo(() => {
    const base = value.startDate || new Date().toISOString().slice(0, 10);
    const [y, m] = base.split('-').map(Number);
    return {
      year: y || new Date().getFullYear(),
      month: (m ? m - 1 : new Date().getMonth()),
    };
  }, [value.startDate]);

  const [viewYear, setViewYear] = useState(initialRef.year);
  const [viewMonth, setViewMonth] = useState(initialRef.month);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHoverDate('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const days = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ day: null, iso: '' });
    }
    for (let d = 1; d <= totalDays; d += 1) {
      cells.push({ day: d, iso: toIsoDate(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleDayClick = (iso: string) => {
    if (!iso) return;
    if (!value.startDate || (value.startDate && value.endDate)) {
      onChange({ startDate: iso, endDate: '' });
      return;
    }
    if (iso < value.startDate) {
      onChange({ startDate: iso, endDate: value.startDate });
    } else {
      onChange({ startDate: value.startDate, endDate: iso });
    }
    setHoverDate('');
  };

  const applyPreset = (kind: 'today' | 'last7' | 'thisMonth') => {
    const now = new Date();
    const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
    if (kind === 'today') {
      onChange({ startDate: todayIso, endDate: todayIso });
    } else if (kind === 'last7') {
      const prev = new Date(now);
      prev.setDate(now.getDate() - 6);
      onChange({
        startDate: toIsoDate(prev.getFullYear(), prev.getMonth(), prev.getDate()),
        endDate: todayIso,
      });
    } else {
      onChange({
        startDate: toIsoDate(now.getFullYear(), now.getMonth(), 1),
        endDate: todayIso,
      });
    }
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setOpen(false);
  };

  const rangeStart = value.startDate;
  const rangeEnd = value.endDate || (!value.endDate && hoverDate && rangeStart ? hoverDate : '');
  const [normStart, normEnd] =
    rangeStart && rangeEnd && rangeEnd < rangeStart
      ? [rangeEnd, rangeStart]
      : [rangeStart, rangeEnd];

  const hasValue = Boolean(value.startDate || value.endDate);
  const labelText = value.startDate
    ? value.endDate
      ? `${formatDisplayDate(value.startDate)} – ${formatDisplayDate(value.endDate)}`
      : `${formatDisplayDate(value.startDate)} – Select end`
    : placeholder;

  return (
    <div ref={containerRef} className={clsx('relative', className)}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className="flex h-8 items-center justify-between gap-2 rounded-sm border border-border bg-surface px-2.5 text-xs text-text-primary cursor-pointer hover:border-text-tertiary/60 select-none"
      >
        <span className="flex items-center gap-1.5 truncate font-mono text-[11px]">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
          <span className={hasValue ? 'text-text-primary' : 'text-text-tertiary'}>
            {labelText}
          </span>
        </span>
        {hasValue && (
          <button
            type="button"
            aria-label="Clear date range"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ startDate: '', endDate: '' });
              setHoverDate('');
            }}
            className="rounded p-0.5 text-text-tertiary hover:bg-surface-secondary hover:text-text-primary"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-72 rounded-lg border border-border bg-surface p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="rounded p-1 text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-text-primary">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="rounded p-1 text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-text-tertiary mb-1">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {days.map((cell, idx) => {
              if (!cell.day) {
                return <div key={`empty-${idx}`} className="h-7" />;
              }
              const isStart = Boolean(normStart && cell.iso === normStart);
              const isEnd = Boolean(normEnd && cell.iso === normEnd);
              const isInRange = Boolean(
                normStart && normEnd && cell.iso > normStart && cell.iso < normEnd,
              );
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handleDayClick(cell.iso)}
                  onMouseEnter={() => {
                    if (value.startDate && !value.endDate) setHoverDate(cell.iso);
                  }}
                  className={clsx(
                    'h-7 rounded text-[11px] font-mono transition-colors',
                    isStart || isEnd
                      ? 'bg-accent text-white font-semibold'
                      : isInRange
                        ? 'bg-accent/15 text-accent'
                        : 'text-text-primary hover:bg-surface-secondary',
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-border pt-2 text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => applyPreset('today')}
                className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyPreset('last7')}
                className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                7D
              </button>
              <button
                type="button"
                onClick={() => applyPreset('thisMonth')}
                className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                Month
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setHoverDate('');
              }}
              className="rounded bg-accent px-2 py-0.5 font-medium text-white hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
