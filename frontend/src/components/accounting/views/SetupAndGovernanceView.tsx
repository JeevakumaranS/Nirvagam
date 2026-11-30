'use client';

import React, { useMemo, useState } from 'react';
import { AccountingState, accountingService } from '@/services/accounting/accounting.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';
import { Lock, Unlock, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';

export type GovernanceMode = 'OPENING_BALANCES' | 'PERIOD_LOCK' | 'RECON_HEALTH' | 'SETTINGS';

interface SetupAndGovernanceViewProps {
  mode: GovernanceMode;
  state: AccountingState;
  actor: string;
  canManageOpening: boolean;
  canLockPeriod: boolean;
  canEditSettings: boolean;
  onRefresh: () => void;
}

export function SetupAndGovernanceView({
  mode,
  state,
  actor,
  canManageOpening,
  canLockPeriod,
  canEditSettings,
  onRefresh,
}: SetupAndGovernanceViewProps) {
  const { toast } = useToast();
  const [openingEdits, setOpeningEdits] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    state.accounts.forEach((a) => {
      map[a.id] = String(a.openingBalance);
    });
    return map;
  });
  const [openingDate, setOpeningDate] = useState(state.settings.openingBalancesDate);
  const [fyName, setFyName] = useState('FY 2027-28');
  const [fyStart, setFyStart] = useState('2027-04-01');
  const [fyEnd, setFyEnd] = useState('2028-03-31');

  const healthItems = useMemo(() => accountingService.getReconciliationHealth(), [state]);

  const handleSaveOpening = (finalise: boolean) => {
    try {
      const updates = Object.entries(openingEdits).map(([accountId, val]) => ({
        accountId,
        openingBalance: Number(val || 0),
      }));
      const res = accountingService.saveOpeningBalances(updates, openingDate, finalise);
      toast({
        title: finalise ? 'Opening balances finalised' : 'Opening balances saved',
        message: `Offset in Opening Balance Equity: ${formatINR(res.equityOffset)}`,
        type: 'success',
      });
      onRefresh();
    } catch (err) {
      toast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to save opening balances',
        type: 'error',
      });
    }
  };

  if (mode === 'OPENING_BALANCES') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-text-primary">Opening Balance Management</h2>
            <p className="text-xs text-text-secondary">
              Any difference is automatically balanced against Opening Balance Equity (3020).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              className="w-40"
            />
            {canManageOpening && !state.settings.openingBalancesFinalised && (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => handleSaveOpening(false)}>
                  Save Draft
                </Button>
                <Button type="button" size="sm" onClick={() => handleSaveOpening(true)}>
                  Finalise Opening Balances
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2">Normal</th>
                <th className="px-3 py-2 text-right">Opening Balance (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {state.accounts.map((acc) => (
                <tr key={acc.id}>
                  <td className="px-3 py-2 font-mono text-xs text-text-tertiary">{acc.code}</td>
                  <td className="px-3 py-2 text-text-primary">{acc.name}</td>
                  <td className="px-3 py-2 text-xs text-text-secondary">{acc.normalBalance}</td>
                  <td className="px-3 py-2 text-right">
                    <Input
                      type="number"
                      disabled={
                        !canManageOpening ||
                        state.settings.openingBalancesFinalised ||
                        acc.id === 'acc-3300'
                      }
                      value={
                        acc.id === 'acc-3300'
                          ? String(acc.openingBalance)
                          : openingEdits[acc.id] ?? '0'
                      }
                      onChange={(e) =>
                        setOpeningEdits((prev) => ({ ...prev, [acc.id]: e.target.value }))
                      }
                      className="ml-auto w-36 text-right font-mono"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'PERIOD_LOCK') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-text-primary">
            Financial Years & Period Locking
          </h2>
          <p className="text-xs text-text-secondary">
            Posting into locked periods or closed financial years is blocked by the accounting engine.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <h3 className="text-sm font-bold text-text-primary">Financial Years</h3>
            {state.financialYears.map((fy) => (
              <div
                key={fy.id}
                className="flex items-center justify-between rounded-lg border border-border p-3 text-sm"
              >
                <div>
                  <div className="font-semibold text-text-primary">{fy.name}</div>
                  <div className="text-xs text-text-secondary">
                    {fy.startDate} to {fy.endDate}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={fy.isClosed ? 'danger' : fy.isActive ? 'success' : 'outline'}>
                    {fy.isClosed ? 'Closed' : fy.isActive ? 'Active' : 'Open'}
                  </Badge>
                  {canLockPeriod && !fy.isClosed && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!window.confirm(`Close ${fy.name}? This locks all periods.`)) return;
                        accountingService.closeFinancialYear(fy.id);
                        toast({ title: `${fy.name} closed`, type: 'success' });
                        onRefresh();
                      }}
                    >
                      Close FY
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {canLockPeriod && (
              <div className="flex flex-wrap gap-2 pt-2">
                <Input value={fyName} onChange={(e) => setFyName(e.target.value)} className="w-32" />
                <Input type="date" value={fyStart} onChange={(e) => setFyStart(e.target.value)} className="w-36" />
                <Input type="date" value={fyEnd} onChange={(e) => setFyEnd(e.target.value)} className="w-36" />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    accountingService.createFinancialYear(fyName, fyStart, fyEnd);
                    toast({ title: 'Financial year created', type: 'success' });
                    onRefresh();
                  }}
                >
                  Add FY
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
            <h3 className="text-sm font-bold text-text-primary">Accounting Periods</h3>
            {state.periods.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium text-text-primary">{p.name}</span>{' '}
                  <span className="text-xs text-text-tertiary">
                    ({p.startDate} – {p.endDate})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={p.isLocked ? 'danger' : 'success'}>
                    {p.isLocked ? 'Locked' : 'Open'}
                  </Badge>
                  {canLockPeriod && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        accountingService.togglePeriodLock(p.id);
                        toast({
                          title: p.isLocked ? `${p.name} reopened` : `${p.name} locked`,
                          type: 'info',
                        });
                        onRefresh();
                      }}
                    >
                      {p.isLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'RECON_HEALTH') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Reconciliation Health</h2>
          <p className="text-xs text-text-secondary">
            Live tie-out checks across Trial Balance, Balance Sheet, Cash/Bank Books, and AR/AP subledgers.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {healthItems.map((item) => (
            <div key={item.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-text-primary">{item.label}</span>
                {item.status === 'MATCHED' ? (
                  <Badge variant="success">
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Matched
                  </Badge>
                ) : (
                  <Badge variant="warning">
                    <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Diff: {formatINR(item.difference)}
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-text-secondary">{item.detail}</p>
              <div className="mt-2 flex gap-4 font-mono text-xs text-text-tertiary">
                <span>GL/Expected: {formatINR(item.expected)}</span>
                <span>Subledger/Actual: {formatINR(item.actual)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-text-primary">Accounting Settings & Integrations</h2>
        <p className="text-xs text-text-secondary">
          Configure Inventory COGS method, GST defaults, and POS ledger synchronization.
        </p>
      </div>
      <div className="space-y-4 rounded-xl border border-border bg-surface p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-text-primary">Inventory Accounting Method</div>
            <div className="text-xs text-text-secondary">
              Perpetual posts Inventory Dr on purchase and COGS Dr / Inventory Cr on each sale.
            </div>
          </div>
          <select
            disabled={!canEditSettings}
            value={state.settings.inventoryMethod}
            onChange={(e) => {
              accountingService.updateSettings({
                inventoryMethod: e.target.value as 'PERPETUAL' | 'PERIODIC',
              });
              toast({ title: 'Inventory method updated', type: 'success' });
              onRefresh();
            }}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
          >
            <option value="PERPETUAL">Perpetual (Default)</option>
            <option value="PERIODIC">Periodic</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <div className="font-semibold text-text-primary">Sync POS Bills to Ledger</div>
            <div className="text-xs text-text-secondary">
              Reads completed POS bills from shared storage and posts unposted sales vouchers.
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const count = accountingService.syncPosBills(actor);
              toast({
                title: `POS Sync Complete`,
                message: `${count} new POS bills posted to the ledger.`,
                type: 'success',
              });
              onRefresh();
            }}
          >
            <RefreshCw className="mr-1.5 h-4 w-4" /> Sync POS Bills
          </Button>
        </div>

        {canEditSettings && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div>
              <div className="font-semibold text-rose-500">Reset Demo Accounting Data</div>
              <div className="text-xs text-text-secondary">
                Restores the 6-month seeded chart of accounts, vouchers, and bank statements.
              </div>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                if (!window.confirm('Reset all accounting data to initial seeded state?')) return;
                accountingService.resetToSeed();
                toast({ title: 'Accounting data reset', type: 'info' });
                onRefresh();
              }}
            >
              Reset Seed Data
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
