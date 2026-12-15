'use client';

import React from 'react';
import { clsx } from 'clsx';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  ariaLabel?: string;
  ariaControls?: string;
  ariaLive?: 'off' | 'polite' | 'assertive';
  className?: string;
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  ariaLabel,
  ariaControls,
  ariaLive,
  className,
}: SwitchProps) {
  return (
    <label
      className={clsx(
        'inline-flex min-h-[2.5rem] min-w-[2.75rem] items-center gap-2.5 select-none cursor-pointer',
        disabled && 'opacity-40 cursor-not-allowed pointer-events-none',
        className,
      )}
    >
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-checked={checked}
        aria-controls={ariaControls}
        aria-label={ariaLabel || label || 'Toggle'}
        className="sr-only peer"
      />
      <span
        aria-hidden="true"
        className={clsx(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-base ease-standard',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-1',
          checked ? 'bg-accent' : 'bg-surface-secondary border-border/80',
        )}
      >
        <span
          className={clsx(
            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-subtle transition-transform duration-base ease-spring',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </span>
      {label && (
        <span aria-live={ariaLive} className="text-sm text-text-primary font-medium">
          {label}
        </span>
      )}
    </label>
  );
}
