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
import { Download, Pencil, Plus, Printer, RefreshCw, Shield } from "lucide-react";

const GROUP_ORDER = [
  { key: "ASSET", label: "Assets" },
  { key: "LIABILITY", label: "Liabilities" },
  { key: "EQUITY", label: "Equity" },
  { key: "INCOME", label: "Income" },
  { key: "EXPENSE", label: "Expenses" },
];

export function ChartOfAccountsScreen({ canEdit }: { canEdit: boolean }) {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    group: "ASSET",
    parentId: "",
    isCash: false,
    isBank: false,
    isActive: true,
  });

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/accounting/chart-of-accounts");
      setAccounts(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load accounts", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (groupFilter !== "ALL" && acc.group !== groupFilter) return false;
      if (q) {
        return (
          String(acc.code || "").toLowerCase().includes(q) ||
          String(acc.name || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [accounts, search, groupFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      code: "",
      name: "",
      group: "ASSET",
      parentId: "",
      isCash: false,
      isBank: false,
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (acc: any) => {
    setEditing(acc);
    setForm({
      code: acc.code || "",
      name: acc.name || "",
      group: acc.group || "ASSET",
      parentId: acc.parentId || "",
      isCash: Boolean(acc.isCash),
      isBank: Boolean(acc.isBank),
      isActive: acc.isActive !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/accounting/chart-of-accounts/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: form.name.trim(),
            parentId: form.parentId || undefined,
            isActive: form.isActive,
          }),
        });
        toast({ type: "success", title: "Account updated" });
      } else {
        await apiFetch("/accounting/chart-of-accounts", {
          method: "POST",
          body: JSON.stringify({
            code: form.code.trim(),
            name: form.name.trim(),
            group: form.group,
            parentId: form.parentId || undefined,
            isCash: form.isCash,
            isBank: form.isBank,
          }),
        });
        toast({ type: "success", title: "Account created" });
      }
      setModalOpen(false);
      loadAccounts();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to save account", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (acc: any) => {
    try {
      const action = acc.isActive ? "deactivate" : "activate";
      await apiFetch(`/accounting/chart-of-accounts/${acc.id}/${action}`, {
        method: "POST",
      });
      toast({
        type: "success",
        title: acc.isActive ? "Account deactivated" : "Account activated",
      });
      loadAccounts();
    } catch (err: any) {
      toast({ type: "error", title: "Action failed", message: err.message });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Chart of Accounts</h2>
          <p className="text-xs text-text-secondary">
            Grouped account hierarchy for Assets, Liabilities, Equity, Income, and Expenses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={loadAccounts} icon={<RefreshCw className="h-3.5 w-3.5" />}>
            Refresh
          </Button>
          {canEdit && (
            <Button size="sm" variant="primary" onClick={openAdd} icon={<Plus className="h-3.5 w-3.5" />}>
              Add Account
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-64">
          <Input
            placeholder="Search by code or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-40">
          <Select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            options={[
              { value: "ALL", label: "All Types" },
              ...GROUP_ORDER.map((g) => ({ value: g.key, label: g.label })),
            ]}
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          {GROUP_ORDER.filter((g) => groupFilter === "ALL" || g.key === groupFilter).map((group) => {
            const groupAccounts = filtered.filter((a) => a.group === group.key);
            if (groupAccounts.length === 0) return null;
            return (
              <div key={group.key} className="overflow-hidden rounded-lg border border-border/80 bg-white dark:bg-surface">
                <div className="flex items-center justify-between border-b border-border/70 bg-slate-50/80 px-4 py-2 dark:bg-surface-secondary/50">
                  <span className="text-xs font-semibold uppercase tracking-wider text-text-primary">
                    {group.label}
                  </span>
                  <span className="text-[11px] text-text-tertiary">{groupAccounts.length} accounts</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border/60 text-[11px] uppercase text-text-tertiary">
                    <tr>
                      <th className="w-24 px-4 py-2">Code</th>
                      <th className="px-4 py-2">Account Name</th>
                      <th className="w-28 px-4 py-2">Flags</th>
                      <th className="w-32 px-4 py-2 text-right">Balance</th>
                      <th className="w-24 px-4 py-2 text-center">Status</th>
                      {canEdit && <th className="w-32 px-4 py-2 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {groupAccounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                        <td className="px-4 py-2 font-mono text-accent">{acc.code}</td>
                        <td className="px-4 py-2 font-medium text-text-primary">
                          <span className={acc.parentId ? "pl-4 text-text-secondary" : ""}>
                            {acc.parentId ? "↳ " : ""}
                            {acc.name}
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-1">
                            {acc.isSystem && (
                              <Badge size="sm" variant="neutral">
                                <Shield className="mr-1 inline h-2.5 w-2.5" />
                                System
                              </Badge>
                            )}
                            {acc.isCash && <Badge size="sm" variant="accent">Cash</Badge>}
                            {acc.isBank && <Badge size="sm" variant="accent">Bank</Badge>}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-medium">
                          {formatINR(acc.balance ?? acc.netBalance ?? 0)}
                        </td>
                        <td className="px-4 py-2 text-center">
                          <Badge size="sm" variant={acc.isActive ? "success" : "neutral"}>
                            {acc.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        {canEdit && (
                          <td className="px-4 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button size="sm" variant="ghost" onClick={() => openEdit(acc)} className="h-7 px-2 text-xs">
                                <Pencil className="h-3 w-3" />
                              </Button>
                              {!acc.isSystem && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => toggleActive(acc)}
                                  className="h-7 px-2 text-xs"
                                >
                                  {acc.isActive ? "Deactivate" : "Activate"}
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Account · ${editing.code}` : "Add Account"}
        maxWidth="md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Account Code *"
              value={form.code}
              disabled={Boolean(editing)}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="e.g. 5120"
              required
            />
            <Select
              label="Account Type *"
              value={form.group}
              disabled={Boolean(editing)}
              onChange={(e) => setForm({ ...form, group: e.target.value })}
              options={GROUP_ORDER.map((g) => ({ value: g.key, label: g.label }))}
            />
          </div>
          <Input
            label="Account Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Office Supplies"
            required
          />
          <Select
            label="Parent Account (Optional)"
            value={form.parentId}
            onChange={(e) => setForm({ ...form, parentId: e.target.value })}
            options={[
              { value: "", label: "None (Top-level)" },
              ...accounts
                .filter((a) => a.group === form.group && a.id !== editing?.id)
                .map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
            ]}
          />
          {!editing && form.group === "ASSET" && (
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isCash}
                  onChange={(e) => setForm({ ...form, isCash: e.target.checked, isBank: false })}
                />
                <span>Cash Account</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isBank}
                  onChange={(e) => setForm({ ...form, isBank: e.target.checked, isCash: false })}
                />
                <span>Bank Account</span>
              </label>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save Account
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function GeneralLedgerScreen() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [ledger, setLedger] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState<any | null>(null);

  useEffect(() => {
    apiFetch("/accounting/chart-of-accounts")
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.data || [];
        setAccounts(list);
        if (list[0]?.id) setAccountId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const loadLedger = async (targetAccountId = accountId) => {
    if (!targetAccountId) return;
    setLoading(true);
    try {
      const res = await apiFetch("/accounting/general-ledger", {
        params: { accountId: targetAccountId, from, to },
      });
      setLedger(res);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load ledger", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accountId) loadLedger(accountId);
  }, [accountId, from, to]);

  const openVoucher = async (voucherId: string) => {
    try {
      const v = await apiFetch(`/books/vouchers/${voucherId}`);
      setSelectedVoucher(v);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load voucher", message: err.message });
    }
  };

  const handleExport = () => {
    if (!ledger?.entries?.length) return;
    exportToCsv(
      `general-ledger-${ledger.account?.code || "account"}.csv`,
      ["Date", "Voucher No", "Description", "Debit", "Credit", "Running Balance"],
      ledger.entries.map((e: any) => [
        new Date(e.date).toLocaleDateString(),
        e.voucherNumber,
        e.narration,
        Number(e.debit || 0),
        Number(e.credit || 0),
        Number(e.runningBalance || 0),
      ]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">General Ledger</h2>
          <p className="text-xs text-text-secondary">
            Account-wise chronological transactions with running balance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleExport} icon={<Download className="h-3.5 w-3.5" />}>
            Export Excel/CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => window.print()} icon={<Printer className="h-3.5 w-3.5" />}>
            Print / PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div className="sm:col-span-2">
          <Select
            label="Account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            options={accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))}
          />
        </div>
        <Input label="From Date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To Date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {ledger && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
            <div className="text-[11px] uppercase text-text-tertiary">Opening Balance</div>
            <div className="mt-1 font-mono text-sm font-semibold text-text-primary">
              {formatINR(ledger.openingBalance || 0)}
            </div>
          </div>
          <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
            <div className="text-[11px] uppercase text-text-tertiary">Closing Balance</div>
            <div className="mt-1 font-mono text-sm font-semibold text-text-primary">
              {formatINR(ledger.closingBalance || 0)}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/80 bg-white dark:bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Voucher No</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5 text-right">Debit</th>
                <th className="px-4 py-2.5 text-right">Credit</th>
                <th className="px-4 py-2.5 text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {!ledger?.entries?.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-tertiary">
                    No ledger entries found for the selected account and date range.
                  </td>
                </tr>
              ) : (
                ledger.entries.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-2 whitespace-nowrap">{new Date(row.date).toLocaleDateString()}</td>
                    <td className="px-4 py-2 whitespace-nowrap font-mono">
                      <button
                        type="button"
                        onClick={() => openVoucher(row.voucherId)}
                        className="text-accent hover:underline"
                      >
                        {row.voucherNumber}
                      </button>
                    </td>
                    <td className="px-4 py-2 text-text-primary">{row.narration}</td>
                    <td className="px-4 py-2 text-right font-mono">{Number(row.debit) > 0 ? formatINR(row.debit) : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono">{Number(row.credit) > 0 ? formatINR(row.credit) : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold">{formatINR(row.runningBalance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={Boolean(selectedVoucher)}
        onClose={() => setSelectedVoucher(null)}
        title={`Source Transaction · ${selectedVoucher?.entryNumber || ""}`}
        maxWidth="lg"
      >
        {selectedVoucher && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between text-text-secondary">
              <span>Date: {new Date(selectedVoucher.date).toLocaleDateString()}</span>
              <Badge size="sm" variant={selectedVoucher.status === "REVERSED" ? "danger" : "success"}>
                {selectedVoucher.status}
              </Badge>
            </div>
            <p className="text-text-primary font-medium">{selectedVoucher.narration}</p>
            <table className="w-full border border-border rounded text-xs">
              <thead className="bg-slate-50 border-b border-border dark:bg-surface-secondary">
                <tr>
                  <th className="px-3 py-2 text-left">Account</th>
                  <th className="px-3 py-2 text-right">Debit</th>
                  <th className="px-3 py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {(selectedVoucher.lines || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2">
                      {l.account?.code} · {l.account?.name}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{formatINR(l.debit)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatINR(l.credit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function CashBankBookScreen() {
  const { toast } = useToast();
  const [cashBankAccounts, setCashBankAccounts] = useState<any[]>([]);
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [ledger, setLedger] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch("/accounting/chart-of-accounts")
      .then((res) => {
        const list = (Array.isArray(res) ? res : res?.data || []).filter(
          (a: any) => a.isCash || a.isBank,
        );
        setCashBankAccounts(list);
        if (list[0]?.id) setAccountId(list[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!accountId) return;
    setLoading(true);
    apiFetch("/accounting/general-ledger", { params: { accountId, from, to } })
      .then((res) => setLedger(res))
      .catch((err: any) =>
        toast({ type: "error", title: "Failed to load Cash & Bank Book", message: err.message }),
      )
      .finally(() => setLoading(false));
  }, [accountId, from, to]);

  const totals = useMemo(() => {
    const entries = ledger?.entries || [];
    const totalIn = entries.reduce((s: number, e: any) => s + Number(e.debit || 0), 0);
    const totalOut = entries.reduce((s: number, e: any) => s + Number(e.credit || 0), 0);
    return {
      opening: Number(ledger?.openingBalance || 0),
      totalIn,
      totalOut,
      closing: Number(ledger?.closingBalance || 0),
    };
  }, [ledger]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Cash &amp; Bank Book</h2>
          <p className="text-xs text-text-secondary">
            Filtered view of General Ledger for Cash and Bank accounts.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div className="sm:col-span-2">
          <Select
            label="Cash / Bank Account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            options={cashBankAccounts.map((a) => ({
              value: a.id,
              label: `${a.code} · ${a.name} (${a.isCash ? "Cash" : "Bank"})`,
            }))}
          />
        </div>
        <Input label="From Date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To Date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Opening Balance</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(totals.opening)}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-emerald-50/50 p-3 dark:bg-emerald-950/20">
          <div className="text-[11px] uppercase text-emerald-700 dark:text-emerald-400">Total In (Receipt)</div>
          <div className="mt-1 font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            {formatINR(totals.totalIn)}
          </div>
        </div>
        <div className="rounded-lg border border-border/80 bg-amber-50/50 p-3 dark:bg-amber-950/20">
          <div className="text-[11px] uppercase text-amber-700 dark:text-amber-400">Total Out (Payment)</div>
          <div className="mt-1 font-mono text-sm font-semibold text-amber-700 dark:text-amber-400">
            {formatINR(totals.totalOut)}
          </div>
        </div>
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Closing Balance</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(totals.closing)}</div>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/80 bg-white dark:bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Voucher No</th>
                <th className="px-4 py-2.5">Particulars</th>
                <th className="px-4 py-2.5 text-right">Receipt (In)</th>
                <th className="px-4 py-2.5 text-right">Payment (Out)</th>
                <th className="px-4 py-2.5 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {!ledger?.entries?.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-tertiary">
                    No cash/bank entries for the selected period.
                  </td>
                </tr>
              ) : (
                ledger.entries.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-2 whitespace-nowrap">{new Date(row.date).toLocaleDateString()}</td>
                    <td className="px-4 py-2 whitespace-nowrap font-mono text-accent">{row.voucherNumber}</td>
                    <td className="px-4 py-2 text-text-primary">{row.narration}</td>
                    <td className="px-4 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {Number(row.debit) > 0 ? formatINR(row.debit) : "—"}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-amber-700 dark:text-amber-400">
                      {Number(row.credit) > 0 ? formatINR(row.credit) : "—"}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-semibold">{formatINR(row.runningBalance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
