'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AccountingState } from '@/services/accounting/accounting.service';
import { loadFinancialStatement } from '@/services/accounting/accounting-api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Download, Printer, CheckCircle2, AlertTriangle, Search } from 'lucide-react';
import { exportToExcel, formatINR } from '../format';

export type StatementMode = 'TRIAL_BALANCE' | 'PROFIT_LOSS' | 'BALANCE_SHEET' | 'CASH_FLOW';

interface FinancialStatementsViewProps {
  mode: StatementMode;
  state: AccountingState;
  branchId: string;
  onOpenLedger: (accountId: string) => void;
}

export function FinancialStatementsView({
  mode,
  state,
  branchId,
  onOpenLedger,
}: FinancialStatementsViewProps) {
  const [fromDate, setFromDate] = useState(state.financialYears.find((year) => year.isActive)?.startDate?.slice(0, 10) || new Date(new Date().getFullYear(), 3, 1).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [financialYearId, setFinancialYearId] = useState(state.financialYears.find((year) => year.isActive)?.id || '');
  const [report, setReport] = useState<any>(null);
  const [accountSearch, setAccountSearch] = useState('');
  const [accountGroup, setAccountGroup] = useState('ALL');

  useEffect(() => {
    let cancelled = false;
    void loadFinancialStatement(mode, { from: fromDate, to: toDate, branchId, financialYearId: financialYearId || undefined })
      .then((next) => { if (!cancelled) setReport(next); })
      .catch(() => { if (!cancelled) setReport(null); });
    return () => { cancelled = true; };
  }, [mode, fromDate, toDate, branchId, financialYearId, state]);

  const tb: { rows: any[]; totalDebit: number; totalCredit: number; isBalanced: boolean } = report?.kind === 'TRIAL_BALANCE' ? report : { rows: [], totalDebit: 0, totalCredit: 0, isBalanced: true };
  const trialBalanceGroups = useMemo(
    () => [...new Set(tb.rows.map((row) => String(row.groupName || 'Other')))].sort((a, b) => a.localeCompare(b)),
    [tb.rows],
  );
  const filteredTrialBalanceRows = useMemo(() => {
    const query = accountSearch.trim().toLowerCase();
    return tb.rows.filter((row) => {
      const group = String(row.groupName || 'Other');
      const matchesGroup = accountGroup === 'ALL' || group === accountGroup;
      const matchesSearch = !query || String(row.name || '').toLowerCase().includes(query) || String(row.code || '').toLowerCase().includes(query);
      return matchesGroup && matchesSearch;
    });
  }, [accountGroup, accountSearch, tb.rows]);
  const filteredTrialBalanceTotals = useMemo(
    () => ({
      debit: filteredTrialBalanceRows.reduce((sum, row) => sum + Number(row.closingDebit || 0), 0),
      credit: filteredTrialBalanceRows.reduce((sum, row) => sum + Number(row.closingCredit || 0), 0),
    }),
    [filteredTrialBalanceRows],
  );
  const filteredTrialBalanceDifference = Math.abs(
    filteredTrialBalanceTotals.debit - filteredTrialBalanceTotals.credit,
  );
  const filteredTrialBalanceIsBalanced = filteredTrialBalanceDifference < 0.01;
  const pl: { incomeRows: any[]; expenseRows: any[]; totalIncome: number; cogs: number; grossProfit: number; operatingExpenses: number; netProfit: number } = report?.kind === 'PROFIT_LOSS' ? report : { incomeRows: [], expenseRows: [], totalIncome: 0, cogs: 0, grossProfit: 0, operatingExpenses: 0, netProfit: 0 };
  const bs: { assets: any[]; liabilities: any[]; equity: any[]; currentYearEarnings: number; totalAssets: number; totalLiabilities: number; totalEquity: number; totalLiabilitiesAndEquity: number; isMatched: boolean } = report?.kind === 'BALANCE_SHEET' ? report : { assets: [], liabilities: [], equity: [], currentYearEarnings: 0, totalAssets: 0, totalLiabilities: 0, totalEquity: 0, totalLiabilitiesAndEquity: 0, isMatched: true };
  const cf: { openingCash: number; operatingInflow: number; operatingOutflow: number; netOperating: number; investingFlow: number; financingFlow: number; closingCash: number } = report?.kind === 'CASH_FLOW' ? report : { openingCash: 0, operatingInflow: 0, operatingOutflow: 0, netOperating: 0, investingFlow: 0, financingFlow: 0, closingCash: 0 };

  const titleMap: Record<StatementMode, string> = {
    TRIAL_BALANCE: 'Trial Balance',
    PROFIT_LOSS: 'Profit & Loss Statement',
    BALANCE_SHEET: 'Balance Sheet',
    CASH_FLOW: 'Cash Flow Statement',
  };

  const handleExcel = () => {
    if (mode === 'TRIAL_BALANCE') {
      exportToExcel(
        'trial-balance.xlsx',
        ['Code', 'Account', 'Type', 'Opening Dr', 'Opening Cr', 'Period Dr', 'Period Cr', 'Closing Dr', 'Closing Cr'],
        filteredTrialBalanceRows.map((r) => [
          r.code,
          r.name,
          r.type,
          r.openingDebit,
          r.openingCredit,
          r.periodDebit,
          r.periodCredit,
          r.closingDebit,
          r.closingCredit,
        ]),
      );
    } else if (mode === 'PROFIT_LOSS') {
      exportToExcel(
        'profit-and-loss.xlsx',
        ['Section', 'Account', 'Amount'],
        [
          ...pl.incomeRows.map((r) => ['Income', `${r.code} ${r.name}`, r.amount]),
          ...pl.expenseRows.map((r) => ['Expense', `${r.code} ${r.name}`, r.amount]),
          ['Summary', 'Net Profit', pl.netProfit],
        ],
      );
    } else if (mode === 'BALANCE_SHEET') {
      exportToExcel(
        'balance-sheet.xlsx',
        ['Section', 'Account', 'Amount'],
        [
          ...bs.assets.map((r) => ['Asset', `${r.code} ${r.name}`, r.amount]),
          ...bs.liabilities.map((r) => ['Liability', `${r.code} ${r.name}`, r.amount]),
          ...bs.equity.map((r) => ['Equity', `${r.code} ${r.name}`, r.amount]),
          ['Equity', 'Current Year Earnings', bs.currentYearEarnings],
        ],
      );
    } else {
      exportToExcel(
        'cash-flow.xlsx',
        ['Item', 'Amount'],
        [
          ['Opening Cash & Bank', cf.openingCash],
          ['Operating Inflows', cf.operatingInflow],
          ['Operating Outflows', -cf.operatingOutflow],
          ['Net Operating Cash Flow', cf.netOperating],
          ['Investing Cash Flow', cf.investingFlow],
          ['Financing Cash Flow', cf.financingFlow],
          ['Closing Cash & Bank', cf.closingCash],
        ],
      );
    }
  };

  return (
    <div className="accounting-print-root financial-statement-printable space-y-4">
      <div className="accounting-action-bar financial-statement-print-toolbar justify-between">
        <div>
          <h2 className="text-lg font-bold text-text-primary">{titleMap[mode]}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={financialYearId} onChange={(event) => setFinancialYearId(event.target.value)} className="accounting-native-select h-9 rounded-lg border border-border bg-surface px-3 text-xs text-text-primary" aria-label="Financial year">
            <option value="">Custom date range</option>
            {state.financialYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.isClosed ? ' · Closed' : ''}</option>)}
          </select>
          {(mode === 'PROFIT_LOSS' || mode === 'CASH_FLOW') ? (
            <CalendarPicker
              mode="range"
              from={fromDate}
              to={toDate}
              onChange={({ from, to }) => {
                setFromDate(from);
                setToDate(to);
              }}
              aria-label="Financial statement date range"
              className="w-64"
            />
          ) : (
            <CalendarPicker
              mode="date"
              value={toDate}
              onChange={setToDate}
              aria-label="Financial statement date"
              className="w-36"
            />
          )}
          <Button type="button" variant="outline" size="sm" onClick={handleExcel}>
            <Download className="mr-1.5 h-4 w-4" /> Excel
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print
          </Button>
        </div>
      </div>
      <div className="financial-statement-print-period hidden text-xs text-text-secondary">
        Reporting period: {fromDate} to {toDate}
      </div>

      {mode === 'TRIAL_BALANCE' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {filteredTrialBalanceIsBalanced ? (
              <Badge variant="success">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Balanced: Dr = Cr (
                {formatINR(filteredTrialBalanceTotals.debit)})
              </Badge>
            ) : (
              <Badge variant="danger">
                <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Out of balance by{' '}
                {formatINR(filteredTrialBalanceDifference)}
              </Badge>
            )}
            <span className="text-xs text-text-secondary">
              Showing {filteredTrialBalanceRows.length} of {tb.rows.length} accounts
            </span>
          </div>
          <div className="financial-statement-print-toolbar grid grid-cols-1 items-center gap-3 rounded-xl border border-border bg-surface-secondary/50 p-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-tertiary" />
              <Input
                value={accountSearch}
                onChange={(event) => setAccountSearch(event.target.value)}
                placeholder="Search account name or code..."
                className="pl-9"
                aria-label="Search trial balance accounts"
              />
            </div>
            <select
              value={accountGroup}
              onChange={(event) => setAccountGroup(event.target.value)}
              className="accounting-native-select h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary"
              aria-label="Filter trial balance by account group"
            >
              <option value="ALL">All account groups</option>
              {trialBalanceGroups.map((group) => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full min-w-[680px] table-fixed text-left text-sm">
              <colgroup>
                <col className="w-28" />
                <col />
                <col className="w-44" />
                <col className="w-40" />
                <col className="w-40" />
              </colgroup>
              <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Account</th>
                  <th className="px-3 py-2.5">Group</th>
                  <th className="px-3 py-2.5 text-right">Closing Debit</th>
                  <th className="px-3 py-2.5 text-right">Closing Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTrialBalanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-text-tertiary">
                      No accounts match the current search or group filter.
                    </td>
                  </tr>
                ) : filteredTrialBalanceRows.map((r) => (
                  <tr key={r.accountId} className="hover:bg-surface-secondary/40">
                    <td className="px-3 py-2 font-mono text-xs text-text-tertiary">{r.code}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenLedger(r.accountId)}
                        className="font-medium text-accent hover:underline"
                      >
                        {r.name}
                      </button>
                    </td>
                    <td className="truncate px-3 py-2 text-xs text-text-secondary" title={r.groupName}>{r.groupName}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {r.closingDebit > 0 ? formatINR(r.closingDebit) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {r.closingCredit > 0 ? formatINR(r.closingCredit) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border bg-surface-secondary/70 font-semibold">
                <tr>
                    <td colSpan={3} className="px-3 py-2.5 text-right">
                    Totals
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{formatINR(filteredTrialBalanceTotals.debit)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{formatINR(filteredTrialBalanceTotals.credit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {mode === 'PROFIT_LOSS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-xs text-text-secondary">Total Income</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-600">
                {formatINR(pl.totalIncome)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-xs text-text-secondary">COGS</div>
              <div className="mt-1 font-mono text-lg font-bold text-text-primary">
                {formatINR(pl.cogs)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-xs text-text-secondary">Gross Profit</div>
              <div className="mt-1 font-mono text-lg font-bold text-text-primary">
                {formatINR(pl.grossProfit)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-xs text-text-secondary">Net Profit</div>
              <div
                className={`mt-1 font-mono text-lg font-bold ${
                  pl.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-500'
                }`}
              >
                {formatINR(pl.netProfit)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-3 text-sm font-bold text-text-primary">Income</h3>
              <div className="divide-y divide-border text-sm">
                {pl.incomeRows.map((r) => (
                  <div key={r.id} className="flex justify-between py-2">
                    <span className="text-text-primary">
                      {r.code} — {r.name}
                    </span>
                    <span className="font-mono font-medium">{formatINR(r.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-3 font-bold">
                  <span>Total Income</span>
                  <span className="font-mono">{formatINR(pl.totalIncome)}</span>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-3 text-sm font-bold text-text-primary">Expenses</h3>
              <div className="divide-y divide-border text-sm">
                {pl.expenseRows.map((r) => (
                  <div key={r.id} className="flex justify-between py-2">
                    <span className="text-text-primary">
                      {r.code} — {r.name}
                    </span>
                    <span className="font-mono font-medium">{formatINR(r.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-3 font-bold">
                  <span>Total Expenses (incl. COGS)</span>
                  <span className="font-mono">
                    {formatINR(pl.cogs + pl.operatingExpenses)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'BALANCE_SHEET' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {bs.isMatched ? (
              <Badge variant="success">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Assets = Liabilities + Equity (
                {formatINR(bs.totalAssets)})
              </Badge>
            ) : (
              <Badge variant="danger">
                <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Difference:{' '}
                {formatINR(Math.abs(bs.totalAssets - bs.totalLiabilitiesAndEquity))}
              </Badge>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-3 text-sm font-bold text-text-primary">Assets</h3>
              <div className="divide-y divide-border text-sm">
                {bs.assets.map((r) => (
                  <div key={r.accountId} className="flex justify-between py-2">
                    <span>
                      {r.code} — {r.name}
                    </span>
                    <span className="font-mono">{formatINR(r.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-3 font-bold">
                  <span>Total Assets</span>
                  <span className="font-mono">{formatINR(bs.totalAssets)}</span>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-3 text-sm font-bold text-text-primary">Liabilities & Equity</h3>
              <div className="divide-y divide-border text-sm">
                {bs.liabilities.map((r) => (
                  <div key={r.accountId} className="flex justify-between py-2">
                    <span>
                      {r.code} — {r.name}
                    </span>
                    <span className="font-mono">{formatINR(r.amount)}</span>
                  </div>
                ))}
                {bs.equity.map((r) => (
                  <div key={r.accountId} className="flex justify-between py-2">
                    <span>
                      {r.code} — {r.name}
                    </span>
                    <span className="font-mono">{formatINR(r.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2 text-accent">
                  <span>Current Period Earnings</span>
                  <span className="font-mono">{formatINR(bs.currentYearEarnings)}</span>
                </div>
                <div className="flex justify-between pt-3 font-bold">
                  <span>Total Liabilities & Equity</span>
                  <span className="font-mono">{formatINR(bs.totalLiabilitiesAndEquity)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'CASH_FLOW' && (
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="divide-y divide-border text-sm">
            <div className="flex justify-between py-2.5">
              <span className="text-text-secondary">Opening Cash & Bank Balance</span>
              <span className="font-mono font-semibold">{formatINR(cf.openingCash)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span>Operating Cash Inflows</span>
              <span className="font-mono text-emerald-600">+{formatINR(cf.operatingInflow)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span>Operating Cash Outflows</span>
              <span className="font-mono text-rose-500">-{formatINR(cf.operatingOutflow)}</span>
            </div>
            <div className="flex justify-between py-2.5 font-medium">
              <span>Net Cash from Operating Activities</span>
              <span className="font-mono">{formatINR(cf.netOperating)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span>Net Cash from Investing Activities (Fixed Assets)</span>
              <span className="font-mono">{formatINR(cf.investingFlow)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span>Net Cash from Financing Activities (Loans / Capital)</span>
              <span className="font-mono">{formatINR(cf.financingFlow)}</span>
            </div>
            <div className="flex justify-between py-3 text-base font-bold text-accent">
              <span>Closing Cash & Bank Balance</span>
              <span className="font-mono">{formatINR(cf.closingCash)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
