'use client';

import React from 'react';
import { clsx } from 'clsx';
import { Inbox } from 'lucide-react';
import { Button } from './button';
import { DataTablePagination } from './DataTablePagination';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  headerClassName?: string;
  cellClassName?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  loading?: boolean;
  skeletonRows?: number;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyAction?: {
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
  };
  renderMobileCard?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
    pageSizeOptions?: number[];
  };
  zebra?: boolean;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  loading = false,
  skeletonRows = 6,
  emptyTitle = 'No records found',
  emptyMessage = 'Try adjusting your filters or create a new record.',
  emptyAction,
  renderMobileCard,
  onRowClick,
  pagination,
  zebra = true,
  className,
}: DataTableProps<T>) {
  return (
    <div className={clsx('space-y-4', className)}>
      {/* Desktop Table */}
      <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-border bg-surface shadow-card">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-surface-secondary/95 backdrop-blur border-b border-border">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={clsx(
                    'h-12 px-4 text-xs font-medium uppercase tracking-section text-text-tertiary whitespace-nowrap',
                    col.align === 'right' || col.numeric
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left',
                    col.headerClassName,
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-border bg-surface">
            {loading ? (
              Array.from({ length: skeletonRows }).map((_, i) => (
                <tr key={`skeleton-${i}`} className="h-14">
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3.5">
                      <div className="h-4 w-full max-w-[140px] rounded bg-surface-secondary animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-14 text-center">
                  <div className="mx-auto max-w-sm flex flex-col items-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-surface-secondary flex items-center justify-center text-text-tertiary">
                      <Inbox className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="font-heading text-lg font-semibold text-text-primary">
                        {emptyTitle}
                      </p>
                      <p className="text-sm text-text-secondary">{emptyMessage}</p>
                    </div>
                    {emptyAction && (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={emptyAction.onClick}
                        icon={emptyAction.icon}
                        className="mt-1 min-h-[2.75rem]"
                      >
                        {emptyAction.label}
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              data.map((row, rowIdx) => (
                <tr
                  key={keyExtractor(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={clsx(
                    'min-h-[3.5rem] transition-colors duration-fast',
                    zebra && rowIdx % 2 === 1 && 'bg-surface-secondary/35',
                    onRowClick && 'cursor-pointer',
                    'hover:bg-accent-subtle/60',
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={clsx(
                        'px-4 py-3.5 text-md text-text-primary align-middle',
                        (col.align === 'right' || col.numeric) &&
                          'text-right tabular-nums',
                        col.align === 'center' && 'text-center',
                        col.cellClassName,
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Tablet & Mobile Stacked Cards */}
      <div className="md:hidden space-y-3">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={`mob-skel-${i}`}
              className="rounded-xl border border-border bg-surface p-4 shadow-card space-y-3"
            >
              <div className="h-5 w-1/2 rounded bg-surface-secondary animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-surface-secondary animate-pulse" />
              <div className="h-4 w-1/3 rounded bg-surface-secondary animate-pulse" />
            </div>
          ))
        ) : data.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center shadow-card space-y-3">
            <div className="mx-auto h-12 w-12 rounded-full bg-surface-secondary flex items-center justify-center text-text-tertiary">
              <Inbox className="w-6 h-6" />
            </div>
            <p className="font-heading text-lg font-semibold text-text-primary">
              {emptyTitle}
            </p>
            <p className="text-sm text-text-secondary">{emptyMessage}</p>
            {emptyAction && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={emptyAction.onClick}
                icon={emptyAction.icon}
                className="min-h-[2.75rem]"
              >
                {emptyAction.label}
              </Button>
            )}
          </div>
        ) : (
          data.map((row) =>
            renderMobileCard ? (
              <div key={keyExtractor(row)}>{renderMobileCard(row)}</div>
            ) : (
              <div
                key={keyExtractor(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className="rounded-xl border border-border bg-surface p-4 shadow-card space-y-2"
              >
                {columns.map((col) => (
                  <div key={col.key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-text-secondary">{col.header}</span>
                    <span className={clsx('text-text-primary', col.numeric && 'tabular-nums font-medium')}>
                      {col.render(row)}
                    </span>
                  </div>
                ))}
              </div>
            ),
          )
        )}
      </div>

      {/* Pagination Footer */}
      {pagination && (
        <DataTablePagination
          currentPage={pagination.page}
          pageSize={pagination.pageSize}
          totalRecords={pagination.total}
          onPageChange={pagination.onPageChange}
          onPageSizeChange={pagination.onPageSizeChange}
          pageSizeOptions={pagination.pageSizeOptions}
        />
      )}
    </div>
  );
}
