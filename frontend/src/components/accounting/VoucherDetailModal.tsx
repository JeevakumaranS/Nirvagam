'use client';

import React, { useEffect, useState } from 'react';
import { Account, Voucher } from '@/services/accounting/types';
import { apiFetch } from '@/lib/api';
import { Modal } from '@/components/ui/modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuditLogPanel } from './AuditLogPanel';
import { formatINR, getJournalTotals } from './format';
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
      title="Voucher details"
      maxWidth="3xl"
    >
      <div className="max-h-[calc(100vh-10rem)] space-y-5 overflow-y-auto pr-1">
        <section className="rounded-xl border border-border bg-surface-secondary/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-tertiary">Voucher number</p>
              <p className="break-all font-mono text-sm font-semibold text-text-primary">{voucher.voucherNumber}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Badge variant={statusVariant}>{voucher.status}</Badge>
              <Badge variant="outline">{voucher.voucherType}</Badge>
            </div>
          </div>
          <div className="mt-4 grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-text-tertiary">Date</p>
              <p className="mt-0.5 text-sm text-text-primary">{voucher.date}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-text-tertiary">Branch</p>
              <p className="mt-0.5 text-sm text-text-primary">{branchName}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-medium text-text-tertiary">Narration</p>
              <p className="mt-0.5 break-words text-sm font-medium text-text-primary">{voucher.narration}</p>
            </div>
            {voucher.sourceDocNumber && (
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-text-tertiary">Source document</p>
                <p className="mt-0.5 break-all text-sm text-text-secondary">
                  <span className="font-mono">{voucher.sourceDocType}</span>{' '}
                  <span className="font-semibold text-text-primary">{voucher.sourceDocNumber}</span>
                </p>
              </div>
            )}
          </div>
        </section>

        {(linkedOriginal || linkedReversal || linkedCorrection) && (
          <section className="rounded-xl border border-accent/30 bg-accent/5 p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">Related vouchers</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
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
          </section>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h4 className="text-sm font-semibold text-text-primary">Journal lines</h4>
            <span className="text-xs text-text-tertiary">{voucher.lines.length} {voucher.lines.length === 1 ? 'line' : 'lines'}</span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[38rem] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[37%]" />
              <col className="w-[35%]" />
              <col className="w-[14%]" />
              <col className="w-[14%]" />
            </colgroup>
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
                    <td className="break-words px-3 py-3 align-top">
                      <div className="font-mono text-xs text-text-tertiary">{acc?.code || '—'}</div>
                      <div className="mt-0.5 font-medium text-text-primary">{acc?.name || l.accountId}</div>
                    </td>
                    <td className="break-words px-3 py-3 align-top text-xs text-text-secondary">
                      {l.partyName && <div className="font-medium text-text-primary">{l.partyName}</div>}
                      <div className={l.partyName ? 'mt-0.5' : ''}>{l.narration || '—'}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right align-top font-mono">
                      {l.debit > 0 ? formatINR(l.debit) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right align-top font-mono">
                      {l.credit > 0 ? formatINR(l.credit) : '—'}
                    </td>
                  </tr>
                );
              })}
              {(() => {
                const totals = getJournalTotals(voucher.lines);
                return <tr className="border-t border-border bg-surface-secondary/50 font-semibold"><td className="px-3 py-3" colSpan={2}>Total</td><td className="px-3 py-3 text-right font-mono">{formatINR(totals.totalDebit)}</td><td className="px-3 py-3 text-right font-mono">{formatINR(totals.totalCredit)}</td></tr>;
              })()}
            </tbody>
          </table>
          </div>
          {(() => {
            const totals = getJournalTotals(voucher.lines);
            return <div className="mt-3 flex justify-end"><Badge variant={totals.isBalanced ? "success" : "danger"}>{totals.isBalanced ? "Journal Balanced" : "Journal Unbalanced"}</Badge></div>;
          })()}
        </section>

        <section>
          <h4 className="mb-2 text-sm font-semibold text-text-primary">Audit trail</h4>
          <AuditLogPanel entries={auditLog} />
        </section>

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

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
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
