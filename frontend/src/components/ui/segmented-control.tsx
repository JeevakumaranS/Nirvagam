"use client";

import React, { useRef } from "react";
import { clsx } from "clsx";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  id?: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaControls?: string;
  fullWidth?: boolean;
  className?: string;
}

export function resolveSegmentedKeyTarget<T extends string>(
  key: string,
  index: number,
  options: ReadonlyArray<SegmentedOption<T>>,
): number | null {
  const len = options.length;
  const findNextEnabled = (startIndex: number, step: 1 | -1): number => {
    for (let offset = 1; offset <= len; offset++) {
      const idx = (startIndex + offset * step + len) % len;
      if (!options[idx]?.disabled) return idx;
    }
    return startIndex;
  };

  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return findNextEnabled(index, 1);
    case "ArrowLeft":
    case "ArrowUp":
      return findNextEnabled(index, -1);
    case "Home": {
      const first = options.findIndex((o) => !o.disabled);
      return first >= 0 ? first : null;
    }
    case "End": {
      for (let i = len - 1; i >= 0; i--) {
        if (!options[i]?.disabled) return i;
      }
      return null;
    }
    case " ":
    case "Enter":
      return index;
    default:
      return null;
  }
}

export function SegmentedControl<T extends string>({
  id,
  options,
  value,
  onChange,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  ariaControls,
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const firstEnabledIndex = options.findIndex((o) => !o.disabled);
  const tabStopIndex =
    selectedIndex >= 0 && !options[selectedIndex]?.disabled
      ? selectedIndex
      : firstEnabledIndex;

  const moveFocusAndSelect = (targetIndex: number) => {
    const opt = options[targetIndex];
    if (!opt || disabled || opt.disabled) return;
    buttonRefs.current[targetIndex]?.focus();
    if (opt.value !== value) {
      onChange(opt.value);
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (disabled) return;
    const target = resolveSegmentedKeyTarget(e.key, index, options);
    if (target !== null) {
      e.preventDefault();
      moveFocusAndSelect(target);
    }
  };

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-controls={ariaControls}
      aria-disabled={disabled || undefined}
      className={clsx(
        "h-10 items-center gap-1 rounded-lg border border-border/70 bg-surface-secondary p-1",
        fullWidth ? "flex w-full" : "inline-flex",
        disabled && "opacity-55 cursor-not-allowed",
        className,
      )}
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        const isOptDisabled = disabled || Boolean(opt.disabled);
        const isTabStop = !isOptDisabled && idx === tabStopIndex;

        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={isOptDisabled}
            tabIndex={isTabStop ? 0 : -1}
            onClick={() => {
              if (!isOptDisabled && opt.value !== value) {
                onChange(opt.value);
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={clsx(
              "inline-flex h-8 items-center justify-center rounded-md px-3 text-xs font-medium whitespace-nowrap transition-all duration-150 select-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
              fullWidth && "flex-1",
              isSelected
                ? "bg-accent text-white shadow-subtle"
                : "text-text-secondary hover:text-text-primary",
              isOptDisabled && "pointer-events-none",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
