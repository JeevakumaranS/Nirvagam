'use client';

import React, { useMemo, useState } from 'react';
import { AccountingState, accountingService } from '@/services/accounting/accounting.service';
import { ReconciliationMatcher } from '../ReconciliationMatcher';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';
import { Lock, Plus } from 'lucide-react';

interface BankReconciliationViewProps {
  state: AccountingState;
  branchId: string;
  canReconcile: boolean;
  onRefresh: () => void;
}

export function BankReconciliationView({
  state,
  branchId,
  canReconcile,
  onRefresh,
}: BankReconciliationViewProps) {
  const { toast } = useToast();
  const bankAccounts = state.accounts.filter((a) => a.isBank);
  const [bankAccountId, setBankAccountId] = useState(bankAccounts[0]?.id || 'acc-1010');

  const statements = useMemo(
    () => state.bankStatements.filter((s) => s.bankAccountId === bankAccountId),
    [state.bankStatements, bankAccountId],
  );

  const gl = useMemo(
    () =>
      accountingService.getGeneralLedger(
        bankAccountId,
        '2026-04-01',
        new Date().toISOString().slice(0, 10),
        branchId,
      ),
    [bankAccountId, branchId, state],
  );

  const clearedNet = statements
    .filter((s) => s.isCleared)
    .reduce((sum, s) => sum + s.deposit - s.withdrawal, 0);
  const unclearedNet = statements
    .filter((s) => !s.isCleared)
    .reduce((sum, s) => sum + s.deposit - s.withdrawal, 0);

  const handleImportSample = () => {
    accountingService.importBankStatementLines(bankAccountId, [
      {
        date: new Date().toISOString().slice(0, 10),
        description: 'IMPS Settlement Batch',
        reference: `IMPS-${Math.floor(1000 + Math.random() * 9000)}`,
        withdrawal: 0,
        deposit: 12500,
      },
    ]);
    toast({ title: 'Imported 1 bank statement line', type: 'success' });
    onRefresh();
  };

  const handleLock = () => {
    const today = new Date().toISOString().slice(0, 10);
    const count = accountingService.lockReconciledStatements(bankAccountId, today);
    toast({ title: `Locked ${count} reconciled statement lines`, type: 'success' });
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Bank Reconciliation</h2>
          <p className="text-xs text-text-secondary">
            Match imported bank statement lines against book entries and lock reconciled periods.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={bankAccountId}
            onChange={(e) => setBankAccountId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
          >
            {bankAccounts.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
          {canReconcile && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={handleImportSample}>
                <Plus className="mr-1.5 h-4 w-4" /> Import Statement Line
              </Button>
              <Button type="button" size="sm" onClick={handleLock}>
                <Lock className="mr-1.5 h-4 w-4" /> Lock Reconciled Period
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Book Balance (GL)</div>
          <div className="mt-1 font-mono text-lg font-bold text-text-primary">
            {formatINR(gl.closingBalance)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Cleared Statement Net</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-600">
            {formatINR(clearedNet)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3">
          <div className="text-xs text-text-secondary">Uncleared Statement Net</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-600">
            {formatINR(unclearedNet)}
          </div>
        </div>
      </div>

      <ReconciliationMatcher
        statements={statements}
        bookEntries={gl.entries}
        canReconcile={canReconcile}
        onMatch={(sid, vid) => {
          accountingService.matchBankStatementLine(sid, vid);
          toast({ title: 'Statement line matched', type: 'success' });
          onRefresh();
        }}
        onUnmatch={(sid) => {
          accountingService.unmatchBankStatementLine(sid);
          toast({ title: 'Statement line unmatched', type: 'info' });
          onRefresh();
        }}
      />
    </div>
  );
}
