"use client";

import React, { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { exportToCsv, formatINR } from "@/components/accounting/format";
import {
  CheckCircle2,
  Download,
  Printer,
  RotateCcw,
  Upload,
} from "lucide-react";

const today = () => new Date().toISOString().slice(0, 10);

export function BankReconciliationScreen({ canEdit }: { canEdit: boolean }) {
  const { toast } = useToast();
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [accountId, setAccountId] = useState("");
  const [statementDate, setStatementDate] = useState(today());
  const [statementBalance, setStatementBalance] = useState("");
  const [bookBalance, setBookBalance] = useState(0);
  const [entries, setEntries] = useState<any[]>([]);
  const [statements, setStatements] = useState<any[]>([]);
  const [clearedMap, setClearedMap] = useState<Record<string, { cleared: boolean; clearedDate: string }>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch("/accounting/chart-of-accounts")
      .then((res) => {
        const list = (Array.isArray(res) ? res : res?.data || []).filter((a: any) => a.isBank);
        setBankAccounts(list);
        if (list[0]?.id) setAccountId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const loadReconciliation = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const [ledgerRes, recRes] = await Promise.all([
        apiFetch("/accounting/general-ledger", {
          params: { accountId, to: statementDate },
        }),
        apiFetch("/accounting/bank-reconciliation", {
          params: { accountId, asOf: statementDate },
        }).catch(() => null),
      ]);
      setBookBalance(Number(ledgerRes?.closingBalance || 0));
      setEntries(ledgerRes?.entries || []);
      setStatements(recRes?.statements || []);
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load reconciliation", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accountId) loadReconciliation();
  }, [accountId, statementDate]);

  const unclearedTotal = useMemo(() => {
    return entries.reduce((sum, entry) => {
      if (clearedMap[entry.id]?.cleared) return sum;
      return sum + Number(entry.debit || 0) - Number(entry.credit || 0);
    }, 0);
  }, [entries, clearedMap]);

  const enteredStatementBal = Number(statementBalance || 0);
  const clearedBookBalance = bookBalance - unclearedTotal;
  const difference = enteredStatementBal - clearedBookBalance;

  const handleSaveAndLock = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const clearedLines = entries
        .filter((e) => clearedMap[e.id]?.cleared)
        .map((e) => ({
          date: clearedMap[e.id]?.clearedDate || statementDate,
          description: e.narration,
          amount: Number(e.debit || 0) - Number(e.credit || 0),
          reference: e.voucherNumber,
        }));
      await apiFetch("/accounting/bank-statements", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          statementDate,
          closingBalance: enteredStatementBal,
          lines: clearedLines,
        }),
      });
      toast({ type: "success", title: "Bank reconciliation saved & locked" });
      loadReconciliation();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to save reconciliation", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleUndoLatest = async () => {
    const latest = statements[0];
    if (!latest || !canEdit) return;
    try {
      await apiFetch(`/accounting/bank-statements/${latest.id}/reopen`, { method: "POST" });
      toast({ type: "success", title: "Latest reconciliation reopened" });
      loadReconciliation();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to undo reconciliation", message: err.message });
    }
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = text
      .split(/\r?\n/)
      .slice(1)
      .map((r) => r.split(","))
      .filter((cols) => cols.length >= 2);
    const nextCleared: Record<string, { cleared: boolean; clearedDate: string }> = { ...clearedMap };
    let matchedCount = 0;
    rows.forEach(([csvDate, , csvAmt]) => {
      const targetAmt = Math.abs(Number(csvAmt || 0));
      const match = entries.find((entry) => {
        if (nextCleared[entry.id]?.cleared) return false;
        const entryAmt = Math.abs(Number(entry.debit || 0) - Number(entry.credit || 0));
        return Math.abs(entryAmt - targetAmt) < 0.01;
      });
      if (match) {
        nextCleared[match.id] = { cleared: true, clearedDate: csvDate?.trim() || statementDate };
        matchedCount++;
      }
    });
    setClearedMap(nextCleared);
    toast({ type: "success", title: `Auto-matched ${matchedCount} entries from CSV` });
    e.target.value = "";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Bank Reconciliation</h2>
          <p className="text-xs text-text-secondary">
            Match book entries against your bank statement and lock reconciled periods.
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-surface-secondary dark:bg-surface">
              <Upload className="h-3.5 w-3.5" />
              Import Statement CSV
              <input type="file" accept=".csv" className="hidden" onChange={handleCsvImport} />
            </label>
            {statements[0] && (
              <Button size="sm" variant="secondary" onClick={handleUndoLatest} icon={<RotateCcw className="h-3.5 w-3.5" />}>
                Undo Latest
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              loading={saving}
              disabled={Math.abs(difference) > 0.01 || statementBalance === ""}
              onClick={handleSaveAndLock}
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
            >
              Save &amp; Lock
            </Button>
          </div>
        )}
      </div>

      {!canEdit && (
        <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-xs text-text-secondary">
          Admin or Accountant permission is required to finalize or undo bank reconciliations.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Select
          label="Bank Account"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          options={bankAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))}
        />
        <Input label="Statement Closing Date" type="date" value={statementDate} onChange={(e) => setStatementDate(e.target.value)} />
        <Input
          label="Bank Statement Closing Balance (₹)"
          type="number"
          step="0.01"
          placeholder="0.00"
          value={statementBalance}
          onChange={(e) => setStatementBalance(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Balance as per Books</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(bookBalance)}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Uncleared Items</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(unclearedTotal)}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Balance as per Bank</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(enteredStatementBal)}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Difference</div>
          <div
            className={`mt-1 font-mono text-sm font-semibold ${
              Math.abs(difference) < 0.01 ? "text-emerald-600" : "text-danger"
            }`}
          >
            {formatINR(difference)}
          </div>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/80 bg-white dark:bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="w-12 px-4 py-2.5 text-center">Cleared</th>
                <th className="px-4 py-2.5">Book Date</th>
                <th className="px-4 py-2.5">Voucher No</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Cleared Date</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-tertiary">
                    No book entries found for this bank account.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const state = clearedMap[entry.id] || { cleared: false, clearedDate: statementDate };
                  const net = Number(entry.debit || 0) - Number(entry.credit || 0);
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                      <td className="px-4 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={state.cleared}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setClearedMap({
                              ...clearedMap,
                              [entry.id]: { cleared: e.target.checked, clearedDate: state.clearedDate },
                            })
                          }
                        />
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap">{new Date(entry.date).toLocaleDateString()}</td>
                      <td className="px-4 py-2 font-mono text-accent">{entry.voucherNumber}</td>
                      <td className="px-4 py-2 text-text-primary">{entry.narration}</td>
                      <td className="px-4 py-2">
                        <input
                          type="date"
                          disabled={!state.cleared || !canEdit}
                          value={state.clearedDate}
                          onChange={(e) =>
                            setClearedMap({
                              ...clearedMap,
                              [entry.id]: { cleared: state.cleared, clearedDate: e.target.value },
                            })
                          }
                          className="rounded border border-border px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-4 py-2 text-right font-mono font-semibold">{formatINR(net)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PartyBalanceScreen({
  mode,
  onActionClick,
}: {
  mode: "CUSTOMER" | "SUPPLIER";
  onActionClick: (partyId: string) => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [asOf, setAsOf] = useState(today());
  const [statementParty, setStatementParty] = useState<any | null>(null);
  const [statementRows, setStatementRows] = useState<any[]>([]);

  const isCustomer = mode === "CUSTOMER";

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(isCustomer ? "/accounting/receivables" : "/accounting/payables", {
        params: { asOf },
      });
      setRows(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      toast({ type: "error", title: `Failed to load ${isCustomer ? "receivables" : "payables"}`, message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [asOf, mode]);

  const groupedParties = useMemo(() => {
    const map = new Map<
      string,
      {
        partyId: string;
        partyName: string;
        totalInvoiced: number;
        totalSettled: number;
        outstanding: number;
        overdueAmount: number;
        oldestDueDate: string | null;
      }
    >();

    rows.forEach((r) => {
      const key = r.partyId;
      const existing = map.get(key) || {
        partyId: key,
        partyName: r.party?.name || (isCustomer ? "Customer" : "Supplier"),
        totalInvoiced: 0,
        totalSettled: 0,
        outstanding: 0,
        overdueAmount: 0,
        oldestDueDate: null,
      };
      const bal = Number(r.balance || 0);
      existing.totalInvoiced += Number(r.total || 0);
      existing.totalSettled += Number(r.paid || 0);
      existing.outstanding += bal;
      if (bal > 0 && Number(r.overdueDays || 0) > 0) {
        existing.overdueAmount += bal;
      }
      if (bal > 0 && r.dueDate) {
        const d = String(r.dueDate).slice(0, 10);
        if (!existing.oldestDueDate || d < existing.oldestDueDate) {
          existing.oldestDueDate = d;
        }
      }
      map.set(key, existing);
    });

    const q = search.trim().toLowerCase();
    return Array.from(map.values()).filter((p) => {
      if (overdueOnly && p.overdueAmount <= 0) return false;
      if (q && !p.partyName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, search, overdueOnly, isCustomer]);

  const summary = useMemo(() => {
    return groupedParties.reduce(
      (acc, p) => ({
        totalOutstanding: acc.totalOutstanding + p.outstanding,
        totalOverdue: acc.totalOverdue + p.overdueAmount,
      }),
      { totalOutstanding: 0, totalOverdue: 0 },
    );
  }, [groupedParties]);

  const openStatement = async (party: any) => {
    setStatementParty(party);
    try {
      const res = await apiFetch("/accounting/party-ledger", {
        params: { partyType: mode, partyId: party.partyId },
      });
      setStatementRows(res?.entries || res || []);
    } catch {
      setStatementRows([]);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">
            {isCustomer ? "Receivables (Customers)" : "Payables (Suppliers)"}
          </h2>
          <p className="text-xs text-text-secondary">
            {isCustomer
              ? "Outstanding customer invoices, overdue balances, and statements."
              : "Outstanding supplier bills, due dates, and statements."}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            exportToCsv(
              isCustomer ? "receivables.csv" : "payables.csv",
              ["Name", "Total Invoiced", "Total Settled", "Outstanding", "Oldest Due Date"],
              groupedParties.map((p) => [
                p.partyName,
                p.totalInvoiced,
                p.totalSettled,
                p.outstanding,
                p.oldestDueDate || "",
              ]),
            )
          }
          icon={<Download className="h-3.5 w-3.5" />}
        >
          Export
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">
            {isCustomer ? "Total Receivable" : "Total Payable"}
          </div>
          <div className="mt-1 font-mono text-base font-semibold text-text-primary">
            {formatINR(summary.totalOutstanding)}
          </div>
        </div>
        <div className="rounded-lg border border-danger/30 bg-red-50/50 p-3 dark:bg-red-950/20">
          <div className="text-[11px] uppercase text-danger">Overdue Amount</div>
          <div className="mt-1 font-mono text-base font-semibold text-danger">
            {formatINR(summary.totalOverdue)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-64">
          <Input
            placeholder={`Search ${isCustomer ? "customer" : "supplier"}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-40">
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </div>
        <label className="flex items-center gap-1.5 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
          />
          <span>Overdue only</span>
        </label>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/80 bg-white dark:bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="px-4 py-2.5">{isCustomer ? "Customer Name" : "Supplier Name"}</th>
                <th className="px-4 py-2.5 text-right">{isCustomer ? "Total Invoiced" : "Total Billed"}</th>
                <th className="px-4 py-2.5 text-right">{isCustomer ? "Total Received" : "Total Paid"}</th>
                <th className="px-4 py-2.5 text-right">Outstanding Amount</th>
                <th className="px-4 py-2.5">Oldest Due Date</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {groupedParties.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-tertiary">
                    No outstanding {isCustomer ? "receivables" : "payables"} found.
                  </td>
                </tr>
              ) : (
                groupedParties.map((p) => (
                  <tr key={p.partyId} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-2.5 font-medium">
                      <button type="button" onClick={() => openStatement(p)} className="text-accent hover:underline">
                        {p.partyName}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatINR(p.totalInvoiced)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-text-secondary">{formatINR(p.totalSettled)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatINR(p.outstanding)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {p.oldestDueDate ? (
                        <span className={p.overdueAmount > 0 ? "text-danger font-medium" : ""}>
                          {new Date(p.oldestDueDate).toLocaleDateString()}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant="primary" onClick={() => onActionClick(p.partyId)} className="h-7 px-2.5 text-xs">
                        {isCustomer ? "Receive Payment" : "Make Payment"}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={Boolean(statementParty)}
        onClose={() => setStatementParty(null)}
        title={`${isCustomer ? "Customer" : "Supplier"} Statement · ${statementParty?.partyName || ""}`}
        maxWidth="2xl"
      >
        <div className="space-y-3">
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => window.print()} icon={<Printer className="h-3.5 w-3.5" />}>
              Print / PDF
            </Button>
          </div>
          <div className="max-h-96 overflow-y-auto rounded border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-slate-50 text-[11px] uppercase dark:bg-surface-secondary">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Document</th>
                  <th className="px-3 py-2 text-right">Debit</th>
                  <th className="px-3 py-2 text-right">Credit</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {statementRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-text-tertiary">
                      No statement entries found.
                    </td>
                  </tr>
                ) : (
                  statementRows.map((row: any, i: number) => (
                    <tr key={row.id || i}>
                      <td className="px-3 py-2">{new Date(row.date).toLocaleDateString()}</td>
                      <td className="px-3 py-2 font-mono">{row.voucherNumber || row.narration}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(row.debit || 0)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(row.credit || 0)}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">{formatINR(row.runningBalance || 0)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function ReceivablesScreen({ onReceivePayment }: { onReceivePayment: (customerId: string) => void }) {
  return <PartyBalanceScreen mode="CUSTOMER" onActionClick={onReceivePayment} />;
}

export function PayablesScreen({ onMakePayment }: { onMakePayment: (supplierId: string) => void }) {
  return <PartyBalanceScreen mode="SUPPLIER" onActionClick={onMakePayment} />;
}
