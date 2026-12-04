'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { downloadBankStatementTemplate, finalizeBankStatement, importBankStatementFile, loadBankReconciliation, loadBankStatements, loadLedger, matchBankStatementLine, reopenBankStatement, unmatchBankStatementLine, validateBankStatementFile } from '@/services/accounting/accounting-api';
import { ReconciliationMatcher } from '../ReconciliationMatcher';
import { AccountSelect } from '../AccountSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';
import { Download, FileSpreadsheet } from 'lucide-react';

interface BankReconciliationViewProps { state: AccountingState; branchId: string; canReconcile: boolean; canApprove: boolean; onRefresh: () => void; }

export function BankReconciliationView({ state, branchId, canReconcile, canApprove, onRefresh }: BankReconciliationViewProps) {
  const { toast } = useToast();
  const bankAccounts = useMemo(() => state.accounts.filter((account) => account.isBank), [state.accounts]);
  const [bankAccountId, setBankAccountId] = useState('');
  const [statementBranchId, setStatementBranchId] = useState(branchId !== 'ALL' ? branchId : '');
  const [statements, setStatements] = useState<any[]>([]);
  const [statementRecords, setStatementRecords] = useState<any[]>([]);
  const [selectedStatementId, setSelectedStatementId] = useState<string | null>(null);
  const [gl, setGl] = useState<any>({ openingBalance: 0, closingBalance: 0, entries: [] });
  const [loading, setLoading] = useState(false);
  const [openingBalance, setOpeningBalance] = useState('');
  const [closingBalance, setClosingBalance] = useState('');
  const [statementStart, setStatementStart] = useState('');
  const [statementEnd, setStatementEnd] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (branchId !== 'ALL') setStatementBranchId(branchId); }, [branchId]);
  const activeBranchId = branchId === 'ALL' ? statementBranchId : branchId;
  useEffect(() => {
    if (!bankAccountId || !activeBranchId) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      loadBankReconciliation({ bankAccountId, branchId: activeBranchId }),
      loadBankStatements({ bankAccountId, branchId: activeBranchId }),
      loadLedger('GENERAL', { accountId: bankAccountId, from: statementStart || state.financialYears.find((year) => year.isActive)?.startDate, to: statementEnd ? `${statementEnd}T23:59:59.999Z` : new Date().toISOString(), branchId: activeBranchId }),
    ]).then(([nextStatements, nextRecords, nextGl]) => { if (!cancelled) { setStatements(nextStatements); setStatementRecords(nextRecords); const nextSelectedId = selectedStatementId && nextRecords.some((record: any) => record.id === selectedStatementId) ? selectedStatementId : nextRecords[0]?.id || null; const nextSelected = nextRecords.find((record: any) => record.id === nextSelectedId); setSelectedStatementId(nextSelectedId); if (nextSelected && !selectedStatementId) { setStatementStart(String(nextSelected.statementStart).slice(0, 10)); setStatementEnd(String(nextSelected.statementEnd).slice(0, 10)); setOpeningBalance(String(nextSelected.openingBalance)); setClosingBalance(String(nextSelected.closingBalance)); } setGl(nextGl); } }).catch(() => { if (!cancelled) { setStatements([]); setStatementRecords([]); setSelectedStatementId(null); setGl({ openingBalance: 0, closingBalance: 0, entries: [] }); } }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [bankAccountId, activeBranchId, state, statementStart, statementEnd, refreshKey]);

  const selectedStatement = statementRecords.find((statement) => statement.id === selectedStatementId) || null;
  const visibleStatements = statements.filter((line) => !selectedStatementId || line.statementId === selectedStatementId);
  const adjustedDifference = selectedStatement?.reconciliation ? Number(selectedStatement.reconciliation.difference) : null;

  const validateRequiredFields = () => {
    setAttemptedSubmit(true);
    const errors: Record<string, string> = {};
    if (!bankAccountId) errors.bankAccount = 'Select a bank account';
    if (!activeBranchId) errors.branch = 'Select a branch';
    if (!statementStart) errors.statementStart = 'Enter the statement start date';
    if (!statementEnd) errors.statementEnd = 'Enter the statement end date';
    if (statementStart && statementEnd && statementEnd < statementStart) errors.statementEnd = 'End date must not precede start date';
    if (openingBalance.trim() === '') errors.openingBalance = 'Enter the opening balance; use 0 when applicable';
    else if (!Number.isFinite(Number(openingBalance))) errors.openingBalance = 'Opening balance must be numeric';
    if (closingBalance.trim() === '') errors.closingBalance = 'Enter the closing balance; use 0 when applicable';
    else if (!Number.isFinite(Number(closingBalance))) errors.closingBalance = 'Closing balance must be numeric';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleImport = async (file: File) => {
    setAttemptedSubmit(true);
    const errors: Record<string, string> = {};
    if (!bankAccountId) errors.bankAccount = 'Select a bank account';
    if (!activeBranchId) errors.branch = 'Select a branch';
    if (Object.keys(errors).length) {
      setFieldErrors((current) => ({ ...current, ...errors }));
      throw new Error('Select the bank account and branch before importing a file');
    }
    if (!/\.xlsx$/i.test(file.name)) throw new Error('Only .xlsx files are supported. CSV and .xls files are not accepted.');
    const opening = openingBalance.trim() === '' ? undefined : Number(openingBalance);
    const closing = closingBalance.trim() === '' ? undefined : Number(closingBalance);
    if (opening !== undefined && !Number.isFinite(opening)) throw new Error('Opening balance must be numeric');
    if (closing !== undefined && !Number.isFinite(closing)) throw new Error('Closing balance must be numeric');
    const result = await validateBankStatementFile({ file, branchId: activeBranchId, bankAccountId, openingBalance: opening, closingBalance: closing, statementStart: statementStart || undefined, statementEnd: statementEnd || undefined });
    if (result.statementStart) setStatementStart(result.statementStart);
    if (result.statementEnd) setStatementEnd(result.statementEnd);
    if (result.openingBalance !== '') setOpeningBalance(String(result.openingBalance));
    if (result.closingBalance !== '') setClosingBalance(String(result.closingBalance));
    setPendingFile(file); setPreview(result);
  };
  const confirmImport = async () => {
    if (!pendingFile || !preview?.valid) return;
    if (!statementBranchId) throw new Error('Select a branch before importing a bank statement');
    if (!validateRequiredFields()) return;
    const latestValidation = await validateBankStatementFile({ file: pendingFile, branchId: activeBranchId, bankAccountId, openingBalance: Number(openingBalance), closingBalance: Number(closingBalance), statementStart, statementEnd });
    if (!latestValidation.valid) { setPreview(latestValidation); return; }
    const imported = await importBankStatementFile({ file: pendingFile, branchId: activeBranchId, bankAccountId, openingBalance: Number(openingBalance), closingBalance: Number(closingBalance), statementStart, statementEnd });
    toast({ title: 'Excel bank statement imported', type: 'success' }); setPendingFile(null); setPreview(null); setSelectedStatementId(imported?.id || null); setRefreshKey((key) => key + 1); onRefresh();
  };
  const downloadTemplate = async () => { const file = await downloadBankStatementTemplate(); const url = URL.createObjectURL(file.blob); const link = document.createElement('a'); link.href = url; link.download = file.fileName; link.click(); URL.revokeObjectURL(url); };
  const showFieldError = (field: string) => attemptedSubmit || touchedFields[field] ? fieldErrors[field] : '';
  const touchField = (field: string) => setTouchedFields((current) => ({ ...current, [field]: true }));

  return <div className="space-y-5">
    <div>
      <h2 className="text-lg font-bold text-text-primary">Bank Reconciliation</h2>
    </div>

    <section className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">Statement setup</h3>
          <p className="mt-0.5 text-xs text-text-secondary">Select the account and statement period before importing.</p>
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="min-h-[92px] min-w-0">
          <label className="mb-1 block text-xs font-medium text-text-secondary">Bank Account *</label>
          <AccountSelect accounts={state.accounts} value={bankAccountId} includeInactive accountPredicate={(account) => Boolean(account.isBank)} onChange={(value) => { setBankAccountId(value); touchField('bankAccount'); setFieldErrors((errors) => ({ ...errors, bankAccount: '' })); }} placeholder="Select bank account..." className="h-9" />
          <div className="mt-1 min-h-8 text-[11px] leading-4 text-danger">{showFieldError('bankAccount') || '\u00a0'}</div>
        </div>
        {canReconcile && <>
          <div className="min-h-[92px] min-w-0">
            <label className="mb-1 block text-xs font-medium text-text-secondary">Branch *</label>
            <select value={statementBranchId} disabled={branchId !== 'ALL'} onChange={(event) => { setStatementBranchId(event.target.value); setFieldErrors((errors) => ({ ...errors, branch: '' })); }} aria-label="Statement branch" className="accounting-native-select h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary"><option value="">Select branch</option>{state.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>
            <div className="mt-1 min-h-8 text-[11px] leading-4 text-danger">{showFieldError('branch') || '\u00a0'}</div>
          </div>
          <div className="min-h-[92px] min-w-0">
            <label className="mb-1 block text-xs font-medium text-text-secondary">Statement Start *</label>
            <Input type="date" value={statementStart} onChange={(event) => { setStatementStart(event.target.value); setFieldErrors((errors) => ({ ...errors, statementStart: '' })); }} aria-label="Statement start date" className="h-9 w-full" />
            <div className="mt-1 min-h-8 text-[11px] leading-4 text-danger">{showFieldError('statementStart') || '\u00a0'}</div>
          </div>
          <div className="min-h-[92px] min-w-0">
            <label className="mb-1 block text-xs font-medium text-text-secondary">Statement End *</label>
            <Input type="date" value={statementEnd} onChange={(event) => { setStatementEnd(event.target.value); setFieldErrors((errors) => ({ ...errors, statementEnd: '' })); }} aria-label="Statement end date" className="h-9 w-full" />
            <div className="mt-1 min-h-8 text-[11px] leading-4 text-danger">{showFieldError('statementEnd') || '\u00a0'}</div>
          </div>
          <div className="min-h-[92px] min-w-0">
            <label className="mb-1 block text-xs font-medium text-text-secondary">Opening Balance *</label>
            <Input type="number" step="0.01" value={openingBalance} onChange={(event) => { setOpeningBalance(event.target.value); setFieldErrors((errors) => ({ ...errors, openingBalance: '' })); }} placeholder="0.00" className="h-9 w-full" aria-label="Statement opening balance" />
            <div className="mt-1 min-h-8 text-[11px] leading-4 text-danger">{showFieldError('openingBalance') || '\u00a0'}</div>
          </div>
          <div className="min-h-[92px] min-w-0">
            <label className="mb-1 block text-xs font-medium text-text-secondary">Closing Balance *</label>
            <Input type="number" step="0.01" value={closingBalance} onChange={(event) => { setClosingBalance(event.target.value); setFieldErrors((errors) => ({ ...errors, closingBalance: '' })); }} placeholder="0.00" className="h-9 w-full" aria-label="Statement closing balance" />
            <div className="mt-1 min-h-8 text-[11px] leading-4 text-danger">{showFieldError('closingBalance') || '\u00a0'}</div>
          </div>
          <div className="flex min-w-0 items-start gap-2 pt-6 md:col-span-2 xl:col-span-2 xl:col-start-3">
            <Button type="button" size="sm" variant="secondary" className="h-9 min-w-0 flex-1 whitespace-nowrap" icon={<Download className="h-3.5 w-3.5" />} onClick={() => void downloadTemplate().catch((error) => toast({ title: 'Template download failed', message: error.message, type: 'error' }))}>Download Template</Button>
            <Button type="button" size="sm" variant="primary" className="h-9 min-w-0 flex-1 whitespace-nowrap" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => { if (validateRequiredFields()) fileInputRef.current?.click(); }}>Import Excel</Button>
            <input ref={fileInputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleImport(file).catch((error) => toast({ title: 'Validation failed', message: error.message, type: 'error' })); event.currentTarget.value = ''; }} />
          </div>
        </>}
      </div>
    </section>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Book Movement</div><div className="mt-1 font-mono text-lg font-bold text-text-primary">{selectedStatement?.reconciliation ? formatINR(Number(selectedStatement.reconciliation.bookMovement)) : 'Unavailable'}</div></div>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Statement Closing</div><div className="mt-1 font-mono text-lg font-bold text-text-primary">{selectedStatement ? formatINR(Number(selectedStatement.closingBalance)) : 'Unavailable'}</div></div>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Matched Transactions</div><div className="mt-1 font-mono text-lg font-bold text-emerald-600">{selectedStatement?.reconciliation?.matchedCount ?? 0}</div></div>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Adjusted Difference</div><div className={`mt-1 font-mono text-lg font-bold ${adjustedDifference === null ? 'text-text-tertiary' : Math.abs(adjustedDifference) < 0.005 ? 'text-emerald-600' : 'text-amber-600'}`}>{adjustedDifference === null ? 'Unavailable' : formatINR(adjustedDifference)}</div></div>
    </div>
    {loading ? <div className="rounded-xl border border-border bg-surface p-6 text-sm text-text-secondary">Loading bank reconciliation…</div> : <>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">Import History</div>{statementRecords.length === 0 ? <div className="text-sm text-text-secondary">No bank statements imported for this account.</div> : statementRecords.map((statement) => <div key={statement.id} className={`flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 text-sm ${statement.id === selectedStatementId ? 'bg-accent/5' : ''}`}><button type="button" className="min-w-0 text-left" onClick={() => { setSelectedStatementId(statement.id); setStatementStart(String(statement.statementStart).slice(0, 10)); setStatementEnd(String(statement.statementEnd).slice(0, 10)); setOpeningBalance(String(statement.openingBalance)); setClosingBalance(String(statement.closingBalance)); }}><span className="font-medium text-text-primary">{new Date(statement.statementStart).toLocaleDateString('en-IN')} – {new Date(statement.statementEnd).toLocaleDateString('en-IN')}</span><span className="ml-2 text-xs text-text-secondary">{statement.lines?.length || 0} lines · {statement.status}</span><span className={`ml-3 text-xs font-medium ${statement.reconciliation?.isBalanced ? 'text-emerald-600' : 'text-amber-600'}`}>Difference {formatINR(Number(statement.reconciliation?.difference || 0))}</span></button>{canApprove && <Button type="button" size="sm" variant="outline" disabled={statement.status !== 'FINALIZED' && !statement.reconciliation?.canFinalize} onClick={() => { const action = statement.status === 'FINALIZED' ? reopenBankStatement : finalizeBankStatement; void action(statement.id).then(() => { toast({ title: statement.status === 'FINALIZED' ? 'Statement reopened' : 'Statement finalized', type: 'success' }); setRefreshKey((key) => key + 1); onRefresh(); }).catch((error) => toast({ title: 'Statement update failed', message: error.message, type: 'error' })); }}>{statement.status === 'FINALIZED' ? 'Reopen' : 'Finalize'}</Button>}</div>)}</div>
      <ReconciliationMatcher statements={visibleStatements} bookEntries={gl.entries} canReconcile={canReconcile} onMatch={(sid, vid) => { void matchBankStatementLine(sid, vid).then(() => { toast({ title: 'Statement line matched', type: 'success' }); setRefreshKey((key) => key + 1); }).catch((error) => toast({ title: 'Match failed', message: error.message, type: 'error' })); }} onUnmatch={(sid) => { void unmatchBankStatementLine(sid).then(() => { toast({ title: 'Statement line unmatched', type: 'info' }); setRefreshKey((key) => key + 1); }).catch((error) => toast({ title: 'Unmatch failed', message: error.message, type: 'error' })); }} />
    </>}
    {preview && <div className="rounded-xl border border-border bg-surface p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-semibold text-text-primary">Import Preview</div><div className="text-xs text-text-secondary">{preview.totalRows} rows detected. No accounting or database changes have been made.</div></div><div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${preview.valid ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>{preview.valid ? 'Validation passed' : `${preview.errors?.length || 0} validation issue(s)`}</span><Button type="button" size="sm" variant="ghost" onClick={() => { setPreview(null); setPendingFile(null); }}>Cancel</Button><Button type="button" size="sm" variant="primary" disabled={!preview.valid} onClick={() => void confirmImport().catch((error) => toast({ title: 'Import failed', message: error.message, type: 'error' }))}>Confirm Import</Button></div></div><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-lg border border-border/70 bg-surface-secondary/50 p-3"><div className="text-xs text-text-secondary">Withdrawals</div><div className="mt-1 font-mono font-semibold">{formatINR(Number(preview.totalWithdrawals || 0))}</div></div><div className="rounded-lg border border-border/70 bg-surface-secondary/50 p-3"><div className="text-xs text-text-secondary">Deposits</div><div className="mt-1 font-mono font-semibold">{formatINR(Number(preview.totalDeposits || 0))}</div></div><div className="rounded-lg border border-border/70 bg-surface-secondary/50 p-3"><div className="text-xs text-text-secondary">Opening Balance</div><div className="mt-1 font-mono font-semibold">{preview.openingBalance ? formatINR(Number(preview.openingBalance)) : '—'}</div></div><div className="rounded-lg border border-border/70 bg-surface-secondary/50 p-3"><div className="text-xs text-text-secondary">Closing Balance</div><div className="mt-1 font-mono font-semibold">{preview.closingBalance ? formatINR(Number(preview.closingBalance)) : '—'}</div></div></div>{preview.errors?.length > 0 && <div className="mt-3 space-y-1 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-600">{preview.errors.slice(0, 20).map((error: any, index: number) => <div key={`${error.row}-${index}`}>Excel row {error.row || 'summary'}: {error.message}</div>)}</div>}{preview.preview?.length > 0 && <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-border"><table className="w-full text-xs"><thead><tr className="border-b border-border text-left text-text-secondary"><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Description</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Credit</th><th className="p-2 text-right">Balance</th></tr></thead><tbody>{preview.preview.slice(0, 20).map((line: any, index: number) => <tr key={index} className="border-b border-border last:border-0"><td className="p-2">{line.transactionDate}</td><td className="p-2">{line.reference || '—'}</td><td className="max-w-xs truncate p-2">{line.description}</td><td className="p-2 text-right">{line.debit || '—'}</td><td className="p-2 text-right">{line.credit || '—'}</td><td className="p-2 text-right">{line.runningBalance ?? '—'}</td></tr>)}</tbody></table></div>}</div>}
  </div>;
}
