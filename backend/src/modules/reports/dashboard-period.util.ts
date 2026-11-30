export type ReportingPeriodKey =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'last_year'
  | 'custom';

export type ChartGranularity = 'daily' | 'weekly' | 'monthly';

export interface ResolvedReportingPeriod {
  key: ReportingPeriodKey;
  startDate: Date;
  endDate: Date;
  previousStartDate: Date;
  previousEndDate: Date;
  granularity: ChartGranularity;
}

export interface ChartBucket {
  key: string;
  label: string;
  start: Date;
  end: Date;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

function endOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function parseDateInput(input?: string): Date | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    return new Date(Date.UTC(year, month, day));
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function resolveReportingPeriod(
  periodParam?: string,
  startDateParam?: string,
  endDateParam?: string,
  granularityParam?: string,
  now: Date = new Date(),
): ResolvedReportingPeriod {
  const validPeriods: ReportingPeriodKey[] = [
    'today',
    'yesterday',
    'this_week',
    'last_week',
    'this_month',
    'last_month',
    'this_quarter',
    'this_year',
    'last_year',
    'custom',
  ];
  const key: ReportingPeriodKey = validPeriods.includes(periodParam as ReportingPeriodKey)
    ? (periodParam as ReportingPeriodKey)
    : 'this_month';

  const todayStart = startOfUtcDay(now);
  const todayEnd = endOfUtcDay(now);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  let startDate: Date;
  let endDate: Date;
  let previousStartDate: Date;
  let previousEndDate: Date;

  switch (key) {
    case 'today': {
      startDate = todayStart;
      endDate = todayEnd;
      previousStartDate = addUtcDays(todayStart, -1);
      previousEndDate = endOfUtcDay(previousStartDate);
      break;
    }
    case 'yesterday': {
      startDate = addUtcDays(todayStart, -1);
      endDate = endOfUtcDay(startDate);
      previousStartDate = addUtcDays(todayStart, -2);
      previousEndDate = endOfUtcDay(previousStartDate);
      break;
    }
    case 'this_week': {
      const dayOfWeek = now.getUTCDay(); // 0=Sun, 1=Mon...
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      startDate = addUtcDays(todayStart, -diffToMonday);
      endDate = todayEnd;
      previousStartDate = addUtcDays(startDate, -7);
      previousEndDate = endOfUtcDay(addUtcDays(startDate, -1));
      break;
    }
    case 'last_week': {
      const dayOfWeek = now.getUTCDay();
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const thisMonday = addUtcDays(todayStart, -diffToMonday);
      startDate = addUtcDays(thisMonday, -7);
      endDate = endOfUtcDay(addUtcDays(thisMonday, -1));
      previousStartDate = addUtcDays(startDate, -7);
      previousEndDate = endOfUtcDay(addUtcDays(startDate, -1));
      break;
    }
    case 'last_month': {
      startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
      previousStartDate = new Date(Date.UTC(year, month - 2, 1, 0, 0, 0, 0));
      previousEndDate = new Date(Date.UTC(year, month - 1, 0, 23, 59, 59, 999));
      break;
    }
    case 'this_quarter': {
      const quarterStartMonth = Math.floor(month / 3) * 3;
      startDate = new Date(Date.UTC(year, quarterStartMonth, 1, 0, 0, 0, 0));
      endDate = todayEnd;
      previousStartDate = new Date(Date.UTC(year, quarterStartMonth - 3, 1, 0, 0, 0, 0));
      previousEndDate = new Date(Date.UTC(year, quarterStartMonth, 0, 23, 59, 59, 999));
      break;
    }
    case 'this_year': {
      // Indian Financial Year: Apr 1 to Mar 31
      const fyStartYear = month >= 3 ? year : year - 1;
      startDate = new Date(Date.UTC(fyStartYear, 3, 1, 0, 0, 0, 0));
      endDate = todayEnd;
      previousStartDate = new Date(Date.UTC(fyStartYear - 1, 3, 1, 0, 0, 0, 0));
      previousEndDate = new Date(Date.UTC(fyStartYear, 2, 31, 23, 59, 59, 999));
      break;
    }
    case 'last_year': {
      const fyStartYear = month >= 3 ? year - 1 : year - 2;
      startDate = new Date(Date.UTC(fyStartYear, 3, 1, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(fyStartYear + 1, 2, 31, 23, 59, 59, 999));
      previousStartDate = new Date(Date.UTC(fyStartYear - 1, 3, 1, 0, 0, 0, 0));
      previousEndDate = new Date(Date.UTC(fyStartYear, 2, 31, 23, 59, 59, 999));
      break;
    }
    case 'custom': {
      const parsedStart = parseDateInput(startDateParam);
      const parsedEnd = parseDateInput(endDateParam);
      const fallbackStart = new Date(Date.UTC(year, month, 1));
      const rawStart = parsedStart || fallbackStart;
      const rawEnd = parsedEnd || todayStart;
      if (rawStart.getTime() <= rawEnd.getTime()) {
        startDate = startOfUtcDay(rawStart);
        endDate = endOfUtcDay(rawEnd);
      } else {
        startDate = startOfUtcDay(rawEnd);
        endDate = endOfUtcDay(rawStart);
      }
      const durationMs = Math.max(86_400_000, endDate.getTime() - startDate.getTime() + 1);
      previousEndDate = new Date(startDate.getTime() - 1);
      previousStartDate = startOfUtcDay(new Date(startDate.getTime() - durationMs));
      break;
    }
    case 'this_month':
    default: {
      startDate = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
      endDate = todayEnd;
      previousStartDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      previousEndDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
      break;
    }
  }

  const totalDays = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / 86_400_000));
  let granularity: ChartGranularity;
  if (granularityParam === 'daily' || granularityParam === 'weekly' || granularityParam === 'monthly') {
    granularity = granularityParam;
  } else if (totalDays <= 35) {
    granularity = 'daily';
  } else if (totalDays <= 140) {
    granularity = 'weekly';
  } else {
    granularity = 'monthly';
  }

  return {
    key,
    startDate,
    endDate,
    previousStartDate,
    previousEndDate,
    granularity,
  };
}

export function buildChartBuckets(
  startDate: Date,
  endDate: Date,
  granularity: ChartGranularity,
): ChartBucket[] {
  const buckets: ChartBucket[] = [];
  const start = startOfUtcDay(startDate);
  const end = endOfUtcDay(endDate);

  if (granularity === 'daily') {
    let cursor = start;
    let safety = 0;
    while (cursor.getTime() <= end.getTime() && safety < 370) {
      const bucketEnd = endOfUtcDay(cursor);
      const key = cursor.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        timeZone: 'UTC',
      }).format(cursor);
      buckets.push({ key, label, start: cursor, end: bucketEnd });
      cursor = addUtcDays(cursor, 1);
      safety++;
    }
    return buckets;
  }

  if (granularity === 'weekly') {
    let cursor = start;
    let weekIndex = 1;
    let safety = 0;
    while (cursor.getTime() <= end.getTime() && safety < 110) {
      const candidateEnd = endOfUtcDay(addUtcDays(cursor, 6));
      const bucketEnd = candidateEnd.getTime() > end.getTime() ? end : candidateEnd;
      const key = cursor.toISOString().slice(0, 10);
      const startLbl = new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        timeZone: 'UTC',
      }).format(cursor);
      buckets.push({
        key,
        label: `W${weekIndex} (${startLbl})`,
        start: cursor,
        end: bucketEnd,
      });
      cursor = addUtcDays(cursor, 7);
      weekIndex++;
      safety++;
    }
    return buckets;
  }

  // monthly
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1, 0, 0, 0, 0));
  let safety = 0;
  while (cursor.getTime() <= end.getTime() && safety < 48) {
    const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    const bucketStart = cursor.getTime() < start.getTime() ? start : cursor;
    const bucketEnd = monthEnd.getTime() > end.getTime() ? end : monthEnd;
    const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('en-IN', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    }).format(cursor);
    buckets.push({ key, label, start: bucketStart, end: bucketEnd });
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1, 0, 0, 0, 0));
    safety++;
  }
  return buckets;
}

export function computeChangePercent(current: number, previous: number | null): number | null {
  if (previous === null || previous === undefined) return null;
  if (Math.abs(previous) < 0.005) {
    return Math.abs(current) < 0.005 ? 0 : null;
  }
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}
