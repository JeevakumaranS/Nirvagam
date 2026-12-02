'use client';

import React, { useEffect, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { apiFetch } from '@/lib/api';
import { finalizeBankStatement, importBankStatementFile, loadBankReconciliation, loadBankStatements, loadLedger, matchBankStatementLine, reopenBankStatement, unmatchBankStatementLine } from '@/services/accounting/accounting-api';
import { ReconciliationMatcher } from '../ReconciliationMatcher';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';
import { Plus } from 'lucide-react';

function parseCsvRow(row: string): string[] {
  return row
    .match(/(?:^|,)\s*("(?:[^"]|"")*"|[^,]*)/g)?.map((cell) => {
      const value = cell.replace(/^,\s*/, '').trim();
      return value.startsWith('"') && value.endsWith('"')
        ? value.slice(1, -1).replace(/""/g, '"')
        : value;
    }) || [];
}

interface BankReconciliationViewProps {
  state: AccountingState;
  branchId: string;
  canReconcile: boolean;
  canApprove: boolean;
  onRefresh: () => void;
}

export function BankReconciliationView({
  state,
  branchId,
  canReconcile,
  canApprove,
  onRefresh,
}: BankReconciliationViewProps) {
  const { toast } = useToast();
  const bankAccounts = state.accounts.filter((a) => a.isBank);
  const [bankAccountId, setBankAccountId] = useState(bankAccounts[0]?.id || '');
  const [statements, setStatements] = useState<any[]>([]);
  const [statementRecords, setStatementRecords] = useState<any[]>([]);
  const [gl, setGl] = useState<any>({ openingBalance: 0, closingBalance: 0, entries: [] });
  const [loading, setLoading] = useState(false);
  const [openingBalance, setOpeningBalance] = useState('');
  const [closingBalance, setClosingBalance] = useState('');

  useEffect(() => {
    if (!bankAccountId && bankAccounts[0]?.id) setBankAccountId(bankAccounts[0].id);
  }, [bankAccountId, bankAccounts]);

  useEffect(() => {
    if (!bankAccountId) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([loadBankReconciliation({ bankAccountId, branchId }), loadBankStatements({ bankAccountId, branchId }), loadLedger('GENERAL', { accountId: bankAccountId, from: state.financialYears.find((year) => year.isActive)?.startDate, to: new Date().toISOString(), branchId })])
      .then(([nextStatements, nextRecords, nextGl]) => { if (!cancelled) { setStatements(nextStatements); setStatementRecords(nextRecords); setGl(nextGl); } })
      .catch(() => { if (!cancelled) { setStatements([]); setGl({ openingBalance: 0, closingBalance: 0, entries: [] }); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [bankAccountId, branchId, state]);

  const clearedNet = statements
    .filter((s) => s.isCleared)
    .reduce((sum, s) => sum + s.deposit - s.withdrawal, 0);
  const unclearedNet = statements
    .filter((s) => !s.isCleared)
    .reduce((sum, s) => sum + s.deposit - s.withdrawal, 0);

  const handleImport = async (file: File) => {
    const opening = Number(openingBalance);
    const closing = Number(closingBalance);
    if (!Number.isFinite(opening) || !Number.isFinite(closing)) {
      throw new Error('Enter valid opening and closing statement balances before importing');
    }
    if (/\.(xlsx|xls)$/i.test(file.name)) {
      await importBankStatementFile({ file, branchId, bankAccountId, openingBalance: opening, closingBalance: closing });
      toast({ title: 'Excel bank statement imported', type: 'success' });
      onRefresh();
      return;
    }
    const text = await file.text();
    const rows = text.split(/\r?\n/).filter(Boolean).slice(1).map(parseCsvRow);
    const lines = rows.map(([date, description, reference, withdrawal, deposit]) => ({ transactionDate: date, description: description || 'Bank transaction', reference, debit: Number(withdrawal || 0), credit: Number(deposit || 0) }));
    if (!lines.length) throw new Error('The CSV contains no statement rows');
    if (lines.some((line) => !line.transactionDate || !Number.isFinite(line.debit) || !Number.isFinite(line.credit) || (line.debit > 0 && line.credit > 0) || (line.debit <= 0 && line.credit <= 0))) {
      throw new Error('Each CSV row must contain a date and exactly one valid withdrawal or deposit amount');
    }
    const dates = lines.map((line) => line.transactionDate).sort();
    const movement = lines.reduce((sum, line) => sum + Number(line.credit || 0) - Number(line.debit || 0), 0);
    if (Math.abs(opening + movement - closing) > 0.005) {
      throw new Error(`Statement does not balance: opening + movement must equal closing (${(opening + movement).toFixed(2)})`);
    }
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const importHash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
    await apiFetch('/accounting/bank-statements', { method: 'POST', body: JSON.stringify({ branchId, bankAccountId, statementStart: dates[0], statementEnd: dates[dates.length - 1], openingBalance: opening, closingBalance: closing, importHash, lines }) });
    toast({ title: 'Bank statement imported', type: 'success' });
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
          {canReconcile && bankAccountId && branchId !== 'ALL' && (
            <>
              <Input type="number" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} placeholder="Opening balance" className="w-36" aria-label="Statement opening balance" />
              <Input type="number" step="0.01" value={closingBalance} onChange={(event) => setClosingBalance(event.target.value)} placeholder="Closing balance" className="w-36" aria-label="Statement closing balance" />
              <label className="inline-flex cursor-pointer items-center rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-secondary">
                <Plus className="mr-1.5 h-4 w-4" /> Import CSV / Excel
                <input type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleImport(file).catch((err) => toast({ title: 'Import failed', message: err instanceof Error ? err.message : 'Invalid bank statement', type: 'error' })); }} />
              </label>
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

      {loading ? <div className="rounded-xl border border-border bg-surface p-6 text-sm text-text-secondary">Loading bank reconciliation…</div> : <>
      {statementRecords.length > 0 && <div className="mb-3 space-y-2 rounded-xl border border-border bg-surface p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Imported statements</div>
        {statementRecords.map((statement) => <div key={statement.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-sm">
          <div><span className="font-medium text-text-primary">{new Date(statement.statementStart).toLocaleDateString('en-IN')} – {new Date(statement.statementEnd).toLocaleDateString('en-IN')}</span><span className="ml-2 text-xs text-text-secondary">{statement.lines?.length || 0} lines · {statement.status}</span></div>
          {canApprove && <Button type="button" size="sm" variant="outline" onClick={() => { const action = statement.status === 'FINALIZED' ? reopenBankStatement : finalizeBankStatement; void action(statement.id).then(() => { toast({ title: statement.status === 'FINALIZED' ? 'Statement reopened' : 'Statement finalized', type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Statement update failed', message: err instanceof Error ? err.message : 'Unable to update statement', type: 'error' })); }}>{statement.status === 'FINALIZED' ? 'Reopen' : 'Finalize'}</Button>}
        </div>)}
      </div>}
      <ReconciliationMatcher
        statements={statements}
        bookEntries={gl.entries}
        canReconcile={canReconcile}
        onMatch={(sid, vid) => { void matchBankStatementLine(sid, vid).then(() => { toast({ title: 'Statement line matched', type: 'success' }); onRefresh(); }).catch((err) => toast({ title: 'Match failed', message: err instanceof Error ? err.message : 'Unable to match', type: 'error' })); }}
        onUnmatch={(sid) => { void unmatchBankStatementLine(sid).then(() => { toast({ title: 'Statement line unmatched', type: 'info' }); onRefresh(); }).catch((err) => toast({ title: 'Unmatch failed', message: err instanceof Error ? err.message : 'Unable to unmatch', type: 'error' })); }}
      /></>}
    </div>
  );
}
