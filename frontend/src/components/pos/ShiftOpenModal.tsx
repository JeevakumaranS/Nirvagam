'use client';

import React, { useState } from 'react';
import { LockOpen, Store } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ShiftOpenModalProps {
  isOpen: boolean;
  storeName: string;
  defaultCashierName?: string;
  onOpenShift: (cashierName: string, openingCash: number) => void;
}

export function ShiftOpenModal({
  isOpen,
  storeName,
  defaultCashierName = '',
  onOpenShift,
}: ShiftOpenModalProps) {
  const [cashierName, setCashierName] = useState(defaultCashierName);
  const [openingCash, setOpeningCash] = useState('1000');
  const [errors, setErrors] = useState<{ cashierName?: string; openingCash?: string }>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { cashierName?: string; openingCash?: string } = {};
    const cleanName = cashierName.trim();
    if (cleanName.length < 2 || cleanName.length > 50) {
      nextErrors.cashierName = 'Cashier name must be 2–50 characters.';
    } else if (!/^[a-zA-Z\s.'-]+$/.test(cleanName)) {
      nextErrors.cashierName = 'Cashier name can only contain letters and spaces.';
    }
    const cash = Number(openingCash);
    if (openingCash.trim() === '' || Number.isNaN(cash) || cash < 0 || cash > 1000000) {
      nextErrors.openingCash = 'Opening cash must be between ₹0 and ₹10,00,000.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    onOpenShift(cleanName, cash);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {}}
      title="Open Register Shift"
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3 rounded-xl bg-accent/10 border border-accent/25 flex items-center gap-3">
          <Store className="w-5 h-5 text-accent shrink-0" />
          <div>
            <div className="text-xs font-bold text-text-primary">{storeName}</div>
            <div className="text-[11px] text-text-secondary">
              Open a shift to unlock the POS billing terminal.
            </div>
          </div>
        </div>

        <Input
          label="Cashier Name *"
          placeholder="e.g. Aarav"
          maxLength={50}
          value={cashierName}
          onChange={(e) => {
            const val = e.target.value.replace(/[^a-zA-Z\s.'-]/g, '').slice(0, 50);
            setCashierName(val);
            if (errors.cashierName) setErrors((p) => ({ ...p, cashierName: undefined }));
          }}
          error={errors.cashierName}
          autoFocus
        />

        <Input
          label="Opening Cash in Drawer (₹) *"
          type="number"
          min="0"
          max="1000000"
          step="0.01"
          value={openingCash}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw !== '') {
              const n = Number(raw);
              if (Number.isNaN(n) || n < 0 || n > 1000000) return;
            }
            setOpeningCash(raw);
            if (errors.openingCash) setErrors((p) => ({ ...p, openingCash: undefined }));
          }}
          error={errors.openingCash}
        />

        <Button
          type="submit"
          variant="primary"
          className="w-full min-h-[48px] text-sm font-bold"
          icon={<LockOpen className="w-4 h-4" />}
        >
          Open Shift & Start Billing
        </Button>
      </form>
    </Modal>
  );
}
