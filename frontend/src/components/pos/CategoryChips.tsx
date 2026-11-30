'use client';

import React from 'react';

interface CategoryChipsProps {
  categories: readonly string[];
  selected: string;
  onSelect: (category: string) => void;
}

export function CategoryChips({ categories, selected, onSelect }: CategoryChipsProps) {
  const all = ['All', ...categories];
  return (
    <div
      role="tablist"
      aria-label="Product categories"
      className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
    >
      {all.map((cat) => {
        const active = selected === cat;
        return (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(cat)}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 border ${
              active
                ? 'bg-accent text-white border-accent shadow-subtle'
                : 'bg-surface text-text-secondary border-border hover:text-text-primary hover:bg-surface-secondary'
            }`}
          >
            {cat}
          </button>
        );
      })}
    </div>
  );
}
