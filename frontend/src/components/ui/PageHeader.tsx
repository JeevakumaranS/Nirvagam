'use client';

import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { clsx } from 'clsx';
import { Button } from './button';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backLabel?: string;
  onBack?: () => void;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  backLabel,
  onBack,
  actions,
  badge,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={clsx(
        'flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex items-start gap-3 min-w-0">
        {onBack && (
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={onBack}
            className="shrink-0 min-h-[2.75rem]"
            icon={<ArrowLeft className="w-4 h-4" />}
          >
            {backLabel || 'Back'}
          </Button>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold text-text-primary leading-tight">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-1 text-sm text-text-secondary leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
