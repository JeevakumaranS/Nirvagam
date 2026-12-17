'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, ChevronDown, Plus, Search } from 'lucide-react';
import { FieldLabel } from './field-label';

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
  group?: string;
  disabled?: boolean;
}

export interface SearchableSelectProps {
  label?: string;
  error?: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  onSearchChange?: (query: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  allowCustom?: boolean;
  customLabelPrefix?: string;
  footerAction?: { label: string; onClick: () => void };
  disabled?: boolean;
  required?: boolean;
  className?: string;
  searchInputClassName?: string;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
  onBlur?: React.FocusEventHandler<HTMLButtonElement>;
}

export function SearchableSelect({
  label,
  error,
  hint,
  value,
  onChange,
  onSearchChange,
  options,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  emptyMessage = 'No matching options',
  allowCustom = false,
  customLabelPrefix = 'Others',
  footerAction,
  disabled = false,
  required = false,
  className,
  searchInputClassName,
  id,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  onBlur,
}: SearchableSelectProps) {
  const autoId = useId();
  const selectId = id || (label ? `${label.toLowerCase().replace(/\s+/g, '-')}-${autoId}` : autoId);
  const menuId = `searchable-select-menu-${autoId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; openUp: boolean } | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = !q
      ? options
      : options.filter((opt) => {
          const hay = `${opt.label} ${opt.sublabel || ''} ${opt.keywords || ''} ${opt.group || ''}`.toLowerCase();
          return hay.includes(q);
        });

    // Preserve first-seen group order so keyboard navigation matches grouped visual order
    const groupOrder: string[] = [];
    const byGroup = new Map<string, SearchableSelectOption[]>();
    for (const opt of matched) {
      const g = opt.group || '';
      if (!byGroup.has(g)) {
        byGroup.set(g, []);
        groupOrder.push(g);
      }
      byGroup.get(g)!.push(opt);
    }
    return groupOrder.flatMap((g) => byGroup.get(g)!);
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dropdownHeight = 260;
    const openUp =
      window.innerHeight - rect.bottom < dropdownHeight && rect.top > dropdownHeight;
    const width = Math.max(rect.width, 180);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    setPos({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width,
      openUp,
    });
  };

  const queryRef = useRef(query);
  queryRef.current = query;
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;

  useEffect(() => {
    if (!open) return;
    updatePosition();
    setQuery('');
    setHighlighted(0);
    const focusTimer = setTimeout(() => searchInputRef.current?.focus(), 0);
    const onScrollOrResize = () => updatePosition();
    const onOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target)) return;
      const menu = document.getElementById(menuId);
      if (menu?.contains(target)) return;
      const trimmed = queryRef.current.trim();
      if (allowCustom && trimmed && filteredRef.current.length === 0) {
        onChange(trimmed);
      }
      setOpen(false);
    };
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('mousedown', onOutsideClick);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('mousedown', onOutsideClick);
    };
  }, [open, menuId, allowCustom]);

  const choose = (opt: SearchableSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[highlighted];
      if (target) {
        choose(target);
      } else if (allowCustom && query.trim()) {
        onChange(query.trim());
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  return (
    <div className="w-full flex flex-col gap-1 text-left">
      {label && (
        <FieldLabel
          htmlFor={selectId}
          label={label}
          className="text-xs font-medium text-text-secondary select-none tracking-tight"
        />
      )}
      <div className="relative">
        <button
          id={selectId}
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel || label || placeholder}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          aria-required={ariaRequired}
          onBlur={onBlur}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          onKeyDown={handleKeyDown}
          className={clsx(
            'w-full min-h-[2.75rem] h-11 pl-3 pr-8 text-md bg-surface text-left rounded-lg border border-border flex items-center justify-between gap-1.5',
            'transition-all duration-fast ease-standard',
            'focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/35',
            'disabled:opacity-50 disabled:bg-surface-secondary disabled:cursor-not-allowed',
            error && 'border-danger focus:border-danger focus:ring-danger/30',
            className,
          )}
        >
          <span
            title={
              selectedOption
                ? selectedOption.label
                : allowCustom && value
                  ? `${customLabelPrefix}: ${value}`
                  : placeholder
            }
            className={clsx(
              'truncate',
              selectedOption || (allowCustom && value)
                ? 'text-text-primary'
                : 'text-text-tertiary',
            )}
          >
            {selectedOption
              ? selectedOption.label
              : allowCustom && value
                ? `${customLabelPrefix}: ${value}`
                : placeholder}
          </span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-text-tertiary" />
        </button>
        {required && (
          <input
            tabIndex={-1}
            aria-hidden="true"
            value={value}
            onChange={() => undefined}
            required
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          />
        )}
      </div>
      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id={menuId}
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              transform: pos.openUp ? 'translateY(-100%)' : undefined,
            }}
            onKeyDown={handleKeyDown}
            className="fixed z-[var(--z-popover)] rounded-md border border-border bg-surface shadow-xl overflow-hidden"
          >
            <div className="flex items-center gap-1.5 border-b border-border px-2 py-1.5 bg-surface-secondary/40">
              <Search className="w-3.5 h-3.5 shrink-0 text-text-tertiary" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const nextQ = e.target.value;
                  setQuery(nextQ);
                  setHighlighted(0);
                  onSearchChange?.(nextQ);
                }}
                placeholder={searchPlaceholder}
                className={clsx("w-full bg-transparent text-xs text-text-primary placeholder:text-text-tertiary focus:outline-none", searchInputClassName)}
              />
            </div>
            <div role="listbox" className="max-h-52 overflow-y-auto py-1">
              {filtered.length === 0 && (!allowCustom || !query.trim()) ? (
                <div className="px-3 py-2 text-xs text-text-tertiary">{emptyMessage}</div>
              ) : (
                <>
                  {filtered.map((opt, idx) => {
                    const isSelected = opt.value === value;
                    const isHighlighted = idx === highlighted;
                    const prevGroup = idx > 0 ? (filtered[idx - 1].group || '') : '';
                    const curGroup = opt.group || '';
                    const showGroupHeader = Boolean(curGroup) && (idx === 0 || curGroup !== prevGroup);
                    return (
                      <React.Fragment key={`${opt.value}-${idx}`}>
                        {showGroupHeader && (
                          <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-secondary bg-surface-secondary/60 border-y border-border/40 first:border-t-0">
                            {curGroup}
                          </div>
                        )}
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseEnter={() => setHighlighted(idx)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => choose(opt)}
                          className={clsx(
                            'flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13px] transition-colors',
                            opt.disabled
                              ? 'opacity-50 cursor-not-allowed text-text-tertiary'
                              : isHighlighted
                                ? 'bg-accent/10 text-accent'
                                : 'text-text-primary hover:bg-surface-secondary',
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{opt.label}</div>
                            {opt.sublabel && (
                              <div className="truncate text-[11px] text-text-tertiary">
                                {opt.sublabel}
                              </div>
                            )}
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-accent" />}
                        </button>
                      </React.Fragment>
                    );
                  })}
                  {allowCustom &&
                    query.trim() &&
                    !filtered.some(
                      (o) => o.label.toLowerCase() === query.trim().toLowerCase(),
                    ) && (
                      <button
                        type="button"
                        role="option"
                        aria-selected={false}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onChange(query.trim());
                          setOpen(false);
                          triggerRef.current?.focus();
                        }}
                        className={clsx(
                          'flex w-full items-center justify-between gap-2 border-t border-border/60 px-2.5 py-1.5 text-left text-xs transition-colors',
                          filtered.length === 0
                            ? 'bg-accent/10 text-accent'
                            : 'text-text-primary hover:bg-surface-secondary',
                        )}
                      >
                        <span className="truncate font-medium">
                          {customLabelPrefix}: &ldquo;{query.trim()}&rdquo;
                        </span>
                      </button>
                    )}
                </>
              )}
            </div>
            {footerAction && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  footerAction.onClick();
                }}
                className="flex w-full items-center gap-2 border-t border-border bg-surface-secondary/50 px-3 py-2 text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {footerAction.label}
              </button>
            )}
          </div>,
          document.body,
        )}
      {error ? (
        <span className="text-[11px] text-danger font-normal leading-tight">{error}</span>
      ) : hint ? (
        <span className="text-[11px] text-text-tertiary font-normal leading-tight">{hint}</span>
      ) : null}
    </div>
  );
}
