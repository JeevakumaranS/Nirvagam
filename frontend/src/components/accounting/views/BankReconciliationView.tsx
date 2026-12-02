'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { downloadBankStatementTemplate, finalizeBankStatement, importBankStatementFile, loadBankReconciliation, loadBankStatements, loadLedger, matchBankStatementLine, reopenBankStatement, unmatchBankStatementLine, validateBankStatementFile } from '@/services/accounting/accounting-api';
import { ReconciliationMatcher } from '../ReconciliationMatcher';
import { AccountSelect } from '../AccountSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (branchId !== 'ALL') setStatementBranchId(branchId); }, [branchId]);
  const activeBranchId = branchId === 'ALL' ? statementBranchId : branchId;
  useEffect(() => {
    if (!bankAccountId || !activeBranchId) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      loadBankReconciliation({ bankAccountId, branchId: activeBranchId, from: statementStart || undefined, to: statementEnd || undefined }),
      loadBankStatements({ bankAccountId, branchId: activeBranchId }),
      loadLedger('GENERAL', { accountId: bankAccountId, from: state.financialYears.find((year) => year.isActive)?.startDate, to: statementEnd || new Date().toISOString(), branchId: activeBranchId }),
    ]).then(([nextStatements, nextRecords, nextGl]) => { if (!cancelled) { setStatements(nextStatements); setStatementRecords(nextRecords); setGl(nextGl); } }).catch(() => { if (!cancelled) { setStatements([]); setStatementRecords([]); setGl({ openingBalance: 0, closingBalance: 0, entries: [] }); } }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [bankAccountId, activeBranchId, state, statementStart, statementEnd, refreshKey]);

  const clearedNet = statements.filter((line) => line.isCleared).reduce((sum, line) => sum + line.deposit - line.withdrawal, 0);
  const unclearedNet = statements.filter((line) => !line.isCleared).reduce((sum, line) => sum + line.deposit - line.withdrawal, 0);
  const adjustedDifference = statementRecords[0] ? Number(statementRecords[0].closingBalance) - Number(gl.closingBalance || 0) : null;

  const validateRequiredFields = () => {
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
    if (!validateRequiredFields()) throw new Error('Complete the required reconciliation fields before selecting a file');
    if (!/\.xlsx$/i.test(file.name)) throw new Error('Only .xlsx files are supported. CSV and .xls files are not accepted.');
    const opening = Number(openingBalance); const closing = Number(closingBalance);
    if (!Number.isFinite(opening) || !Number.isFinite(closing)) throw new Error('Enter valid opening and closing statement balances before importing');
    const result = await validateBankStatementFile({ file, branchId: activeBranchId, bankAccountId, openingBalance: opening, closingBalance: closing, statementStart, statementEnd });
    setPendingFile(file); setPreview(result);
  };
  const confirmImport = async () => {
    if (!pendingFile || !preview?.valid) return;
    if (!statementBranchId) throw new Error('Select a branch before importing a bank statement');
    if (!validateRequiredFields()) return;
    await importBankStatementFile({ file: pendingFile, branchId: activeBranchId, bankAccountId, openingBalance: Number(openingBalance), closingBalance: Number(closingBalance), statementStart, statementEnd });
    toast({ title: 'Excel bank statement imported', type: 'success' }); setPendingFile(null); setPreview(null); setRefreshKey((key) => key + 1); onRefresh();
  };
  const downloadTemplate = async () => { const file = await downloadBankStatementTemplate(); const url = URL.createObjectURL(file.blob); const link = document.createElement('a'); link.href = url; link.download = file.fileName; link.click(); URL.revokeObjectURL(url); };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold text-text-primary">Bank Reconciliation</h2><p className="text-xs text-text-secondary">Import .xlsx statements, match them to posted bank entries, and finalize authorized periods.</p></div>
      <div className="accounting-action-bar justify-end">
        <div className="min-w-[220px]"><label className="mb-1 block text-xs font-medium text-text-secondary">Bank Account *</label><AccountSelect accounts={state.accounts} value={bankAccountId} includeInactive accountPredicate={(account) => Boolean(account.isBank)} onChange={(value) => { setBankAccountId(value); setFieldErrors((errors) => ({ ...errors, bankAccount: '' })); }} placeholder="Select bank account..." />{fieldErrors.bankAccount && <div className="mt-1 text-[11px] text-danger">{fieldErrors.bankAccount}</div>}</div>
        {canReconcile && <>
          <div><label className="mb-1 block text-xs font-medium text-text-secondary">Branch *</label><select value={statementBranchId} disabled={branchId !== 'ALL'} onChange={(event) => { setStatementBranchId(event.target.value); setFieldErrors((errors) => ({ ...errors, branch: '' })); }} aria-label="Statement branch" className="accounting-native-select h-9 min-w-[170px] rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary"><option value="">Select branch</option>{state.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>{fieldErrors.branch && <div className="mt-1 text-[11px] text-danger">{fieldErrors.branch}</div>}</div>
          <Button type="button" size="sm" variant="secondary" icon={<Download className="h-3.5 w-3.5" />} onClick={() => void downloadTemplate().catch((error) => toast({ title: 'Template download failed', message: error.message, type: 'error' }))}>Download Template</Button>
          <div><label className="mb-1 block text-xs font-medium text-text-secondary">Statement Start *</label><Input type="date" value={statementStart} onChange={(event) => { setStatementStart(event.target.value); setFieldErrors((errors) => ({ ...errors, statementStart: '' })); }} aria-label="Statement start date" className="w-36" />{fieldErrors.statementStart && <div className="mt-1 text-[11px] text-danger">{fieldErrors.statementStart}</div>}</div>
          <div><label className="mb-1 block text-xs font-medium text-text-secondary">Statement End *</label><Input type="date" value={statementEnd} onChange={(event) => { setStatementEnd(event.target.value); setFieldErrors((errors) => ({ ...errors, statementEnd: '' })); }} aria-label="Statement end date" className="w-36" />{fieldErrors.statementEnd && <div className="mt-1 text-[11px] text-danger">{fieldErrors.statementEnd}</div>}</div>
          <div><label className="mb-1 block text-xs font-medium text-text-secondary">Opening Balance *</label><Input type="number" step="0.01" value={openingBalance} onChange={(event) => { setOpeningBalance(event.target.value); setFieldErrors((errors) => ({ ...errors, openingBalance: '' })); }} placeholder="0.00" className="w-36" aria-label="Statement opening balance" />{fieldErrors.openingBalance && <div className="mt-1 text-[11px] text-danger">{fieldErrors.openingBalance}</div>}</div>
          <div><label className="mb-1 block text-xs font-medium text-text-secondary">Closing Balance *</label><Input type="number" step="0.01" value={closingBalance} onChange={(event) => { setClosingBalance(event.target.value); setFieldErrors((errors) => ({ ...errors, closingBalance: '' })); }} placeholder="0.00" className="w-36" aria-label="Statement closing balance" />{fieldErrors.closingBalance && <div className="mt-1 text-[11px] text-danger">{fieldErrors.closingBalance}</div>}</div>
          <div className="self-end"><Button type="button" size="sm" variant="primary" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => { if (validateRequiredFields()) fileInputRef.current?.click(); }}>Import Excel</Button><input ref={fileInputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleImport(file).catch((error) => toast({ title: 'Validation failed', message: error.message, type: 'error' })); event.currentTarget.value = ''; }} /></div>
        </>}
      </div>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Book Balance</div><div className="mt-1 font-mono text-lg font-bold text-text-primary">{formatINR(gl.closingBalance)}</div></div>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Statement Closing</div><div className="mt-1 font-mono text-lg font-bold text-text-primary">{statementRecords[0] ? formatINR(Number(statementRecords[0].closingBalance)) : 'Unavailable'}</div></div>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Matched Transactions</div><div className="mt-1 font-mono text-lg font-bold text-emerald-600">{statements.filter((line) => line.isCleared).length}</div></div>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-text-secondary">Adjusted Difference</div><div className={`mt-1 font-mono text-lg font-bold ${adjustedDifference === null ? 'text-text-tertiary' : Math.abs(adjustedDifference) < 0.005 ? 'text-emerald-600' : 'text-amber-600'}`}>{adjustedDifference === null ? 'Unavailable' : formatINR(adjustedDifference)}</div></div>
    </div>
    {loading ? <div className="rounded-xl border border-border bg-surface p-6 text-sm text-text-secondary">Loading bank reconciliation…</div> : <>
      <div className="rounded-xl border border-border bg-surface p-3"><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">Import History</div>{statementRecords.length === 0 ? <div className="text-sm text-text-secondary">No bank statements imported for this account.</div> : statementRecords.map((statement) => <div key={statement.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 text-sm"><button type="button" className="text-left hover:text-accent" onClick={() => { setStatementStart(String(statement.statementStart).slice(0, 10)); setStatementEnd(String(statement.statementEnd).slice(0, 10)); setOpeningBalance(String(statement.openingBalance)); setClosingBalance(String(statement.closingBalance)); }}><span className="font-medium text-text-primary">{new Date(statement.statementStart).toLocaleDateString('en-IN')} – {new Date(statement.statementEnd).toLocaleDateString('en-IN')}</span><span className="ml-2 text-xs text-text-secondary">{statement.lines?.length || 0} lines · {statement.status}</span></button>{canApprove && <Button type="button" size="sm" variant="outline" onClick={() => { const action = statement.status === 'FINALIZED' ? reopenBankStatement : finalizeBankStatement; void action(statement.id).then(() => { toast({ title: statement.status === 'FINALIZED' ? 'Statement reopened' : 'Statement finalized', type: 'success' }); setRefreshKey((key) => key + 1); onRefresh(); }).catch((error) => toast({ title: 'Statement update failed', message: error.message, type: 'error' })); }}>{statement.status === 'FINALIZED' ? 'Reopen' : 'Finalize'}</Button>}</div>)}</div>
      <ReconciliationMatcher statements={statements} bookEntries={gl.entries} canReconcile={canReconcile} onMatch={(sid, vid) => { void matchBankStatementLine(sid, vid).then(() => { toast({ title: 'Statement line matched', type: 'success' }); setRefreshKey((key) => key + 1); }).catch((error) => toast({ title: 'Match failed', message: error.message, type: 'error' })); }} onUnmatch={(sid) => { void unmatchBankStatementLine(sid).then(() => { toast({ title: 'Statement line unmatched', type: 'info' }); setRefreshKey((key) => key + 1); }).catch((error) => toast({ title: 'Unmatch failed', message: error.message, type: 'error' })); }} />
    </>}
    {preview && <div className="rounded-xl border border-border bg-surface p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><div className="font-semibold text-text-primary">Import Preview</div><div className="text-xs text-text-secondary">{preview.totalRows} rows detected. No accounting or database changes have been made.</div></div><div className="flex gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => { setPreview(null); setPendingFile(null); }}>Cancel</Button><Button type="button" size="sm" variant="primary" disabled={!preview.valid} onClick={() => void confirmImport().catch((error) => toast({ title: 'Import failed', message: error.message, type: 'error' }))}>Confirm Import</Button></div></div>{preview.errors?.length > 0 && <div className="mt-3 space-y-1 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-600">{preview.errors.slice(0, 20).map((error: any, index: number) => <div key={`${error.row}-${index}`}>Excel row {error.row || 'summary'}: {error.message}</div>)}</div>}{preview.preview?.length > 0 && <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-border"><table className="w-full text-xs"><thead><tr className="border-b border-border text-left text-text-secondary"><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Description</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Credit</th><th className="p-2 text-right">Balance</th></tr></thead><tbody>{preview.preview.slice(0, 20).map((line: any, index: number) => <tr key={index} className="border-b border-border last:border-0"><td className="p-2">{line.transactionDate}</td><td className="p-2">{line.reference || '—'}</td><td className="max-w-xs truncate p-2">{line.description}</td><td className="p-2 text-right">{line.debit || '—'}</td><td className="p-2 text-right">{line.credit || '—'}</td><td className="p-2 text-right">{line.runningBalance ?? '—'}</td></tr>)}</tbody></table></div>}</div>}
  </div>;
}
