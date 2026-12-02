'use client';

import React, { useEffect, useState } from 'react';
import { Account, Voucher } from '@/services/accounting/types';
import { apiFetch } from '@/lib/api';
import { Modal } from '@/components/ui/modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuditLogPanel } from './AuditLogPanel';
import { formatINR } from './format';
import { useToast } from '@/components/ui/toast';
import { loadAuditHistory } from '@/services/accounting/accounting-api';
import { RotateCcw, PlusCircle } from 'lucide-react';

interface VoucherDetailModalProps {
  voucher: Voucher | null;
  accounts: Account[];
  allVouchers: Voucher[];
  branches: Array<{ id: string; name: string }>;
  canReverse: boolean;
  actor: string;
  onClose: () => void;
  onChanged: () => void;
  onCreateCorrection: (reversedVoucher: Voucher) => void;
  onSelectVoucher: (v: Voucher) => void;
}

export function VoucherDetailModal({
  voucher,
  accounts,
  allVouchers,
  branches,
  canReverse,
  actor,
  onClose,
  onChanged,
  onCreateCorrection,
  onSelectVoucher,
}: VoucherDetailModalProps) {
  const { toast } = useToast();
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState('');
  const [auditLog, setAuditLog] = useState(voucher?.auditLog || []);

  useEffect(() => {
    if (!voucher) {
      setAuditLog([]);
      return;
    }
    let cancelled = false;
    setAuditLog(voucher.auditLog || []);
    void loadAuditHistory('JournalEntry', voucher.id).then((entries) => {
      if (cancelled) return;
      setAuditLog(entries.map((entry: any) => ({
        id: entry.id,
        action: entry.action,
        actor: entry.user ? `${entry.user.firstName} ${entry.user.lastName}`.trim() || entry.user.email : 'System',
        timestamp: entry.createdAt,
        details: entry.diff ? JSON.stringify(entry.diff) : undefined,
      })));
    }).catch(() => { /* The voucher remains usable if audit history is unavailable. */ });
    return () => { cancelled = true; };
  }, [voucher]);

  if (!voucher) return null;

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const branchName = branches.find((b) => b.id === voucher.branchId)?.name || voucher.branchId;

  const linkedReversal = voucher.reversedByVoucherId
    ? allVouchers.find((v) => v.id === voucher.reversedByVoucherId)
    : undefined;
  const linkedOriginal = voucher.reversesVoucherId
    ? allVouchers.find((v) => v.id === voucher.reversesVoucherId)
    : voucher.correctionOfVoucherId
      ? allVouchers.find((v) => v.id === voucher.correctionOfVoucherId)
      : undefined;
  const linkedCorrection = allVouchers.find((v) => v.correctionOfVoucherId === voucher.id);

  const handleReverse = async () => {
    if (!reason.trim()) {
      toast({ title: 'Please enter a reversal reason', type: 'error' });
      return;
    }
    try {
      await apiFetch(`/accounting/journals/${voucher.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      toast({ title: 'Reversal voucher posted', type: 'success' });
      setReversing(false);
      setReason('');
      onChanged();
      onClose();
    } catch (err) {
      toast({
        title: 'Reversal Failed',
        message: err instanceof Error ? err.message : 'Unable to reverse',
        type: 'error',
      });
    }
  };

  const statusVariant =
    voucher.status === 'POSTED'
      ? 'success'
      : voucher.status === 'REVERSED'
        ? 'danger'
        : 'warning';

  return (
    <Modal
      isOpen={!!voucher}
      onClose={onClose}
      title={`Voucher ${voucher.voucherNumber}`}
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary/40 p-3 text-sm">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant={statusVariant}>{voucher.status}</Badge>
              <Badge variant="outline">{voucher.voucherType}</Badge>
              <span className="text-xs text-text-secondary">Date: {voucher.date}</span>
              <span className="text-xs text-text-secondary">Branch: {branchName}</span>
            </div>
            <p className="font-medium text-text-primary">{voucher.narration}</p>
            {voucher.sourceDocNumber && (
              <p className="text-xs text-text-secondary">
                Source Document: <span className="font-mono">{voucher.sourceDocType}</span>{' '}
                <strong>{voucher.sourceDocNumber}</strong>
              </p>
            )}
          </div>
        </div>

        {(linkedOriginal || linkedReversal || linkedCorrection) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs">
            <span className="font-semibold text-text-primary">Linked Audit Trail:</span>
            {linkedOriginal && (
              <button
                type="button"
                onClick={() => onSelectVoucher(linkedOriginal)}
                className="underline text-accent hover:opacity-80"
              >
                Original: {linkedOriginal.voucherNumber}
              </button>
            )}
            {linkedReversal && (
              <button
                type="button"
                onClick={() => onSelectVoucher(linkedReversal)}
                className="underline text-rose-500 hover:opacity-80"
              >
                Reversal: {linkedReversal.voucherNumber}
              </button>
            )}
            {linkedCorrection && (
              <button
                type="button"
                onClick={() => onSelectVoucher(linkedCorrection)}
                className="underline text-emerald-600 hover:opacity-80"
              >
                Correction: {linkedCorrection.voucherNumber}
              </button>
            )}
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2">Party / Memo</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {voucher.lines.map((l) => {
                const acc = accMap.get(l.accountId);
                return (
                  <tr key={l.id}>
                    <td className="px-3 py-2">
                      <span className="font-mono text-xs text-text-tertiary">{acc?.code}</span>{' '}
                      <span className="font-medium text-text-primary">{acc?.name || l.accountId}</span>
                    </td>
                    <td className="px-3 py-2 text-xs text-text-secondary">
                      {l.partyName ? `${l.partyName} • ` : ''}
                      {l.narration || '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {l.debit > 0 ? formatINR(l.debit) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {l.credit > 0 ? formatINR(l.credit) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <AuditLogPanel entries={auditLog} />

        {reversing && (
          <div className="space-y-2 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
            <label className="block text-xs font-semibold text-rose-600 dark:text-rose-400">
              Reason for Reversal (Posted vouchers are immutable — creates an opposite entry)
            </label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Wrong expense category or duplicate entry"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setReversing(false)}>
                Cancel
              </Button>
              <Button type="button" variant="danger" size="sm" onClick={handleReverse}>
                Confirm Reversal
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          {canReverse && voucher.status === 'POSTED' && !reversing && (
            <Button type="button" variant="outline" onClick={() => setReversing(true)}>
              <RotateCcw className="mr-1.5 h-4 w-4 text-rose-500" /> Reverse Voucher
            </Button>
          )}
          {canReverse && voucher.status === 'REVERSED' && !linkedCorrection && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClose();
                onCreateCorrection(voucher);
              }}
            >
              <PlusCircle className="mr-1.5 h-4 w-4 text-emerald-500" /> Create Correction Entry
            </Button>
          )}
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
