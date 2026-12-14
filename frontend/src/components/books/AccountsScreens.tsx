"use client";

import React, { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { exportToExcel, formatINR, getJournalTotals } from "@/components/accounting/format";
import { AccountSelect } from "@/components/accounting/AccountSelect";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Download, Pencil, Plus, Power, Printer, RefreshCw, Trash2 } from "lucide-react";

const GROUP_ORDER = [
  { key: "ASSET", label: "Assets" },
  { key: "LIABILITY", label: "Liabilities" },
  { key: "EQUITY", label: "Equity" },
  { key: "INCOME", label: "Income" },
  { key: "EXPENSE", label: "Expenses" },
];

export function ChartOfAccountsScreen({ canCreate, canEdit, canDelete, canExportPrint = true, onOpenLedger }: { canCreate?: boolean; canEdit: boolean; canDelete?: boolean; canExportPrint?: boolean; onOpenLedger: (accountId: string) => void }) {
  const allowCreate = canCreate ?? canEdit;
  const allowDelete = canDelete ?? canEdit;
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
      const res = await apiFetch("/accounting/chart-of-accounts", {
        params: { includeInactive: "true" },
      });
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
        setSearch("");
        setGroupFilter(form.group);
        toast({ type: "success", title: "Account created" });
      }
      setModalOpen(false);
      await loadAccounts();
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

  const deleteAccount = async (acc: any) => {
    if (!window.confirm(`Delete ${acc.name}? Only unused custom accounts can be deleted.`)) return;
    try {
      await apiFetch(`/accounting/chart-of-accounts/${acc.id}`, { method: "DELETE" });
      toast({ type: "success", title: "Account deleted" });
      loadAccounts();
    } catch (err: any) {
      toast({ type: "error", title: "Cannot delete account", message: err.message });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Chart of Accounts</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={loadAccounts} icon={<RefreshCw className="h-3.5 w-3.5" />}>
            Refresh
          </Button>
          {allowCreate && (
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
                      <th className="w-32 px-4 py-2 text-right">Balance</th>
                      <th className="w-24 px-4 py-2 text-center">Status</th>
                      {(canEdit || canDelete) && <th className="w-32 px-4 py-2 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {groupAccounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                        <td className="px-4 py-2 font-mono text-accent">{acc.code}</td>
                        <td className="px-4 py-2 font-medium text-text-primary">
                          <button type="button" onClick={() => onOpenLedger(acc.id)} className={`text-inherit transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none ${acc.parentId ? "pl-4 text-text-secondary" : ""}`} title="View account ledger">
                            {acc.parentId ? "↳ " : ""}
                            {acc.name}
                            {acc.isBank && <span className="ml-1 inline-flex items-center rounded-full border border-accent/20 bg-accent/5 px-2 py-0.5 text-[11px] font-medium text-accent">Bank</span>}
                            {!acc.isBank && acc.isCash && <span className="ml-1 inline-flex items-center rounded-full border border-accent/20 bg-accent/5 px-2 py-0.5 text-[11px] font-medium text-accent">Cash</span>}
                          </button>
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-medium">
                          {formatINR(acc.balance ?? acc.netBalance ?? 0)}
                        </td>
                        <td className="px-4 py-2 text-center">
                          <Badge size="sm" variant={acc.isActive ? "success" : "neutral"}>
                            {acc.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        {(canEdit || allowDelete) && (
                          <td className="px-4 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && <Button size="sm" variant="ghost" onClick={() => openEdit(acc)} className="h-7 w-7 p-0 text-accent hover:text-accent/80" title="Edit account" aria-label="Edit account">
                                <Pencil className="h-3.5 w-3.5 text-accent" />
                              </Button>}
                              {canEdit && !acc.isSystem && (
                                <>
                                  {allowDelete && <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => toggleActive(acc)}
                                    className={`h-7 w-7 p-0 ${acc.isActive ? "text-amber-600 hover:text-amber-700" : "text-emerald-600 hover:text-emerald-700"}`}
                                    title={acc.isActive ? "Deactivate account" : "Activate account"}
                                    aria-label={acc.isActive ? "Deactivate account" : "Activate account"}
                                  >
                                    <Power className={`h-3.5 w-3.5 ${acc.isActive ? "text-amber-600" : "text-emerald-600"}`} />
                                  </Button>}
                                  {allowDelete && <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => deleteAccount(acc)}
                                    className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700"
                                    title="Delete account"
                                    aria-label="Delete account"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                                  </Button>}
                                </>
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

export function GeneralLedgerScreen({ initialAccountId, canExportPrint = true }: { initialAccountId?: string; canExportPrint?: boolean } = {}) {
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
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  useEffect(() => {
    apiFetch("/accounting/chart-of-accounts", {
      params: { includeInactive: "true" },
    })
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.data || [];
        setAccounts(list);
        if (initialAccountId && list.some((account: any) => account.id === initialAccountId)) {
          setAccountId(initialAccountId);
        } else if (list[0]?.id) {
          setAccountId(list[0].id);
        }
      })
      .catch(() => {});
  }, [initialAccountId]);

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

  useAutoRefresh(() => {
    if (accountId) return loadLedger(accountId);
  }, { enabled: Boolean(accountId) });

  const openVoucher = async (voucherId: string) => {
    try {
      const v = await apiFetch(`/books/vouchers/${voucherId}`);
      setSelectedVoucher(v);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load voucher", message: err.message });
    }
  };

  const sortedEntries = useMemo(() => {
    const entries = ledger?.entries || [];
    return sortOrder === "oldest" ? [...entries].reverse() : entries;
  }, [ledger?.entries, sortOrder]);

  const handleExport = () => {
    if (!sortedEntries.length) return;
    exportToExcel(
      `general-ledger-${ledger.account?.code || "account"}.xlsx`,
      ["Date", "Voucher", "Type", "Narration", "Source Doc", "Debit", "Credit", "Running Balance"],
      sortedEntries.map((e: any) => [
        e.date,
        e.voucherNumber,
        e.voucherType,
        e.narration,
        e.sourceDocNumber || "",
        Number(e.debit || 0),
        Number(e.credit || 0),
        Number(e.runningBalance || 0),
      ]),
    );
  };

  return (
    <div className="accounting-print-root financial-statement-printable space-y-4">
      <div className="financial-statement-print-toolbar flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">General Ledger</h2>
        </div>
        <div className="flex items-center gap-2">
          {canExportPrint && <Button size="sm" variant="secondary" onClick={handleExport} icon={<Download className="h-3.5 w-3.5" />}>
            Export Excel
          </Button>}
          {canExportPrint && <Button size="sm" variant="secondary" onClick={() => window.print()} icon={<Printer className="h-3.5 w-3.5" />}>
            Print
          </Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-text-secondary">Account</label>
          <AccountSelect
            accounts={accounts}
            includeInactive
            value={accountId}
            onChange={setAccountId}
            placeholder="Search or select account..."
          />
        </div>
        <CalendarPicker mode="date" label="From Date" value={from} onChange={setFrom} className="h-9" />
        <CalendarPicker mode="date" label="To Date" value={to} onChange={setTo} className="h-9" />
        <Select
          label="Sort"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
          options={[
            { value: "newest", label: "Newest to Oldest" },
            { value: "oldest", label: "Oldest to Newest" },
          ]}
        />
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
              {!sortedEntries.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-tertiary">
                    No ledger entries found for the selected account and date range.
                  </td>
                </tr>
              ) : (
                sortedEntries.map((row: any) => (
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
        maxWidth={
          (ledger?.account?.code === "1020" ||
            ledger?.account?.systemKey === "INVENTORY" ||
            String(ledger?.account?.name || "").toLowerCase() === "inventory") &&
          selectedVoucher?.inventoryBreakdown?.items?.length
            ? "3xl"
            : "lg"
        }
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
                {(() => {
                  const totals = getJournalTotals(selectedVoucher.lines || []);
                  return <tr className="border-t border-border bg-surface-secondary/50 font-semibold"><td className="px-3 py-2" colSpan={1}>Total</td><td className="px-3 py-2 text-right font-mono">{formatINR(totals.totalDebit)}</td><td className="px-3 py-2 text-right font-mono">{formatINR(totals.totalCredit)}</td></tr>;
                })()}
              </tbody>
            </table>
            {(() => {
              const totals = getJournalTotals(selectedVoucher.lines || []);
              return <Badge size="sm" variant={totals.isBalanced ? "success" : "danger"}>{totals.isBalanced ? "Journal Balanced" : "Journal Unbalanced"}</Badge>;
            })()}

            {(ledger?.account?.code === "1020" ||
              ledger?.account?.systemKey === "INVENTORY" ||
              String(ledger?.account?.name || "").toLowerCase() === "inventory") &&
              selectedVoucher.inventoryBreakdown?.items?.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-text-primary">
                    Inventory Stock &amp; Cost Breakdown · {selectedVoucher.inventoryBreakdown.documentNumber}
                  </div>
                  <div className="text-[11px] text-text-secondary">
                    Total Qty:{" "}
                    <strong className="font-mono text-text-primary">
                      {selectedVoucher.inventoryBreakdown.totalQty}
                    </strong>{" "}
                    · Total Stock Cost:{" "}
                    <strong className="font-mono text-text-primary">
                      {formatINR(selectedVoucher.inventoryBreakdown.totalCost)}
                    </strong>
                  </div>
                </div>
                <div className="overflow-x-auto rounded border border-border">
                  <table className="w-full text-xs">
                    <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
                      <tr>
                        <th className="px-3 py-2 text-left">Product / SKU</th>
                        <th className="px-3 py-2 text-left">Branch</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Unit Cost</th>
                        <th className="px-3 py-2 text-right">Stock Cost</th>
                        <th className="px-3 py-2 text-right">Remaining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {selectedVoucher.inventoryBreakdown.items.map((item: any, idx: number) => {
                        const isReturn = String(item.movementType || "").includes("RETURN") || String(item.movementType || "").startsWith("IN_");
                        return (
                          <tr key={`${item.sku}-${idx}`}>
                            <td className="px-3 py-2">
                              <div className="font-medium text-text-primary">{item.productName}</div>
                              <div className="font-mono text-[11px] text-text-tertiary">{item.sku}</div>
                            </td>
                            <td className="px-3 py-2 text-text-secondary">{item.branchName}</td>
                            <td className="px-3 py-2 text-right font-mono">
                              {isReturn ? `+${item.quantity}` : `−${item.quantity}`}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{formatINR(item.unitCost)}</td>
                            <td className="px-3 py-2 text-right font-mono font-medium text-text-primary">
                              {formatINR(item.totalCost)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-text-secondary">
                              <div>{item.remainingQty}</div>
                              <div className="text-[11px] text-text-tertiary">
                                {formatINR(item.remainingValue)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="border-t border-border bg-surface-secondary/50 font-semibold">
                        <td className="px-3 py-2" colSpan={2}>Total</td>
                        <td className="px-3 py-2 text-right font-mono">
                          {selectedVoucher.inventoryBreakdown.totalQty}
                        </td>
                        <td className="px-3 py-2" />
                        <td className="px-3 py-2 text-right font-mono">
                          {formatINR(selectedVoucher.inventoryBreakdown.totalCost)}
                        </td>
                        <td className="px-3 py-2" />
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function CashBankBookScreen({ canExportPrint = true }: { canExportPrint?: boolean }) {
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
  const [selectedVoucher, setSelectedVoucher] = useState<any | null>(null);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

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

  const loadCashBankLedger = () => {
    if (!accountId) return;
    setLoading(true);
    apiFetch("/accounting/general-ledger", { params: { accountId, from, to } })
      .then((res) => setLedger(res))
      .catch((err: any) =>
        toast({ type: "error", title: "Failed to load Cash & Bank Book", message: err.message }),
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCashBankLedger();
  }, [accountId, from, to]);

  useAutoRefresh(loadCashBankLedger, { enabled: Boolean(accountId) });

  const openVoucher = async (voucherId: string) => {
    try {
      const voucher = await apiFetch(`/books/vouchers/${voucherId}`);
      setSelectedVoucher(voucher);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load voucher", message: err.message });
    }
  };

  const sortedEntries = useMemo(() => {
    const entries = ledger?.entries || [];
    return sortOrder === "oldest" ? [...entries].reverse() : entries;
  }, [ledger?.entries, sortOrder]);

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
    <div className="accounting-print-root space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Cash &amp; Bank Book</h2>
        </div>
        {canExportPrint && <Button size="sm" variant="secondary" onClick={() => window.print()} icon={<Printer className="h-3.5 w-3.5" />}>
          Print
        </Button>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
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
        <CalendarPicker mode="date" label="From Date" value={from} onChange={setFrom} className="h-9" />
        <CalendarPicker mode="date" label="To Date" value={to} onChange={setTo} className="h-9" />
        <Select
          label="Sort"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
          options={[
            { value: "newest", label: "Newest to Oldest" },
            { value: "oldest", label: "Oldest to Newest" },
          ]}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border/80 bg-slate-50/70 p-3 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">Opening Balance</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(totals.opening)}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-emerald-50/50 p-3 dark:bg-emerald-950/20">
          <div className="text-[11px] uppercase text-emerald-700 dark:text-emerald-400">Money In</div>
          <div className="mt-1 font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            {formatINR(totals.totalIn)}
          </div>
        </div>
        <div className="rounded-lg border border-border/80 bg-amber-50/50 p-3 dark:bg-amber-950/20">
          <div className="text-[11px] uppercase text-amber-700 dark:text-amber-400">Money Out</div>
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
                <th className="px-4 py-2.5 text-right">Money In</th>
                <th className="px-4 py-2.5 text-right">Money Out</th>
                <th className="px-4 py-2.5 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {!sortedEntries.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-tertiary">
                    No cash/bank entries for the selected period.
                  </td>
                </tr>
              ) : (
                sortedEntries.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-2 whitespace-nowrap">{new Date(row.date).toLocaleDateString()}</td>
                    <td className="px-4 py-2 whitespace-nowrap font-mono">
                      <button
                        type="button"
                        onClick={() => openVoucher(row.voucherId)}
                        className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                        title={`View ${row.voucherNumber}`}
                      >
                        {row.voucherNumber}
                      </button>
                    </td>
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

      <Modal
        isOpen={Boolean(selectedVoucher)}
        onClose={() => setSelectedVoucher(null)}
        title={`Source Transaction · ${selectedVoucher?.entryNumber || ""}`}
        maxWidth={
          (ledger?.account?.code === "1020" ||
            ledger?.account?.systemKey === "INVENTORY" ||
            String(ledger?.account?.name || "").toLowerCase() === "inventory") &&
          selectedVoucher?.inventoryBreakdown?.items?.length
            ? "3xl"
            : "lg"
        }
      >
        {selectedVoucher && (() => {
          const totals = getJournalTotals(selectedVoucher.lines || []);
          return (
            <div className="space-y-3 text-xs">
              <div className="flex justify-between text-text-secondary">
                <span>Date: {new Date(selectedVoucher.date).toLocaleDateString()}</span>
                <Badge size="sm" variant={selectedVoucher.status === "REVERSED" ? "danger" : "success"}>
                  {selectedVoucher.status}
                </Badge>
              </div>
              <p className="font-medium text-text-primary">{selectedVoucher.narration || "—"}</p>
              <div className="overflow-x-auto rounded border border-border">
                <table className="w-full text-xs">
                  <thead className="border-b border-border bg-slate-50 dark:bg-surface-secondary">
                    <tr>
                      <th className="px-3 py-2 text-left">Account</th>
                      <th className="px-3 py-2 text-left">Notes</th>
                      <th className="px-3 py-2 text-right">Debit</th>
                      <th className="px-3 py-2 text-right">Credit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {(selectedVoucher.lines || []).map((line: any) => (
                      <tr key={line.id}>
                        <td className="px-3 py-2 font-medium text-text-primary">{line.account?.code || "—"} · {line.account?.name || "Account"}</td>
                        <td className="px-3 py-2 text-text-secondary">{line.notes || "—"}</td>
                        <td className="px-3 py-2 text-right font-mono">{Number(line.debit || 0) > 0 ? formatINR(line.debit) : "—"}</td>
                        <td className="px-3 py-2 text-right font-mono">{Number(line.credit || 0) > 0 ? formatINR(line.credit) : "—"}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-border bg-surface-secondary/50 font-semibold">
                      <td className="px-3 py-2" colSpan={2}>Total</td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(totals.totalDebit)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(totals.totalCredit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <Badge size="sm" variant={totals.isBalanced ? "success" : "danger"}>
                  {totals.isBalanced ? "Journal Balanced" : "Journal Unbalanced"}
                </Badge>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
