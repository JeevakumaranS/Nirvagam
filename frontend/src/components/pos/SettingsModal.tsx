'use client';

import React, { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { PosPaperSize, PosSettings } from '@/services/pos/types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: PosSettings;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSave: (next: PosSettings) => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  theme,
  onToggleTheme,
  onSave,
}: SettingsModalProps) {
  const [form, setForm] = useState<PosSettings>(settings);

  useEffect(() => {
    if (isOpen) setForm(settings);
  }, [isOpen, settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clampedTax = Math.min(28, Math.max(0, Number(form.defaultTaxRate) || 0));
    const cleanName = form.storeName.trim();
    if (cleanName.length < 2) return;
    onSave({
      ...form,
      storeName: cleanName.slice(0, 80),
      receiptHeader: form.receiptHeader.trim().slice(0, 100),
      receiptFooter: form.receiptFooter.trim().slice(0, 120),
      defaultTaxRate: clampedTax,
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="POS Settings" maxWidth="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Store Name *"
            minLength={2}
            maxLength={80}
            required
            value={form.storeName}
            onChange={(e) => setForm({ ...form, storeName: e.target.value })}
          />
          <Select
            label="Receipt Paper Size"
            value={form.paperSize}
            onChange={(e) => setForm({ ...form, paperSize: e.target.value as PosPaperSize })}
          >
            <option value="80mm">80mm Thermal</option>
            <option value="58mm">58mm Thermal</option>
            <option value="A4">A4 Standard</option>
          </Select>
          <Input
            label="Receipt Header"
            maxLength={100}
            value={form.receiptHeader}
            onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })}
          />
          <Input
            label="Receipt Footer"
            maxLength={120}
            value={form.receiptFooter}
            onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
          />
          <Input
            label="Default Tax Rate (%)"
            type="number"
            min="0"
            max="28"
            step="0.5"
            value={form.defaultTaxRate}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                setForm({ ...form, defaultTaxRate: 0 });
                return;
              }
              const n = Number(raw);
              if (Number.isNaN(n) || n < 0 || n > 28) return;
              setForm({ ...form, defaultTaxRate: n });
            }}
          />
        </div>

        <div className="space-y-2.5 p-3.5 rounded-xl border border-border bg-surface-secondary/40 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold text-text-primary">Dark Mode</div>
              <div className="text-text-tertiary">Switch between light and dark POS appearance</div>
            </div>
            <Switch checked={theme === 'dark'} onChange={onToggleTheme} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold text-text-primary">Scanner Sound Effects</div>
              <div className="text-text-tertiary">Play beep on scan and error buzz for unknown barcodes</div>
            </div>
            <Switch checked={form.soundEnabled} onChange={(v) => setForm({ ...form, soundEnabled: v })} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold text-text-primary">Cash Drawer Integration</div>
              <div className="text-text-tertiary">Show &quot;Open Drawer&quot; action in the top menu</div>
            </div>
            <Switch
              checked={form.cashDrawerEnabled}
              onChange={(v) => setForm({ ...form, cashDrawerEnabled: v })}
            />
          </div>
        </div>

        <div className="space-y-2 p-3.5 rounded-xl border border-border bg-surface-secondary/20 text-xs opacity-75">
          <div className="font-semibold text-text-secondary">Upcoming Capabilities</div>
          {[
            'Multi-cashier login with roles & permissions',
            'Offline mode with background sync',
            'Loyalty points & discount coupons',
            'Multi-language & multi-currency',
          ].map((label) => (
            <div key={label} className="flex items-center justify-between">
              <span className="text-text-secondary">{label}</span>
              <span className="flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-surface-secondary border border-border text-text-tertiary">
                  Coming soon
                </span>
                <Switch checked={false} onChange={() => {}} disabled />
              </span>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <Button type="button" variant="secondary" onClick={onClose} className="min-h-[44px]">
            Cancel
          </Button>
          <Button type="submit" variant="primary" className="min-h-[44px]">
            Save Settings
          </Button>
        </div>
      </form>
    </Modal>
  );
}
