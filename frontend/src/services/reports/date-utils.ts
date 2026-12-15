import { DateRangePreset, PeriodGranularity } from './types';

/**
 * Asia/Kolkata (IST = UTC+05:30) fixed offset in milliseconds.
 * India does not observe DST, so UTC+05:30 is exact year-round.
 */
export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const MS_PER_DAY = 86_400_000;

/**
 * Converts a Date or ISO timestamp / YYYY-MM-DD string into a YYYY-MM-DD date key
 * in Asia/Kolkata (IST), preventing UTC midnight shifts (e.g. 23:59 IST / 00:00 IST).
 */
export function toIstDateKey(input: string | Date): string {
  if (input instanceof Date) {
    const ist = new Date(input.getTime() + IST_OFFSET_MS);
    return ist.toISOString().slice(0, 10);
  }
  const raw = String(input || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw.slice(0, 10);
  }
  const ist = new Date(parsed.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

/**
 * Returns inclusive UTC Date bounds [startUtc, endUtc] corresponding to
 * 00:00:00.000 IST on `fromYmd` through 23:59:59.999 IST on `toYmd`.
 */
export function getIstDayBounds(
  fromYmd: string,
  toYmd: string,
): { startUtc: Date; endUtc: Date } {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  const startUtc = new Date(Date.UTC(fy, fm - 1, fd, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(ty, tm - 1, td, 23, 59, 59, 999) - IST_OFFSET_MS);
  return { startUtc, endUtc };
}

export function toIsoDate(d: Date): string {
  return toIstDateKey(d);
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function resolvePresetRange(
  preset: DateRangePreset,
  refDate = new Date(),
): { from: string; to: string } {
  const todayYmd = toIstDateKey(refDate);
  const [year, month, day] = todayYmd.split('-').map(Number);
  const istWeekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat

  switch (preset) {
    case 'TODAY':
      return { from: todayYmd, to: todayYmd };
    case 'YESTERDAY': {
      const y = addDaysYmd(todayYmd, -1);
      return { from: y, to: y };
    }
    case 'THIS_WEEK': {
      const diff = istWeekday === 0 ? 6 : istWeekday - 1;
      return { from: addDaysYmd(todayYmd, -diff), to: todayYmd };
    }
    case 'LAST_WEEK': {
      const diffToMonday = istWeekday === 0 ? 6 : istWeekday - 1;
      const lastSunday = addDaysYmd(todayYmd, -diffToMonday - 1);
      const lastMonday = addDaysYmd(lastSunday, -6);
      return { from: lastMonday, to: lastSunday };
    }
    case 'THIS_MONTH':
      return {
        from: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`,
        to: todayYmd,
      };
    case 'LAST_MONTH': {
      const prevStart = new Date(Date.UTC(year, month - 2, 1));
      const prevEnd = new Date(Date.UTC(year, month - 1, 0));
      return {
        from: prevStart.toISOString().slice(0, 10),
        to: prevEnd.toISOString().slice(0, 10),
      };
    }
    case 'THIS_QUARTER': {
      const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
      return {
        from: `${String(year).padStart(4, '0')}-${String(qStartMonth).padStart(2, '0')}-01`,
        to: todayYmd,
      };
    }
    case 'THIS_FY': {
      // Indian Financial Year: Apr 1 – Mar 31
      const fyStartYear = month >= 4 ? year : year - 1;
      return { from: `${fyStartYear}-04-01`, to: todayYmd };
    }
    case 'LAST_FY': {
      const fyStartYear = month >= 4 ? year - 1 : year - 2;
      return { from: `${fyStartYear}-04-01`, to: `${fyStartYear + 1}-03-31` };
    }
    default: {
      const sixMonthsAgo = new Date(Date.UTC(year, month - 6, 1));
      return {
        from: sixMonthsAgo.toISOString().slice(0, 10),
        to: todayYmd,
      };
    }
  }
}

export function isDateInRange(
  isoOrDate: string,
  from?: string,
  to?: string,
): boolean {
  const day = toIstDateKey(isoOrDate);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function formatPeriodKey(
  isoDate: string,
  period: PeriodGranularity,
): string {
  const day = toIstDateKey(isoDate);
  if (period === 'DAILY') return day;
  if (period === 'MONTHLY') return day.slice(0, 7);
  return day.slice(0, 4);
}

export type AgingBucketKey = 'NOT_YET_DUE' | '0-30' | '31-60' | '61-90' | '91+';

/**
 * Computes ageing bucket in IST calendar days:
 * - ref < due  => 'NOT_YET_DUE'
 * - 0..30 days => '0-30'
 * - 31..60     => '31-60'
 * - 61..90     => '61-90'
 * - 91+        => '91+'
 */
export function getAgingBucket(
  dueDate: string,
  refDateStr: string,
): AgingBucketKey {
  const dueKey = toIstDateKey(dueDate);
  const refKey = toIstDateKey(refDateStr);
  const [dy, dm, dd] = dueKey.split('-').map(Number);
  const [ry, rm, rd] = refKey.split('-').map(Number);
  const dueMs = Date.UTC(dy, dm - 1, dd);
  const refMs = Date.UTC(ry, rm - 1, rd);
  const days = Math.floor((refMs - dueMs) / MS_PER_DAY);
  if (days < 0) return 'NOT_YET_DUE';
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '91+';
}

export function getIstDaysDiff(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = toIstDateKey(fromYmd).split('-').map(Number);
  const [ty, tm, td] = toIstDateKey(toYmd).split('-').map(Number);
  return Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / MS_PER_DAY);
}

/**
 * Integer-paise money helpers to avoid JS floating-point drift.
 * GST rounding rule: half-up to nearest paisa (0.01 INR) per line.
 */
export function toPaise(rupees: number): number {
  const n = Number(rupees || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100 + (n >= 0 ? 1e-9 : -1e-9));
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function sumPaise(values: number[]): number {
  let total = 0;
  for (const v of values) {
    total += toPaise(v);
  }
  return fromPaise(total);
}

export function round2(n: number): number {
  return fromPaise(toPaise(n));
}

export function safePercent(
  numerator: number,
  denominator: number,
  decimals = 2,
): number {
  if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-9) {
    return 0;
  }
  const pct = (numerator / denominator) * 100;
  if (!Number.isFinite(pct)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((pct + (pct >= 0 ? 1e-9 : -1e-9)) * factor) / factor;
}

export function safePercentLabel(numerator: number, denominator: number): string {
  if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-9) {
    return '—';
  }
  return `${safePercent(numerator, denominator)}%`;
}

export function formatIndianNumber(n: number, decimals = 2): string {
  const num = Number(n || 0);
  const safe = Number.isFinite(num) ? round2(num) : 0;
  const absStr = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return safe < 0 ? `-${absStr}` : absStr;
}

export function formatCurrency(n: number): string {
  const num = Number(n || 0);
  const safe = Number.isFinite(num) ? round2(num) : 0;
  const absStr = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-₹ ${absStr}` : `₹ ${absStr}`;
}
