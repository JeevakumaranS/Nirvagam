"use client";

import React, { useId, useMemo, useState } from "react";
import { clsx } from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ChartPoint, ExpenseCategoryItem } from "./types";

export interface TrendChartProps {
  title: string;
  data: ChartPoint[];
  accentColor?: "accent" | "warning" | "danger" | "success";
  showComparison?: boolean;
  currentLabel: string;
  previousLabel: string;
  emptyMessage: string;
  formatCurrency: (value: number) => string;
  headerRight?: React.ReactNode;
}

const COLOR_VAR: Record<NonNullable<TrendChartProps["accentColor"]>, string> = {
  accent: "var(--color-accent)",
  warning: "var(--color-warning)",
  danger: "var(--color-danger)",
  success: "var(--color-success)",
};

function formatCompactInr(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10_000_000) return `₹${(val / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `₹${(val / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `₹${(val / 1_000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

interface PointCoord {
  x: number;
  y: number;
}

/**
 * Generates a smooth cubic Bezier SVG path through the given points
 * using Catmull-Rom to Bezier conversion, clamped to prevent overshoot below baseline.
 */
function buildSmoothLinePath(points: PointCoord[], maxY: number): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const tension = 0.2;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = Math.min(maxY, Math.max(0, p1.y + (p2.y - p0.y) * tension));
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = Math.min(maxY, Math.max(0, p2.y - (p3.y - p1.y) * tension));

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}

function buildAreaPath(
  linePath: string,
  points: PointCoord[],
  baselineY: number,
): string {
  if (points.length < 2 || !linePath) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
}

export function TrendChart({
  title,
  data,
  accentColor = "accent",
  showComparison = true,
  currentLabel,
  previousLabel,
  emptyMessage,
  formatCurrency,
  headerRight,
}: TrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, "");

  const hasNonZero = useMemo(
    () =>
      data.some(
        (d) => Math.abs(d.amount) > 0.005 || Math.abs(d.previousAmount) > 0.005,
      ),
    [data],
  );

  const maxVal = useMemo(() => {
    let m = 0;
    for (const d of data) {
      m = Math.max(m, d.amount, showComparison ? d.previousAmount : 0);
    }
    return m > 0 ? m * 1.15 : 100;
  }, [data, showComparison]);

  const totalCurrent = useMemo(
    () => data.reduce((sum, d) => sum + d.amount, 0),
    [data],
  );

  const svgWidth = 560;
  const svgHeight = 190;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const baselineY = padTop + plotH;

  const yTicks = [0, 0.5, 1].map((ratio) => ({
    ratio,
    value: maxVal * ratio,
    y: padTop + plotH - plotH * ratio,
  }));

  const coords = useMemo(() => {
    const count = data.length;
    if (count === 0)
      return { current: [] as PointCoord[], previous: [] as PointCoord[] };

    const getX = (idx: number) =>
      count === 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW;
    const getY = (val: number) =>
      baselineY - (Math.max(0, val) / maxVal) * plotH;

    return {
      current: data.map((d, i) => ({ x: getX(i), y: getY(d.amount) })),
      previous: data.map((d, i) => ({ x: getX(i), y: getY(d.previousAmount) })),
    };
  }, [data, maxVal, padLeft, plotW, baselineY, plotH]);

  const currentLinePath = useMemo(
    () => buildSmoothLinePath(coords.current, baselineY),
    [coords.current, baselineY],
  );
  const currentAreaPath = useMemo(
    () => buildAreaPath(currentLinePath, coords.current, baselineY),
    [currentLinePath, coords.current, baselineY],
  );
  const previousLinePath = useMemo(
    () =>
      showComparison ? buildSmoothLinePath(coords.previous, baselineY) : "",
    [coords.previous, baselineY, showComparison],
  );

  const labelStep =
    data.length > 14 ? Math.ceil(data.length / 7) : data.length > 8 ? 2 : 1;
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;
  const hoveredCoord = hoveredIdx !== null ? coords.current[hoveredIdx] : null;
  const strokeColor = COLOR_VAR[accentColor];

  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface p-4 shadow-subtle">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
            {title}
          </h3>
          <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
            {formatCurrency(totalCurrent)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {headerRight}
          <div className="flex items-center gap-2.5 text-[10px] text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-0.5 w-3 rounded-full"
                style={{ backgroundColor: strokeColor }}
              />
              {currentLabel}
            </span>
            {showComparison && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 border-t border-dashed border-text-tertiary" />
                {previousLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      {!hasNonZero ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-md border border-dashed border-border bg-surface-secondary/50 text-xs text-text-tertiary">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative mt-3">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="h-44 w-full overflow-visible"
            role="img"
            aria-label={title}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient
                id={`area-${gradientId}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
                <stop
                  offset="100%"
                  stopColor={strokeColor}
                  stopOpacity={0.01}
                />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines */}
            {yTicks.map((tick) => (
              <g key={tick.ratio}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={svgWidth - padRight}
                  y2={tick.y}
                  stroke="var(--color-border)"
                  strokeDasharray={tick.ratio === 0 ? undefined : "3 3"}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={tick.y + 3}
                  textAnchor="end"
                  className="fill-text-tertiary font-mono text-[9px]"
                >
                  {formatCompactInr(tick.value)}
                </text>
              </g>
            ))}

            {/* Subtle Area Fill under Current Line */}
            {currentAreaPath && (
              <path d={currentAreaPath} fill={`url(#area-${gradientId})`} />
            )}

            {/* Previous Period Comparison Line */}
            {showComparison &&
              previousLinePath &&
              coords.previous.length > 1 && (
                <path
                  d={previousLinePath}
                  fill="none"
                  stroke="var(--color-text-tertiary)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  opacity={0.55}
                />
              )}

            {/* Current Period Trend Line */}
            {currentLinePath && coords.current.length > 1 && (
              <path
                d={currentLinePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Vertical Crosshair on Hover */}
            {hoveredCoord && (
              <line
                x1={hoveredCoord.x}
                y1={padTop}
                x2={hoveredCoord.x}
                y2={baselineY}
                stroke="var(--color-border)"
                strokeDasharray="3 3"
                strokeWidth={1.2}
              />
            )}

            {/* Data Points & Hover Hit Targets */}
            {data.map((point, idx) => {
              const pt = coords.current[idx];
              const prevPt = coords.previous[idx];
              const isHovered = hoveredIdx === idx;
              const hitW =
                data.length === 1
                  ? plotW
                  : plotW / Math.max(1, data.length - 1);
              const hitX =
                data.length === 1
                  ? padLeft
                  : Math.max(padLeft, pt.x - hitW / 2);

              return (
                <g
                  key={point.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  className="cursor-pointer"
                >
                  {/* Invisible hover hit zone */}
                  <rect
                    x={hitX}
                    y={padTop}
                    width={hitW}
                    height={plotH}
                    fill="transparent"
                  />

                  {/* Previous Period Dot on Hover */}
                  {showComparison && isHovered && prevPt && (
                    <circle
                      cx={prevPt.x}
                      cy={prevPt.y}
                      r={3.2}
                      fill="var(--color-surface)"
                      stroke="var(--color-text-tertiary)"
                      strokeWidth={1.5}
                    />
                  )}

                  {/* Current Period Data Point */}
                  {(data.length <= 16 || isHovered || point.amount > 0) && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isHovered ? 4.8 : data.length > 20 ? 2.2 : 3.2}
                      fill={isHovered ? strokeColor : "var(--color-surface)"}
                      stroke={strokeColor}
                      strokeWidth={isHovered ? 2 : 1.75}
                      className="transition-all duration-100"
                    />
                  )}

                  {/* X Axis Label */}
                  {(idx % labelStep === 0 || idx === data.length - 1) && (
                    <text
                      x={pt.x}
                      y={svgHeight - 6}
                      textAnchor="middle"
                      className={clsx(
                        "font-mono text-[9px]",
                        isHovered
                          ? "fill-text-primary font-semibold"
                          : "fill-text-tertiary",
                      )}
                    >
                      {point.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div className="pointer-events-none absolute right-2 top-1 z-10 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11px] shadow-card">
              <p className="font-mono font-semibold text-text-primary">
                {hovered.label}
              </p>
              <p className="mt-0.5 text-text-secondary">
                {currentLabel}:{" "}
                <span className="font-mono font-semibold text-text-primary">
                  {formatCurrency(hovered.amount)}
                </span>
              </p>
              {showComparison && (
                <p className="text-text-tertiary">
                  {previousLabel}:{" "}
                  <span className="font-mono">
                    {formatCurrency(hovered.previousAmount)}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ExpenseCategoryBreakdown({
  title,
  categories,
  emptyMessage,
  formatCurrency,
}: {
  title: string;
  categories: ExpenseCategoryItem[];
  emptyMessage: string;
  formatCurrency: (value: number) => string;
}) {
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(categories.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleCategories = categories.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface p-4 shadow-subtle">
      <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
        {title}
      </h3>
      {categories.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-md border border-dashed border-border bg-surface-secondary/50 text-xs text-text-tertiary">
          {emptyMessage}
        </div>
      ) : (
        <>
          <div className="mt-3 flex-1 space-y-2.5">
            {visibleCategories.map((item) => (
              <div key={item.category} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-text-primary">
                    {item.category}
                  </span>
                  <span className="shrink-0 font-mono text-text-secondary">
                    {formatCurrency(item.amount)}{" "}
                    <span className="text-[10px] text-text-tertiary">
                      ({item.percentage}%)
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                  <div
                    className="h-full rounded-full bg-danger/80 transition-all duration-base"
                    style={{
                      width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          {categories.length > 0 && (
            <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
              <span className="text-[11px] text-text-secondary">
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous expense category page"
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                  disabled={currentPage <= 1}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-secondary hover:bg-surface-secondary hover:text-text-primary disabled:pointer-events-none disabled:!opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next expense category page"
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  disabled={currentPage >= totalPages}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-secondary hover:bg-surface-secondary hover:text-text-primary disabled:pointer-events-none disabled:!opacity-100"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
