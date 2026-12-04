'use client';

import React from 'react';
import { CalendarPicker } from './calendar-picker';

export interface DateRangeValue {
  startDate: string;
  endDate: string;
}

interface DateRangeCalendarProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  placeholder?: string;
  className?: string;
}

export function DateRangeCalendar({
  value,
  onChange,
  placeholder = 'Select date range',
  className,
}: DateRangeCalendarProps) {
  return (
    <CalendarPicker
      mode='range'
      from={value.startDate}
      to={value.endDate}
      onChange={({ from, to }) =>
        onChange({ startDate: from, endDate: to })
      }
      placeholder={placeholder}
      aria-label={placeholder}
      className={className}
    />
  );
}
