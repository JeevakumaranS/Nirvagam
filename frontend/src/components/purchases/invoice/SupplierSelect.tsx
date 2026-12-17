'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, ChevronDown, Plus, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatSupplierDisplayName } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';

export interface SupplierSelectProps {
  suppliers: any[];
  value: string;
  onChange: (supplierId: string) => void;
  onSupplierCreated?: (supplier: any) => void;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  autoFocus?: boolean;
  emptyMessage?: string;
}

export function SupplierSelect({
  suppliers,
  value,
  onChange,
  onSupplierCreated,
  disabled = false,
  required = true,
  error,
  autoFocus = false,
  emptyMessage = 'No matching suppliers',
}: SupplierSelectProps) {
  const { toast } = useToast();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; openUp: boolean } | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGstin, setNewGstin] = useState('');
  const [newCreditDays, setNewCreditDays] = useState('30');
  const [savingSupplier, setSavingSupplier] = useState(false);

  useEffect(() => {
    if (autoFocus && !disabled) {
      const t = setTimeout(() => triggerRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [autoFocus, disabled]);

  const selected = useMemo(
    () => suppliers.find((s) => s.id === value),
    [suppliers, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => {
      const text = `${formatSupplierDisplayName(s)} ${s.phone || ''} ${s.gstin || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [suppliers, query]);

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuH = 290;
    const openUp = window.innerHeight - rect.bottom < menuH && rect.top > menuH;
    setPos({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(8, Math.min(window.innerWidth - rect.width - 8, rect.left)),
      width: Math.max(rect.width, 260),
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    setQuery('');
    setHighlighted(0);
    const t = setTimeout(() => searchRef.current?.focus(), 0);
    const onScroll = () => updatePos();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      const menu = document.getElementById('purchase-invoice-supplier-menu');
      if (menu?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    window.addEventListener('mousedown', onOutside);
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('mousedown', onOutside);
    };
  }, [open]);

  const selectSupplier = (s: any) => {
    onChange(s.id);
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
      setHighlighted((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[highlighted]) {
      e.preventDefault();
      selectSupplier(filtered[highlighted]);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSavingSupplier(true);
    try {
      const created = await apiFetch('/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          companyName: newCompany.trim() || newName.trim(),
          phone: newPhone.trim(),
          gstin: newGstin.trim() || undefined,
          creditPeriodDays: Number(newCreditDays || 30),
        }),
      });
      onSupplierCreated?.(created);
      onChange(created.id);
      setAddModalOpen(false);
      setNewName('');
      setNewCompany('');
      setNewPhone('');
      setNewGstin('');
      setNewCreditDays('30');
      toast({ type: 'success', title: 'Supplier added', message: formatSupplierDisplayName(created) });
    } catch (err: any) {
      toast({ type: 'error', title: 'Failed to add supplier', message: err.message });
    } finally {
      setSavingSupplier(false);
    }
  };

  return (
    <div className="w-full space-y-1.5">
      <label className="block text-sm font-medium text-text-primary">
        Supplier {required && <span className="text-danger">*</span>}
      </label>
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => !disabled && setOpen((v) => !v)}
          onKeyDown={handleKeyDown}
          className={clsx(
            'w-full min-h-[42px] px-3 py-2 text-sm bg-surface text-left rounded-lg border flex items-center justify-between gap-2',
            'transition-colors focus:outline-none focus:ring-2 focus:ring-accent/35 focus:border-accent',
            'disabled:opacity-55 disabled:bg-surface-secondary disabled:cursor-not-allowed',
            error ? 'border-danger focus:border-danger focus:ring-danger/30' : 'border-border',
          )}
        >
          <span className={clsx('truncate', selected ? 'text-text-primary font-medium' : 'text-text-tertiary')}>
            {selected ? formatSupplierDisplayName(selected) : 'Select a supplier...'}
          </span>
          <ChevronDown className="w-4 h-4 shrink-0 text-text-tertiary" />
        </button>
      </div>

      {selected && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
          <span>Payment terms: {selected.creditPeriodDays || 30} days</span>
          {selected.gstin && <span className="font-mono">GSTIN: {selected.gstin}</span>}
          {selected.overCreditLimit && (
            <span className="text-danger font-semibold">Over credit limit</span>
          )}
        </div>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="purchase-invoice-supplier-menu"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              transform: pos.openUp ? 'translateY(-100%)' : undefined,
            }}
            onKeyDown={handleKeyDown}
            className="fixed z-[var(--z-popover)] rounded-xl border border-border bg-surface shadow-xl overflow-hidden"
          >
            <div className="flex items-center gap-2 border-b border-border px-3 py-2 bg-surface-secondary/40">
              <Search className="w-4 h-4 shrink-0 text-text-tertiary" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlighted(0);
                }}
                placeholder="Search supplier by name, phone, GSTIN..."
                className="w-full bg-transparent text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none"
              />
            </div>
            <div role="listbox" className="max-h-56 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-3 text-xs text-text-tertiary">{emptyMessage}</div>
              ) : (
                filtered.map((s, idx) => {
                  const isSelected = s.id === value;
                  const isActive = idx === highlighted;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlighted(idx)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectSupplier(s)}
                      className={clsx(
                        'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors',
                        isActive ? 'bg-accent/10 text-accent' : 'text-text-primary hover:bg-surface-secondary',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{formatSupplierDisplayName(s)}</div>
                        <div className="truncate text-xs text-text-tertiary">
                          {[
                            `Terms: ${s.creditPeriodDays || 30}d`,
                            s.rating ? `★ ${s.rating}` : '',
                            s.lastPurchasePrice ? `Last: ₹${s.lastPurchasePrice}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 shrink-0 text-accent" />}
                    </button>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                setAddModalOpen(true);
              }}
              className="flex w-full items-center gap-2 border-t border-border bg-surface-secondary/50 px-3 py-2.5 text-sm font-medium text-accent hover:bg-accent/10 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add new supplier
            </button>
          </div>,
          document.body,
        )}

      <Modal
        isOpen={addModalOpen}
        onClose={() => !savingSupplier && setAddModalOpen(false)}
        title="Add New Supplier"
        maxWidth="md"
      >
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <Input
            label="Supplier Name *"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Sri Lakshmi Traders"
            required
          />
          <Input
            label="Business / Company Name"
            value={newCompany}
            onChange={(e) => setNewCompany(e.target.value)}
            placeholder="Optional company name"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Phone Number *"
              required
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="10-digit mobile number"
            />
            <Input
              label="Payment Terms (Days)"
              type="number"
              min="0"
              value={newCreditDays}
              onChange={(e) => setNewCreditDays(e.target.value)}
            />
          </div>
          <Input
            label="GSTIN (Optional)"
            value={newGstin}
            onChange={(e) => setNewGstin(e.target.value.toUpperCase())}
            placeholder="e.g. 33AABCU9603R1ZM"
          />
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="secondary" onClick={() => setAddModalOpen(false)} disabled={savingSupplier}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingSupplier}>
              Save Supplier
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
