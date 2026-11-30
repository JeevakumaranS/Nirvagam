'use client';

import React from 'react';
import { ChartDataPoint } from '@/services/reports/types';
import { formatCurrency } from '@/services/reports/date-utils';

interface ChartWidgetProps {
  title: string;
  type: 'bar' | 'line' | 'pie';
  data: ChartDataPoint[];
}

const PIE_COLORS = ['#007aff', '#34c759', '#ff9f0a', '#ff3b30', '#af52de', '#5ac8fa'];

export function ChartWidget({ title, type, data }: ChartWidgetProps) {
  if (!data || data.length === 0) return null;

  const maxVal = Math.max(1, ...data.map((d) => Math.abs(d.value)));

  if (type === 'pie') {
    const total = data.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;
    let cumulative = 0;
    const gradientParts = data.map((d, idx) => {
      const start = (cumulative / total) * 100;
      cumulative += Math.max(0, d.value);
      const end = (cumulative / total) * 100;
      const color = d.color || PIE_COLORS[idx % PIE_COLORS.length];
      return `${color} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
    });

    return (
      <div className="p-4 rounded-xl border border-border bg-surface shadow-subtle">
        <h3 className="text-xs font-semibold text-text-primary mb-3">{title}</h3>
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div
            className="w-36 h-36 rounded-full shrink-0 border border-border"
            style={{ background: `conic-gradient(${gradientParts.join(', ')})` }}
            aria-label={title}
          />
          <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {data.map((d, idx) => {
              const color = d.color || PIE_COLORS[idx % PIE_COLORS.length];
              const pct = ((Math.max(0, d.value) / total) * 100).toFixed(1);
              return (
                <div key={d.label} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-surface-secondary/50">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span className="truncate text-text-primary font-medium">{d.label}</span>
                  </div>
                  <span className="font-mono text-text-secondary shrink-0">
                    {formatCurrency(d.value)} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (type === 'line') {
    const w = 640;
    const h = 160;
    const padX = 24;
    const padY = 16;
    const points = data.map((d, i) => {
      const x = data.length === 1 ? w / 2 : padX + (i / (data.length - 1)) * (w - padX * 2);
      const y = h - padY - (Math.max(0, d.value) / maxVal) * (h - padY * 2);
      return { x, y, ...d };
    });
    const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

    return (
      <div className="p-4 rounded-xl border border-border bg-surface shadow-subtle">
        <h3 className="text-xs font-semibold text-text-primary mb-2">{title}</h3>
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-40 min-w-[360px]">
            <polyline
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyline}
            />
            {points.map((p) => (
              <g key={p.label}>
                <circle cx={p.x} cy={p.y} r="4" fill="var(--color-accent)" />
                <title>{`${p.label}: ${formatCurrency(p.value)}`}</title>
              </g>
            ))}
          </svg>
        </div>
        <div className="flex justify-between text-[10px] font-mono text-text-tertiary mt-1 px-2">
          <span>{data[0]?.label}</span>
          <span>{data[Math.floor(data.length / 2)]?.label}</span>
          <span>{data[data.length - 1]?.label}</span>
        </div>
      </div>
    );
  }

  // Bar chart
  return (
    <div className="p-4 rounded-xl border border-border bg-surface shadow-subtle">
      <h3 className="text-xs font-semibold text-text-primary mb-3">{title}</h3>
      <div className="space-y-2">
        {data.map((d) => {
          const pct = Math.max(2, (Math.max(0, d.value) / maxVal) * 100);
          return (
            <div key={d.label} className="grid grid-cols-12 items-center gap-2 text-xs">
              <div className="col-span-4 sm:col-span-3 truncate font-medium text-text-secondary" title={d.label}>
                {d.label}
              </div>
              <div className="col-span-5 sm:col-span-6 h-5 rounded-md bg-surface-secondary overflow-hidden">
                <div
                  className="h-full rounded-md bg-accent transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="col-span-3 text-right font-mono font-semibold text-text-primary">
                {formatCurrency(d.value)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
