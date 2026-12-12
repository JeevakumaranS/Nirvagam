'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, UserPlus, UserRound } from 'lucide-react';
import { PosCustomer } from '@/services/pos/types';

interface CustomerSelectorProps {
  customers: PosCustomer[];
  selectedCustomerId: string;
  onSelect: (customerId: string) => void;
  onOpenQuickAdd: () => void;
  canCreate?: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement>;
}

export function CustomerSelector({
  customers,
  selectedCustomerId,
  onSelect,
  onOpenQuickAdd,
  canCreate = true,
  searchInputRef,
}: CustomerSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || customers[0],
    [customers, selectedCustomerId],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q),
    );
  }, [customers, query]);

  return (
    <div className="relative flex items-center gap-2">
      <div className="relative flex-1 min-w-0">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="Select customer (F4)"
          aria-expanded={open}
          className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-surface-secondary/60 hover:bg-surface-secondary flex items-center justify-between gap-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-accent/40"
        >
          <div className="flex items-center gap-2 min-w-0">
            <UserRound className="w-4 h-4 text-accent shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-text-primary truncate">
                {selected?.name || 'Walk-in Customer'}
              </div>
              {selected?.phone ? (
                <div className="text-[11px] font-mono text-text-tertiary truncate">
                  {selected.phone}
                  {selected.balanceDue > 0 ? ` • Due ₹${selected.balanceDue}` : ''}
                </div>
              ) : (
                <div className="text-[10px] text-text-tertiary">Default customer (F4)</div>
              )}
            </div>
          </div>
          <ChevronDown className="w-4 h-4 text-text-tertiary shrink-0" />
        </button>

        {open && (
          <div className="absolute left-0 right-0 top-full mt-1 z-40 rounded-xl border border-border bg-surface shadow-modal overflow-hidden">
            <div className="p-2 border-b border-border">
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                  if (e.key === 'Enter' && filtered[0]) {
                    e.preventDefault();
                    onSelect(filtered[0].id);
                    setOpen(false);
                    setQuery('');
                  }
                }}
                placeholder="Search customer name or phone..."
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-border bg-surface-secondary text-xs text-text-primary focus:outline-none focus:border-accent"
              />
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-border/50">
              {filtered.length === 0 ? (
                <div className="p-3 text-center text-xs text-text-tertiary">No matching customers</div>
              ) : (
                filtered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelect(c.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 text-left flex items-center justify-between text-xs hover:bg-surface-secondary ${
                      c.id === selectedCustomerId ? 'bg-accent/10 text-accent font-semibold' : 'text-text-primary'
                    }`}
                  >
                    <div>
                      <div>{c.name}</div>
                      {c.phone && <div className="text-[11px] font-mono text-text-tertiary">{c.phone}</div>}
                    </div>
                    {c.balanceDue > 0 && (
                      <span className="text-[11px] font-mono font-semibold text-warning">
                        Due ₹{c.balanceDue}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {canCreate && <button
        type="button"
        onClick={onOpenQuickAdd}
        aria-label="Quick add customer"
        className="min-h-[44px] px-3 rounded-xl border border-border bg-surface hover:bg-surface-secondary text-xs font-semibold text-accent flex items-center gap-1.5 shrink-0 transition-colors focus:outline-none focus:ring-2 focus:ring-accent/40"
      >
        <UserPlus className="w-4 h-4" />
        <span>+ Quick Add</span>
      </button>}
    </div>
  );
}
