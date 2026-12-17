'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown } from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '@/lib/auth-context';
import { useBranchScope } from '@/lib/branch-context';

const BRANCH_DOT_COLORS = [
  'bg-emerald-500',
  'bg-sky-500',
  'bg-amber-500',
  'bg-violet-500',
  'bg-rose-500',
];

export function BranchScopeSelector() {
  const { user, loading: authLoading } = useAuth();
  const {
    isHeadOffice,
    branches,
    selectedBranchId,
    scopeLabel,
    setSelectedBranchId,
  } = useBranchScope();

  const [open, setOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  // Do not render until auth state is known, and render ONLY for Head Office users.
  const canShow = !authLoading && Boolean(user) && isHeadOffice;

  const options = useMemo(
    () => [
      {
        id: 'ALL',
        name: 'All Branches',
        hint: 'Consolidated',
        dotClass: '',
      },
      ...branches.map((b, idx) => ({
        id: b.id,
        name: b.name,
        hint: b.code,
        dotClass: BRANCH_DOT_COLORS[idx % BRANCH_DOT_COLORS.length],
      })),
    ],
    [branches],
  );

  const selectedOption = useMemo(
    () => options.find((o) => o.id === selectedBranchId) || options[0],
    [options, selectedBranchId],
  );

  useEffect(() => {
    if (!open) return;
    const currentIdx = options.findIndex((o) => o.id === selectedBranchId);
    setHighlightedIdx(currentIdx >= 0 ? currentIdx : 0);

    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, options, selectedBranchId]);

  if (!canShow) {
    return null;
  }

  const isFiltered = selectedBranchId !== 'ALL';

  const handleSelect = (id: string) => {
    setSelectedBranchId(id);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = options[highlightedIdx];
      if (target) handleSelect(target.id);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={`Branch scope: ${scopeLabel}`}
        onClick={() => setOpen((prev) => !prev)}
        className={clsx(
          'inline-flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-3 text-xs shadow-sm transition-all duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1',
          isFiltered
            ? 'border-accent/40 bg-accent/10 hover:border-accent/60 hover:bg-accent/15'
            : 'border-border bg-surface hover:border-text-tertiary/50 hover:bg-surface-secondary/70',
        )}
      >
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/12 text-accent"
        >
          <Building2 className="h-3.5 w-3.5" />
        </span>

        <span className="flex min-w-0 items-center gap-1.5">
          <span className="hidden text-[11px] font-normal text-text-tertiary md:inline">
            Viewing
          </span>
          {isFiltered && selectedOption?.dotClass && (
            <span
              aria-hidden="true"
              className={clsx('h-2 w-2 shrink-0 rounded-full', selectedOption.dotClass)}
            />
          )}
          <span className="max-w-[120px] truncate font-semibold text-text-primary sm:max-w-[160px]">
            {scopeLabel}
          </span>
        </span>

        <ChevronDown
          aria-hidden="true"
          className={clsx(
            'h-3.5 w-3.5 shrink-0 text-text-secondary transition-transform duration-150',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Select branch scope"
          className="absolute right-0 top-full z-50 mt-1.5 min-w-[240px] w-max max-w-[300px] rounded-xl border border-border bg-surface p-1.5 shadow-lg"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.id === selectedBranchId;
            const isHighlighted = idx === highlightedIdx;
            return (
              <React.Fragment key={opt.id}>
                {idx === 1 && <div className="my-1 border-t border-border/80" role="separator" />}
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onClick={() => handleSelect(opt.id)}
                  className={clsx(
                    'flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                    isHighlighted
                      ? 'bg-surface-secondary text-text-primary'
                      : 'text-text-secondary hover:bg-surface-secondary/70 hover:text-text-primary',
                    isSelected && 'font-semibold text-text-primary',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {opt.dotClass ? (
                      <span
                        aria-hidden="true"
                        className={clsx('h-2 w-2 shrink-0 rounded-full', opt.dotClass)}
                      />
                    ) : (
                      <Building2
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-accent"
                      />
                    )}
                    <span className="truncate">{opt.name}</span>
                    {opt.id !== 'ALL' && opt.hint && (
                      <span className="shrink-0 font-mono text-[11px] font-normal text-text-tertiary">
                        · {opt.hint}
                      </span>
                    )}
                  </span>

                  <span className="flex shrink-0 items-center gap-1.5">
                    {opt.id === 'ALL' && (
                      <span className="text-[11px] font-normal text-text-tertiary">
                        Consolidated
                      </span>
                    )}
                    {isSelected && <Check className="h-3.5 w-3.5 text-accent" />}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
