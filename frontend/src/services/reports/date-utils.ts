import { DateRangePreset, PeriodGranularity } from './types';

export function toIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function resolvePresetRange(preset: DateRangePreset, refDate = new Date()): { from: string; to: string } {
  const today = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  switch (preset) {
    case 'TODAY':
      return { from: toIsoDate(today), to: toIsoDate(today) };
    case 'YESTERDAY': {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { from: toIsoDate(y), to: toIsoDate(y) };
    }
    case 'THIS_WEEK': {
      const start = new Date(today);
      const day = start.getDay();
      const diff = day === 0 ? 6 : day - 1;
      start.setDate(start.getDate() - diff);
      return { from: toIsoDate(start), to: toIsoDate(today) };
    }
    case 'LAST_WEEK': {
      const end = new Date(today);
      const day = end.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      end.setDate(end.getDate() - diffToMonday - 1);
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      return { from: toIsoDate(start), to: toIsoDate(end) };
    }
    case 'THIS_MONTH': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { from: toIsoDate(start), to: toIsoDate(today) };
    }
    case 'LAST_MONTH': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: toIsoDate(start), to: toIsoDate(end) };
    }
    case 'THIS_QUARTER': {
      const qMonth = Math.floor(today.getMonth() / 3) * 3;
      const start = new Date(today.getFullYear(), qMonth, 1);
      return { from: toIsoDate(start), to: toIsoDate(today) };
    }
    case 'THIS_FY': {
      // Indian Financial Year: Apr 1 – Mar 31
      const fyStartYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
      const start = new Date(fyStartYear, 3, 1);
      return { from: toIsoDate(start), to: toIsoDate(today) };
    }
    case 'LAST_FY': {
      const fyStartYear = today.getMonth() >= 3 ? today.getFullYear() - 1 : today.getFullYear() - 2;
      const start = new Date(fyStartYear, 3, 1);
      const end = new Date(fyStartYear + 1, 2, 31);
      return { from: toIsoDate(start), to: toIsoDate(end) };
    }
    default:
      return {
        from: toIsoDate(new Date(today.getFullYear(), today.getMonth() - 5, 1)),
        to: toIsoDate(today),
      };
  }
}

export function isDateInRange(isoOrDate: string, from: string, to: string): boolean {
  const day = isoOrDate.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function formatPeriodKey(isoDate: string, period: PeriodGranularity): string {
  const day = isoDate.slice(0, 10);
  if (period === 'DAILY') return day;
  if (period === 'MONTHLY') return day.slice(0, 7);
  return day.slice(0, 4);
}

export function getAgingBucket(dueDate: string, refDateStr: string): '0-30' | '31-60' | '61-90' | '90+' {
  const ref = new Date(refDateStr).getTime();
  const due = new Date(dueDate).getTime();
  const days = Math.max(0, Math.floor((ref - due) / 86400000));
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

export function formatCurrency(n: number): string {
  return `₹ ${Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
