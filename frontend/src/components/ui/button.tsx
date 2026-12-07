'use client';

import React from 'react';
import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', loading, icon, children, disabled, ...props }, ref) => {
    const baseClasses =
      'inline-flex items-center justify-center whitespace-nowrap font-medium rounded-lg select-none transition-all duration-fast ease-standard ' +
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 ' +
      'disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98]';

    const variants = {
      primary:
        'bg-accent text-white hover:bg-accent-hover shadow-subtle border border-accent/20 active:bg-accent-hover',
      secondary:
        'bg-surface text-text-primary hover:bg-surface-secondary border border-border shadow-subtle hover:border-border/80',
      outline:
        'bg-transparent text-text-primary hover:bg-surface-secondary border border-border hover:border-text-secondary/30',
      ghost:
        'bg-transparent text-text-secondary hover:text-text-primary hover:bg-surface-secondary border border-transparent',
      danger:
        'bg-danger/10 text-danger hover:bg-danger/20 border border-danger/20 active:bg-danger/25',
    };

    const sizes = {
      sm: 'min-h-[40px] px-3 text-xs gap-1.5 rounded-lg',
      md: 'min-h-[40px] px-4 text-md gap-2 rounded-lg',
      lg: 'min-h-[44px] px-5 text-md gap-2 rounded-lg',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={clsx(baseClasses, variants[variant], sizes[size], className)}
        {...props}
      >
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : icon ? icon : null}
        <span className="inline-flex items-center whitespace-nowrap">{children}</span>
      </button>
    );
  }
);

Button.displayName = 'Button';
