'use client';

import React, { useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { ChartPoint } from './types';

export interface FinancialPerformanceChartProps {
  salesTrend: ChartPoint[];
  purchaseTrend: ChartPoint[];
  expenseTrend: ChartPoint[];
  formatCurrency: (value: number) => string;
  emptyMessage: string;
  headerRight?: React.ReactNode;
}

interface SeriesConfig {
  key: 'sales' | 'purchases' | 'expenses';
  label: string;
  color: string;
  dotClass: string;
}

const SERIES: SeriesConfig[] = [
  { key: 'sales', label: 'Sales', color: '#2563eb', dotClass: 'bg-blue-600' },
  { key: 'purchases', label: 'Purchases', color: '#d97706', dotClass: 'bg-amber-600' },
  { key: 'expenses', label: 'Expenses', color: '#dc2626', dotClass: 'bg-red-600' },
];

function formatCompactInr(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10_000_000) return `₹${(val / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `₹${(val / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `₹${(val / 1_000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

interface Coord {
  x: number;
  y: number;
}

function buildSmoothPath(points: Coord[], baselineY: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const tension = 0.2;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = Math.min(baselineY, Math.max(0, p1.y + (p2.y - p0.y) * tension));
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = Math.min(baselineY, Math.max(0, p2.y - (p3.y - p1.y) * tension));
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function FinancialPerformanceChart({
  salesTrend,
  purchaseTrend,
  expenseTrend,
  formatCurrency,
  emptyMessage,
  headerRight,
}: FinancialPerformanceChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesConfig['key'], boolean>>({
    sales: true,
    purchases: true,
    expenses: true,
  });

  const merged = useMemo(() => {
    const len = Math.max(salesTrend.length, purchaseTrend.length, expenseTrend.length);
    const rows: Array<{
      key: string;
      label: string;
      sales: number;
      purchases: number;
      expenses: number;
    }> = [];
    for (let i = 0; i < len; i++) {
      const s = salesTrend[i];
      const p = purchaseTrend[i];
      const e = expenseTrend[i];
      rows.push({
        key: s?.key || p?.key || e?.key || String(i),
        label: s?.label || p?.label || e?.label || '',
        sales: Number(s?.amount || 0),
        purchases: Number(p?.amount || 0),
        expenses: Number(e?.amount || 0),
      });
    }
    return rows;
  }, [salesTrend, purchaseTrend, expenseTrend]);

  const totals = useMemo(() => {
    return merged.reduce(
      (acc, r) => ({
        sales: acc.sales + r.sales,
        purchases: acc.purchases + r.purchases,
        expenses: acc.expenses + r.expenses,
      }),
      { sales: 0, purchases: 0, expenses: 0 },
    );
  }, [merged]);

  const hasNonZero = useMemo(
    () =>
      merged.some(
        (d) =>
          (visibleSeries.sales && Math.abs(d.sales) > 0.005) ||
          (visibleSeries.purchases && Math.abs(d.purchases) > 0.005) ||
          (visibleSeries.expenses && Math.abs(d.expenses) > 0.005),
      ),
    [merged, visibleSeries],
  );

  const maxVal = useMemo(() => {
    let m = 0;
    for (const d of merged) {
      if (visibleSeries.sales) m = Math.max(m, d.sales);
      if (visibleSeries.purchases) m = Math.max(m, d.purchases);
      if (visibleSeries.expenses) m = Math.max(m, d.expenses);
    }
    return m > 0 ? m * 1.15 : 100;
  }, [merged, visibleSeries]);

  const svgWidth = 820;
  const svgHeight = 230;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 28;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const baselineY = padTop + plotH;

  const yTicks = [0, 0.5, 1].map((ratio) => ({
    ratio,
    value: maxVal * ratio,
    y: padTop + plotH - plotH * ratio,
  }));

  const coords = useMemo(() => {
    const count = merged.length;
    if (count === 0) {
      return { sales: [] as Coord[], purchases: [] as Coord[], expenses: [] as Coord[] };
    }
    const getX = (idx: number) =>
      count === 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW;
    const getY = (val: number) =>
      baselineY - (Math.max(0, val) / maxVal) * plotH;

    return {
      sales: merged.map((d, i) => ({ x: getX(i), y: getY(d.sales) })),
      purchases: merged.map((d, i) => ({ x: getX(i), y: getY(d.purchases) })),
      expenses: merged.map((d, i) => ({ x: getX(i), y: getY(d.expenses) })),
    };
  }, [merged, maxVal, padLeft, plotW, baselineY, plotH]);

  const paths = useMemo(
    () => ({
      sales: buildSmoothPath(coords.sales, baselineY),
      purchases: buildSmoothPath(coords.purchases, baselineY),
      expenses: buildSmoothPath(coords.expenses, baselineY),
    }),
    [coords, baselineY],
  );

  const labelStep =
    merged.length > 14 ? Math.ceil(merged.length / 8) : merged.length > 8 ? 2 : 1;
  const hovered = hoveredIdx !== null ? merged[hoveredIdx] : null;
  const hoveredX = hoveredIdx !== null ? coords.sales[hoveredIdx]?.x : undefined;

  const toggleSeries = (key: SeriesConfig['key']) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.sales && !next.purchases && !next.expenses) return prev;
      return next;
    });
  };

  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-subtle">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">Financial Performance</h3>
          <p className="mt-0.5 text-xs text-text-secondary">
            Sales, purchases, and operating expenses across the selected period
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SERIES.map((s) => {
            const active = visibleSeries[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSeries(s.key)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-border bg-surface-secondary/60 text-text-primary'
                    : 'border-border/50 bg-transparent text-text-tertiary opacity-60',
                )}
              >
                <span className={clsx('h-2 w-2 rounded-full', s.dotClass)} />
                <span>{s.label}:</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatCurrency(totals[s.key])}
                </span>
              </button>
            );
          })}
          {headerRight}
        </div>
      </div>

      {!hasNonZero ? (
        <div className="mt-4 flex h-48 items-center justify-center rounded-lg border border-dashed border-border bg-surface-secondary/30 text-xs text-text-tertiary">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative mt-4">
          {hovered && hoveredX !== undefined && (
            <div
              className="pointer-events-none absolute top-1 z-10 min-w-[168px] -translate-x-1/2 rounded-lg border border-border bg-surface px-3 py-2 text-[11px] shadow-card"
              style={{
                left: `${Math.min(84, Math.max(16, (hoveredX / svgWidth) * 100))}%`,
              }}
            >
              <div className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
                {hovered.label}
              </div>
              {SERIES.filter((s) => visibleSeries[s.key]).map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-3 py-0.5">
                  <span className="inline-flex items-center gap-1.5 text-text-secondary">
                    <span className={clsx('h-2 w-2 rounded-full', s.dotClass)} />
                    {s.label}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-text-primary">
                    {formatCurrency(hovered[s.key])}
                  </span>
                </div>
              ))}
            </div>
          )}

          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="h-56 w-full overflow-visible"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {yTicks.map((tick) => (
              <g key={tick.ratio}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={svgWidth - padRight}
                  y2={tick.y}
                  stroke="currentColor"
                  className="text-border"
                  strokeDasharray={tick.ratio === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 3}
                  textAnchor="end"
                  className="fill-text-tertiary font-mono text-[10px]"
                >
                  {formatCompactInr(tick.value)}
                </text>
              </g>
            ))}

            {hoveredX !== undefined && (
              <line
                x1={hoveredX}
                y1={padTop}
                x2={hoveredX}
                y2={baselineY}
                stroke="currentColor"
                className="text-border"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            )}

            {SERIES.map((s) =>
              visibleSeries[s.key] && paths[s.key] ? (
                <path
                  key={s.key}
                  d={paths[s.key]}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null,
            )}

            {hoveredIdx !== null &&
              SERIES.map((s) => {
                if (!visibleSeries[s.key]) return null;
                const pt = coords[s.key][hoveredIdx];
                if (!pt) return null;
                return (
                  <circle
                    key={s.key}
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    fill="var(--color-surface)"
                    stroke={s.color}
                    strokeWidth="2.5"
                  />
                );
              })}

            {merged.map((d, i) => {
              const x = coords.sales[i]?.x ?? padLeft;
              const colW = merged.length > 1 ? plotW / (merged.length - 1) : plotW;
              return (
                <g key={d.key}>
                  {(i % labelStep === 0 || i === merged.length - 1) && (
                    <text
                      x={x}
                      y={svgHeight - 6}
                      textAnchor="middle"
                      className="fill-text-tertiary font-mono text-[10px]"
                    >
                      {d.label}
                    </text>
                  )}
                  <rect
                    x={Math.max(padLeft, x - colW / 2)}
                    y={padTop}
                    width={colW}
                    height={plotH}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredIdx(i)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
}
