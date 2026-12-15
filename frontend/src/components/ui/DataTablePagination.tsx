'use client';

import React from 'react';
import { Button } from './button';

export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export interface DataTablePaginationProps {
  currentPage: number;
  pageSize: number;
  totalRecords: number;
  totalPages?: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  pageSizeOptions?: number[];
  recordLabel?: string;
  showPageNumbers?: boolean;
  compact?: boolean;
  className?: string;
}

function getVisiblePages(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages: Array<number | 'ellipsis'> = [1];
  if (currentPage > 3) pages.push('ellipsis');
  for (
    let page = Math.max(2, currentPage - 1);
    page <= Math.min(totalPages - 1, currentPage + 1);
    page += 1
  ) {
    pages.push(page);
  }
  if (currentPage < totalPages - 2) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function DataTablePagination({
  currentPage,
  pageSize,
  totalRecords,
  totalPages: providedTotalPages,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  recordLabel = 'records',
  showPageNumbers = false,
  compact = false,
  className = '',
}: DataTablePaginationProps) {
  const totalPages = Math.max(
    1,
    providedTotalPages ?? Math.ceil(totalRecords / pageSize),
  );
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pages = showPageNumbers ? getVisiblePages(safePage, totalPages) : [];

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border bg-surface text-sm text-text-secondary ${
        compact ? 'px-2 py-2' : 'px-4 py-3'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="tabular-nums">
          Page <span className="font-medium text-text-primary">{safePage}</span> of{' '}
          <span className="font-medium text-text-primary">{totalPages}</span>
          <span className="mx-1.5">·</span>
          <span className="font-medium text-text-primary">{totalRecords}</span> total{' '}
          {recordLabel}
        </span>
        <label className="inline-flex items-center gap-2 whitespace-nowrap">
          <span className="sr-only">Rows per page</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(event) => {
              const nextPageSize = Number(event.target.value);
              if (nextPageSize === pageSize) return;
              onPageChange(1);
              onPageSizeChange(nextPageSize);
            }}
            className="h-9 rounded-lg border border-border bg-surface px-2.5 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {pageSizeOptions.map((option) => (
              <option key={option} value={option}>
                {option} / page
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Previous
        </Button>
        {pages.map((page, index) =>
          page === 'ellipsis' ? (
            <span key={`ellipsis-${index}`} className="px-1.5" aria-hidden="true">
              …
            </span>
          ) : (
            <Button
              key={page}
              type="button"
              variant={page === safePage ? 'primary' : 'ghost'}
              size="sm"
              aria-label={`Page ${page}`}
              aria-current={page === safePage ? 'page' : undefined}
              onClick={() => onPageChange(page)}
              className="min-w-9 px-2"
            >
              {page}
            </Button>
          ),
        )}
        <span className="sr-only" aria-live="polite">
          Page {safePage} of {totalPages}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </Button>
      </nav>
    </div>
  );
}
