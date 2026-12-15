'use client';

import React, { useState } from 'react';
import { ChartDataPoint } from '@/services/reports/types';
import { formatCurrency } from '@/services/reports/date-utils';

interface ChartWidgetProps {
  title: string;
  type: 'bar' | 'line' | 'pie';
  data: ChartDataPoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
}

const CHART_COLORS = [
  '#2563eb', // Blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#06b6d4', // Cyan
  '#ef4444', // Rose
  '#ec4899', // Pink
  '#64748b', // Slate
];

export function ChartWidget({
  title,
  type,
  data,
  primaryLabel,
  secondaryLabel,
}: ChartWidgetProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) return null;

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) =>
      d.secondaryValue === undefined
        ? [Math.abs(d.value)]
        : [Math.abs(d.value), Math.abs(d.secondaryValue)],
    ),
  );

  if (type === 'pie') {
    const sorted = [...data].sort((a, b) => Math.max(0, b.value) - Math.max(0, a.value));
    const total = sorted.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;

    const size = 180;
    const center = size / 2;
    const radius = 64;
    const strokeWidth = 24;
    const circumference = 2 * Math.PI * radius;
    const gap = sorted.length > 1 ? 3 : 0;

    let offset = 0;
    const slices = sorted.map((d, idx) => {
      const val = Math.max(0, d.value);
      const fraction = val / total;
      const rawLength = fraction * circumference;
      const dashLength = Math.max(0, rawLength - gap);
      const dashOffset = -offset;
      offset += rawLength;
      return {
        label: (d.label || '').trim() || 'Uncategorized',
        value: val,
        pct: (fraction * 100).toFixed(1),
        color: d.color || CHART_COLORS[idx % CHART_COLORS.length],
        dashArray: `${dashLength} ${circumference - dashLength}`,
        dashOffset,
      };
    });

    const activeSlice = hoveredIdx !== null ? slices[hoveredIdx] : null;

    return (
      <div className="p-5 rounded-xl border border-border bg-surface shadow-subtle">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
          <span className="text-xs text-text-tertiary">
            {slices.length} {slices.length === 1 ? 'category' : 'categories'}
          </span>
        </div>

        <div className="flex flex-col md:flex-row items-center gap-6 md:gap-8">
          {/* Interactive SVG Donut Chart */}
          <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
            <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="currentColor"
                className="text-surface-secondary"
                strokeWidth={strokeWidth}
              />
              {slices.map((s, idx) => {
                const isHovered = hoveredIdx === idx;
                const dimmed = hoveredIdx !== null && !isHovered;
                return (
                  <circle
                    key={`${s.label}-${idx}`}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={s.dashArray}
                    strokeDashoffset={s.dashOffset}
                    className="cursor-pointer transition-all duration-200"
                    style={{ opacity: dimmed ? 0.35 : 1 }}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <title>{`${s.label}: ${formatCurrency(s.value)} (${s.pct}%)`}</title>
                  </circle>
                );
              })}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <span className="text-[10px] font-medium uppercase tracking-wider text-text-tertiary truncate max-w-[92px]">
                {activeSlice ? activeSlice.label : 'Total Value'}
              </span>
              <span className="text-xs font-bold tabular-nums text-text-primary mt-0.5 leading-tight">
                {formatCurrency(activeSlice ? activeSlice.value : total)}
              </span>
              {activeSlice && (
                <span className="text-[10px] font-semibold text-accent mt-0.5">
                  {activeSlice.pct}%
                </span>
              )}
            </div>
          </div>

          {/* Ranked Legend */}
          <div className="flex-1 w-full space-y-2">
            {slices.map((s, idx) => {
              const isHovered = hoveredIdx === idx;
              return (
                <div
                  key={`${s.label}-${idx}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border text-xs transition-colors cursor-default ${
                    isHovered
                      ? 'border-accent/50 bg-accent/5'
                      : 'border-border/70 bg-surface-secondary/35 hover:bg-surface-secondary/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate font-medium text-text-primary" title={s.label}>
                      {s.label}
                    </span>
                  </div>

                  <div className="hidden sm:block w-24 h-1.5 rounded-full bg-surface-secondary overflow-hidden shrink-0">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(4, Number(s.pct))}%`,
                        backgroundColor: s.color,
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-semibold tabular-nums text-text-primary">
                      {formatCurrency(s.value)}
                    </span>
                    <span className="w-12 text-right font-mono text-[11px] font-semibold tabular-nums text-text-secondary">
                      {s.pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (type === 'line') {
    const w = 680;
    const h = 180;
    const padX = 28;
    const padY = 18;
    const hasSecondarySeries = data.some((d) => d.secondaryValue !== undefined);
    const primaryPoints = data.map((d, i) => {
      const x = data.length === 1 ? w / 2 : padX + (i / (data.length - 1)) * (w - padX * 2);
      const y = h - padY - (Math.max(0, d.value) / maxVal) * (h - padY * 2);
      return { x, y, ...d };
    });
    const secondaryPoints = data.map((d, i) => {
      const x = data.length === 1 ? w / 2 : padX + (i / (data.length - 1)) * (w - padX * 2);
      const y = h - padY - (Math.max(0, d.secondaryValue || 0) / maxVal) * (h - padY * 2);
      return { x, y, ...d };
    });
    const primaryPolyline = primaryPoints.map((p) => `${p.x},${p.y}`).join(' ');
    const secondaryPolyline = secondaryPoints.map((p) => `${p.x},${p.y}`).join(' ');
    const areaPath =
      primaryPoints.length > 0
        ? `M ${primaryPoints[0].x},${h - padY} L ${primaryPoints.map((p) => `${p.x},${p.y}`).join(' L ')} L ${primaryPoints[primaryPoints.length - 1].x},${h - padY} Z`
        : '';

    return (
      <div className="p-5 rounded-xl border border-border bg-surface shadow-subtle">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
          <span className="text-xs font-mono text-text-tertiary">Peak: {formatCurrency(maxVal)}</span>
        </div>
        {hasSecondarySeries && (
          <div className="mb-2 flex gap-4 text-[11px] text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent" />
              {primaryLabel || 'Income'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              {secondaryLabel || 'Expenses'}
            </span>
          </div>
        )}
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 min-w-[360px]">
            <defs>
              <linearGradient id="reportLineFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.18" />
                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((ratio) => {
              const y = h - padY - ratio * (h - padY * 2);
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={w - padX}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-border"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              );
            })}
            {areaPath && <path d={areaPath} fill="url(#reportLineFill)" />}
            <polyline
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={primaryPolyline}
            />
            {hasSecondarySeries && (
              <polyline
                fill="none"
                stroke="#f43f5e"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={secondaryPolyline}
              />
            )}
            {primaryPoints.map((p) => (
              <g key={`primary-${p.label}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4"
                  fill="var(--color-surface)"
                  stroke="var(--color-accent)"
                  strokeWidth="2.5"
                />
                <title>{`${p.label} ${primaryLabel || 'Value'}: ${formatCurrency(p.value)}`}</title>
              </g>
            ))}
            {hasSecondarySeries && secondaryPoints.map((p) => (
              <g key={`secondary-${p.label}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4"
                  fill="var(--color-surface)"
                  stroke="#f43f5e"
                  strokeWidth="2.5"
                />
                <title>{`${p.label} ${secondaryLabel || 'Comparison'}: ${formatCurrency(p.secondaryValue || 0)}`}</title>
              </g>
            ))}
          </svg>
        </div>
        <div className="flex justify-between text-[11px] font-mono text-text-tertiary mt-1 px-2">
          <span>{data[0]?.label}</span>
          {data.length > 2 && <span>{data[Math.floor(data.length / 2)]?.label}</span>}
          <span>{data[data.length - 1]?.label}</span>
        </div>
      </div>
    );
  }

  // Sleek Horizontal Bar Chart
  return (
    <div className="p-5 rounded-xl border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        <span className="text-xs text-text-tertiary">{data.length} items</span>
      </div>
      <div className="space-y-3">
        {data.map((d, idx) => {
          const pct = Math.max(2, (Math.max(0, d.value) / maxVal) * 100);
          const color = d.color || CHART_COLORS[idx % CHART_COLORS.length];
          return (
            <div key={`${d.label}-${idx}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-text-primary" title={d.label}>
                  {d.label}
                </span>
                <span className="font-mono font-semibold tabular-nums text-text-primary shrink-0">
                  {formatCurrency(d.value)}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-surface-secondary overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
