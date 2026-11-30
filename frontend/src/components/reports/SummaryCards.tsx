'use client';

import React from 'react';
import { SummaryCardItem } from '@/services/reports/types';

export function SummaryCards({ cards }: { cards: SummaryCardItem[] }) {
  if (!cards.length) return null;

  const toneClass: Record<NonNullable<SummaryCardItem['tone']>, string> = {
    default: 'text-text-primary',
    accent: 'text-accent',
    success: 'text-emerald-600 dark:text-emerald-400',
    warning: 'text-amber-600 dark:text-amber-400',
    danger: 'text-danger',
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => (
        <div
          key={card.label}
          className="p-3.5 rounded-xl border border-border bg-surface shadow-subtle"
        >
          <div className="text-[11px] font-medium text-text-secondary">{card.label}</div>
          <div className={`text-xl font-bold font-mono mt-1 ${toneClass[card.tone || 'default']}`}>
            {card.value}
          </div>
          {card.hint && <div className="text-[11px] text-text-tertiary mt-0.5">{card.hint}</div>}
        </div>
      ))}
    </div>
  );
}
