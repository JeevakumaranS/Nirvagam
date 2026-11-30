'use client';

import React from 'react';
import { Modal } from '@/components/ui/modal';

interface ShortcutsHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Ctrl + Space', action: 'Switch focus between Search bar and Cart' },
  { key: 'F2', action: 'Open camera barcode scanner' },
  { key: 'F4', action: 'Choose or quick-add customer' },
  { key: 'F6', action: 'Focus bill discount input' },
  { key: 'F8', action: 'Hold current bill' },
  { key: 'F9', action: 'Open payment modal' },
  { key: 'Enter', action: 'Add matched barcode / SKU (in search) or New Bill (after payment)' },
  { key: '↑ / ↓', action: 'Move selection through cart items' },
  { key: '+ / −', action: 'Increase or decrease selected cart item quantity' },
  { key: 'Delete', action: 'Remove selected cart item' },
  { key: 'Esc', action: 'Close active modal' },
];

export function ShortcutsHelp({ isOpen, onClose }: ShortcutsHelpProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Keyboard Shortcuts" maxWidth="md">
      <div className="divide-y divide-border/60">
        {SHORTCUTS.map((s) => (
          <div key={s.key} className="py-2.5 flex items-center justify-between gap-4 text-xs">
            <span className="text-text-primary">{s.action}</span>
            <kbd className="px-2.5 py-1 rounded-lg border border-border bg-surface-secondary font-mono font-bold text-accent shrink-0">
              {s.key}
            </kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
