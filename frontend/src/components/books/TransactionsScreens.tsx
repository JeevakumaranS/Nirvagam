"use client";

import React, { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { exportToExcel, formatINR } from "@/components/accounting/format";
import { Download, Info, Plus, RotateCcw, Trash2 } from "lucide-react";

const today = () => new Date().toISOString().slice(0, 10);

export function ReceiptsScreen({
  canCreate,
  canReverse,
  canExportPrint = true,
  prefillCustomerId,
  onPrefillConsumed,
}: {
  canCreate: boolean;
  canReverse: boolean;
  canExportPrint?: boolean;
  prefillCustomerId?: string | null;
  onPrefillConsumed?: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [openInvoices, setOpenInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [customerFilter, setCustomerFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [selectedIncome, setSelectedIncome] = useState<any | null>(null);

  const sortedRows = useMemo(
    () => (sortOrder === "oldest" ? [...rows].reverse() : rows),
    [rows, sortOrder],
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [form, setForm] = useState({
    receiptType: "CUSTOMER_PAYMENT" as "CUSTOMER_PAYMENT" | "OTHER_INCOME",
    date: today(),
    customerId: "",
    incomeAccountId: "",
    amount: "",
    mode: "CASH" as "CASH" | "BANK",
    accountId: "",
    notes: "",
    selectedInvoices: {} as Record<string, string>,
  });

  const cashBankAccounts = useMemo(
    () =>
      accounts.filter((a) =>
        form.mode === "CASH" ? a.isCash : a.isBank,
      ),
    [accounts, form.mode],
  );
  const incomeAccounts = useMemo(
    () => accounts.filter((a) => a.group === "INCOME" && a.isActive !== false),
    [accounts],
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [receiptsRes, accRes, custRes] = await Promise.all([
        apiFetch("/books/receipts", {
          params: {
            ...(search ? { search } : {}),
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
            ...(customerFilter ? { customerId: customerFilter } : {}),
            ...(modeFilter !== "ALL" ? { mode: modeFilter } : {}),
          },
        }),
        apiFetch("/accounting/chart-of-accounts"),
        apiFetch("/customers", { params: { limit: 100 } }),
      ]);
      setRows(Array.isArray(receiptsRes) ? receiptsRes : receiptsRes?.data || []);
      const accList = Array.isArray(accRes) ? accRes : accRes?.data || [];
      setAccounts(accList);
      setCustomers(custRes?.data || custRes || []);
      const defaultCash = accList.find((a: any) => a.isCash)?.id || accList.find((a: any) => a.isBank)?.id || "";
      setForm((prev) => ({
        ...prev,
        accountId: prev.accountId || defaultCash,
      }));
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load income", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [search, from, to, customerFilter, modeFilter]);

  useAutoRefresh(loadData);

  useEffect(() => {
    if (prefillCustomerId && canCreate) {
      setForm((prev) => ({
        ...prev,
        receiptType: "CUSTOMER_PAYMENT",
        customerId: prefillCustomerId,
        selectedInvoices: {},
      }));
      setModalOpen(true);
      onPrefillConsumed?.();
    }
  }, [prefillCustomerId, canCreate]);

  useEffect(() => {
    if (form.receiptType === "CUSTOMER_PAYMENT" && form.customerId) {
      apiFetch("/books/open-invoices", { params: { customerId: form.customerId } })
        .then((res) => setOpenInvoices(Array.isArray(res) ? res : []))
        .catch(() => setOpenInvoices([]));
    } else {
      setOpenInvoices([]);
    }
  }, [form.receiptType, form.customerId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!amt || amt <= 0) {
      toast({ type: "warning", title: "Enter a valid amount" });
      return;
    }
    const allocations = Object.entries(form.selectedInvoices)
      .map(([invoiceId, val]) => ({ invoiceId, amount: Number(val || 0) }))
      .filter((a) => a.amount > 0);
    setSaving(true);
    try {
      await apiFetch("/books/receipts", {
        method: "POST",
        body: JSON.stringify({
          receiptType: form.receiptType,
          date: form.date,
          amount: amt,
          mode: form.mode,
          accountId: form.accountId,
          customerId: form.receiptType === "CUSTOMER_PAYMENT" ? form.customerId : undefined,
          incomeAccountId: form.receiptType === "OTHER_INCOME" ? form.incomeAccountId : undefined,
          notes: form.notes || undefined,
          allocations,
        }),
      });
      toast({ type: "success", title: "Income posted", message: "Ledger entries updated automatically." });
      setModalOpen(false);
      setForm((prev) => ({ ...prev, amount: "", notes: "", selectedInvoices: {} }));
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to save income", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async (row: any) => {
    if (!window.confirm(`Reverse income ${row.voucherNo}? A reversing ledger entry will be created.`)) return;
    try {
      await apiFetch(`/books/vouchers/${row.id}/reverse`, { method: "POST" });
      toast({ type: "success", title: "Income reversed" });
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Reversal failed", message: err.message });
    }
  };

  const openIncome = async (row: any) => {
    try {
      const voucher = await apiFetch(`/books/vouchers/${row.id}`);
      setSelectedIncome(voucher);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load income details", message: err.message });
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Income (Money In)</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              exportToExcel(
                "income.xlsx",
                ["Income No", "Date", "Received From", "Account", "Mode", "Amount", "Status"],
                sortedRows.map((r) => [
                  r.voucherNo,
                  new Date(r.date).toLocaleDateString(),
                  r.partyName,
                  r.accountName,
                  r.mode,
                  Number(r.amount || 0),
                  r.status,
                ]),
              )
            }
            icon={<Download className="h-3.5 w-3.5" />}
          >
            Export Excel
          </Button>
          {canCreate && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => setModalOpen(true)}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              Add Income
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border/70 bg-surface-secondary/30 p-3 sm:grid-cols-2 xl:grid-cols-6">
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Search</label><Input placeholder="Income # or notes..." value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Customer</label><Select value={customerFilter} onChange={(e) => setCustomerFilter(e.target.value)} options={[{ value: "", label: "All Customers" }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} /></div>
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Mode</label><Select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} options={[{ value: "ALL", label: "All Modes" }, { value: "CASH", label: "Cash" }, { value: "BANK", label: "Bank" }]} /></div>
        <CalendarPicker mode="date" label="From Date" value={from} onChange={setFrom} className="h-9" />
        <CalendarPicker mode="date" label="To Date" value={to} onChange={setTo} className="h-9" />
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Sort</label><Select value={sortOrder} onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")} options={[{ value: "newest", label: "Newest to Oldest" }, { value: "oldest", label: "Oldest to Newest" }]} /></div>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="text-xs text-text-secondary">No income recorded yet.</p>
          {canCreate && (
            <Button size="sm" variant="primary" className="mt-3" onClick={() => setModalOpen(true)}>
              Add your first income entry
            </Button>
          )}
        </div>
      ) : (
        <div className="min-w-0 overflow-x-auto rounded-xl border border-border/80 bg-white dark:bg-surface">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
                <tr className="h-11">
                <th className="px-4 py-2.5">Income No</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Received From</th>
                <th className="px-4 py-2.5">Deposit Account</th>
                <th className="px-4 py-2.5">Mode</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                {canReverse && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {sortedRows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                  <td className="px-4 py-3 font-mono">
                    <button
                      type="button"
                      onClick={() => openIncome(r)}
                      className="text-accent transition-transform hover:-translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      title="View income details"
                    >
                      {r.voucherNo}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{new Date(r.date).toLocaleDateString()}</td>
                  <td className="px-4 py-3 font-medium text-text-primary">{r.partyName}</td>
                  <td className="px-4 py-3 text-text-secondary">{r.accountName}</td>
                  <td className="px-4 py-3">{r.mode}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(r.amount)}</td>
                  <td className="px-4 py-3 text-center">
                    <Badge size="sm" variant={r.status === "REVERSED" ? "danger" : "success"}>
                      {r.status}
                    </Badge>
                  </td>
                  {canReverse && (
                    <td className="px-4 py-3 text-right">
                      {r.status !== "REVERSED" && (
                        <Button size="sm" variant="ghost" onClick={() => handleReverse(r)} title="Reverse Income">
                          <RotateCcw className="h-3.5 w-3.5 text-danger" />
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Income (Money In)" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-3">
          <div className="flex gap-2">
            {(["CUSTOMER_PAYMENT", "OTHER_INCOME"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setForm({ ...form, receiptType: t })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  form.receiptType === t
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-white text-text-secondary dark:bg-surface"
                }`}
              >
                {t === "CUSTOMER_PAYMENT" ? "Customer Payment" : "Other Income"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CalendarPicker mode="date" label="Date *" value={form.date} onChange={(date) => setForm({ ...form, date })} required className="h-9" />
            <Input
              label="Amount (₹) *"
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
          </div>

          {form.receiptType === "CUSTOMER_PAYMENT" ? (
            <Select
              label="Received From (Customer) *"
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value, selectedInvoices: {} })}
              required
              options={[
                { value: "", label: "Select customer..." },
                ...customers.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          ) : (
            <Select
              label="Income Account *"
              value={form.incomeAccountId}
              onChange={(e) => setForm({ ...form, incomeAccountId: e.target.value })}
              required
              options={[
                { value: "", label: "Select income account..." },
                ...incomeAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Mode *"
              value={form.mode}
              onChange={(e) => {
                const nextMode = e.target.value as "CASH" | "BANK";
                const firstAcc = accounts.find((a) => (nextMode === "CASH" ? a.isCash : a.isBank));
                setForm({ ...form, mode: nextMode, accountId: firstAcc?.id || "" });
              }}
              options={[
                { value: "CASH", label: "Cash" },
                { value: "BANK", label: "Bank" },
              ]}
            />
            <Select
              label="Deposit To Account *"
              value={form.accountId}
              onChange={(e) => setForm({ ...form, accountId: e.target.value })}
              required
              options={[
                { value: "", label: "Select Cash/Bank account..." },
                ...cashBankAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          </div>

          {form.receiptType === "CUSTOMER_PAYMENT" && openInvoices.length > 0 && (
            <div className="rounded-lg border border-border p-3 space-y-2">
              <div className="text-xs font-medium text-text-primary">Against Invoice (Optional)</div>
              <div className="max-h-36 overflow-y-auto space-y-1.5">
                {openInvoices.map((inv) => {
                  const outstanding = Math.max(0, Number(inv.grandTotal) - Number(inv.paidAmount));
                  return (
                    <div key={inv.id} className="flex items-center justify-between gap-2 text-xs">
                      <span>
                        {inv.invoiceNumber} · Due {formatINR(outstanding)}
                      </span>
                      <input
                        type="number"
                        min="0"
                        max={outstanding}
                        step="0.01"
                        placeholder="0.00"
                        value={form.selectedInvoices[inv.id] || ""}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            selectedInvoices: {
                              ...form.selectedInvoices,
                              [inv.id]: e.target.value,
                            },
                          })
                        }
                        className="w-28 rounded border border-border px-2 py-1 text-right font-mono text-xs"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            className="text-xs text-accent hover:underline"
          >
            {showMore ? "Hide more details" : "More details (Notes)"}
          </button>
          {showMore && (
            <Input
              label="Notes"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional reference or notes"
            />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save Income
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(selectedIncome)}
        onClose={() => setSelectedIncome(null)}
        title={`Income Details · ${selectedIncome?.entryNumber || ""}`}
        maxWidth="lg"
      >
        {selectedIncome && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between text-text-secondary">
              <span>Date: {new Date(selectedIncome.date).toLocaleDateString()}</span>
              <Badge size="sm" variant={selectedIncome.status === "REVERSED" ? "danger" : "success"}>
                {selectedIncome.status}
              </Badge>
            </div>
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-surface-secondary/30 p-3 sm:grid-cols-2">
              <div><span className="text-text-secondary">Narration</span><p className="font-medium text-text-primary">{selectedIncome.narration || "—"}</p></div>
              <div><span className="text-text-secondary">Reference</span><p className="font-medium text-text-primary">{selectedIncome.reference || "—"}</p></div>
              <div><span className="text-text-secondary">Source</span><p className="font-medium text-text-primary">{selectedIncome.sourceType || "—"}</p></div>
            </div>
            <div className="overflow-x-auto rounded border border-border">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-slate-50 dark:bg-surface-secondary">
                  <tr><th className="px-3 py-2 text-left">Account</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th></tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(selectedIncome.lines || []).map((line: any) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2">{line.account?.code} · {line.account?.name}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(line.debit || 0) > 0 ? formatINR(line.debit) : "—"}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(line.credit || 0) > 0 ? formatINR(line.credit) : "—"}</td>
                    </tr>
                  ))}
                  {(() => {
                    const totalDebit = (selectedIncome.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
                    const totalCredit = (selectedIncome.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
                    return <tr className="bg-surface-secondary/50 font-semibold"><td className="px-3 py-2">Total</td><td className="px-3 py-2 text-right font-mono">{formatINR(totalDebit)}</td><td className="px-3 py-2 text-right font-mono">{formatINR(totalCredit)}</td></tr>;
                  })()}
                </tbody>
              </table>
            </div>
            {(() => {
              const totalDebit = (selectedIncome.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
              const totalCredit = (selectedIncome.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
              return <Badge size="sm" variant={totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005 ? "success" : "danger"}>{totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005 ? `Balanced · Dr ${formatINR(totalDebit)} = Cr ${formatINR(totalCredit)}` : `Unbalanced · Dr ${formatINR(totalDebit)} · Cr ${formatINR(totalCredit)}`}</Badge>;
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function PaymentsScreen({
  canCreate,
  canReverse,
  canExportPrint = true,
  prefillSupplierId,
  onPrefillConsumed,
}: {
  canCreate: boolean;
  canReverse: boolean;
  canExportPrint?: boolean;
  prefillSupplierId?: string | null;
  onPrefillConsumed?: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [openBills, setOpenBills] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  const sortedRows = useMemo(
    () => (sortOrder === "oldest" ? [...rows].reverse() : rows),
    [rows, sortOrder],
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<any | null>(null);
  const [form, setForm] = useState({
    paymentType: "SUPPLIER_PAYMENT" as "SUPPLIER_PAYMENT" | "EXPENSE" | "FUND_TRANSFER" | "OTHER",
    date: today(),
    amount: "",
    fromAccountId: "",
    supplierId: "",
    targetAccountId: "",
    notes: "",
    selectedBills: {} as Record<string, string>,
  });

  const cashBankAccounts = useMemo(
    () => accounts.filter((a) => a.isCash || a.isBank),
    [accounts],
  );
  const expenseAccounts = useMemo(
    () => accounts.filter((a) => a.group === "EXPENSE" && a.isActive !== false),
    [accounts],
  );
  const equityPaymentAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.isActive !== false &&
          a.group === "EQUITY",
      ),
    [accounts],
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [payRes, accRes, supRes] = await Promise.all([
        apiFetch("/books/payments", {
          params: {
            ...(search ? { search } : {}),
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
            ...(typeFilter !== "ALL" ? { paymentType: typeFilter } : {}),
          },
        }),
        apiFetch("/accounting/chart-of-accounts"),
        apiFetch("/suppliers", { params: { limit: 100 } }),
      ]);
      setRows(Array.isArray(payRes) ? payRes : payRes?.data || []);
      const accList = Array.isArray(accRes) ? accRes : accRes?.data || [];
      setAccounts(accList);
      setSuppliers(supRes?.data || supRes || []);
      const defaultFrom = accList.find((a: any) => a.isBank)?.id || accList.find((a: any) => a.isCash)?.id || "";
      setForm((prev) => ({ ...prev, fromAccountId: prev.fromAccountId || defaultFrom }));
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load payments", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [search, from, to, typeFilter]);

  useAutoRefresh(loadData);

  useEffect(() => {
    if (prefillSupplierId && canCreate) {
      setForm((prev) => ({
        ...prev,
        paymentType: "SUPPLIER_PAYMENT",
        supplierId: prefillSupplierId,
        selectedBills: {},
      }));
      setModalOpen(true);
      onPrefillConsumed?.();
    }
  }, [prefillSupplierId, canCreate]);

  useEffect(() => {
    if (form.paymentType === "SUPPLIER_PAYMENT" && form.supplierId) {
      apiFetch("/books/open-bills", { params: { supplierId: form.supplierId } })
        .then((res) => setOpenBills(Array.isArray(res) ? res : []))
        .catch(() => setOpenBills([]));
    } else {
      setOpenBills([]);
    }
  }, [form.paymentType, form.supplierId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!amt || amt <= 0) {
      toast({ type: "warning", title: "Enter a valid amount" });
      return;
    }
    const allocations = Object.entries(form.selectedBills)
      .map(([billId, val]) => ({ billId, amount: Number(val || 0) }))
      .filter((a) => a.amount > 0);
    if (form.paymentType === "SUPPLIER_PAYMENT") {
      const totalAllocated = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
      if (allocations.length === 0) {
        toast({ type: "warning", title: "Select an open bill", message: "Choose the bill(s) this supplier payment settles before saving." });
        return;
      }
      if (Math.abs(totalAllocated - amt) > 0.01) {
        toast({ type: "warning", title: "Allocate the full amount", message: `Payment amount is ${formatINR(amt)} but bills total ${formatINR(totalAllocated)}.` });
        return;
      }
    }
    setSaving(true);
    try {
      await apiFetch("/books/payments", {
        method: "POST",
        body: JSON.stringify({
          paymentType: form.paymentType,
          date: form.date,
          amount: amt,
          fromAccountId: form.fromAccountId,
          supplierId: form.paymentType === "SUPPLIER_PAYMENT" ? form.supplierId : undefined,
          targetAccountId: form.paymentType !== "SUPPLIER_PAYMENT" ? form.targetAccountId : undefined,
          notes: form.notes || undefined,
          allocations,
        }),
      });
      toast({ type: "success", title: "Payment posted", message: "Ledger entries updated automatically." });
      setModalOpen(false);
      setForm((prev) => ({ ...prev, amount: "", notes: "", selectedBills: {} }));
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to save payment", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async (row: any) => {
    if (!window.confirm(`Reverse ${row.voucherNo}?`)) return;
    try {
      await apiFetch(`/books/vouchers/${row.id}/reverse`, { method: "POST" });
      toast({ type: "success", title: "Payment reversed" });
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Reversal failed", message: err.message });
    }
  };

  const openPayment = async (row: any) => {
    try {
      const voucher = await apiFetch(`/books/vouchers/${row.id}`);
      setSelectedPayment(voucher);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load payment details", message: err.message });
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Payments (Money Out)</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              exportToExcel(
                "payments.xlsx",
                ["Payment No", "Date", "Type", "Paid To", "Paid From", "Amount", "Status"],
                sortedRows.map((r) => [
                  r.voucherNo,
                  new Date(r.date).toLocaleDateString(),
                  r.paymentType,
                  r.paidTo,
                  r.fromAccountName,
                  Number(r.amount || 0),
                  r.status,
                ]),
              )
            }
            icon={<Download className="h-3.5 w-3.5" />}
          >
            Export Excel
          </Button>
          {canCreate && (
            <Button size="sm" variant="primary" onClick={() => setModalOpen(true)} icon={<Plus className="h-3.5 w-3.5" />}>
              Add Payment
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border/70 bg-surface-secondary/30 p-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Search</label><Input placeholder="Payment # or notes..." value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Payment type</label><Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} options={[{ value: "ALL", label: "All Types" }, { value: "SUPPLIER_PAYMENT", label: "Supplier Payment" }, { value: "EXPENSE", label: "Expense" }, { value: "FUND_TRANSFER", label: "Fund Transfer" }, { value: "OTHER", label: "Other" }]} /></div>
        <CalendarPicker mode="date" label="From Date" value={from} onChange={setFrom} className="h-9" />
        <CalendarPicker mode="date" label="To Date" value={to} onChange={setTo} className="h-9" />
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Sort</label><Select value={sortOrder} onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")} options={[{ value: "newest", label: "Newest to Oldest" }, { value: "oldest", label: "Oldest to Newest" }]} /></div>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="text-xs text-text-secondary">No payments recorded yet.</p>
          {canCreate && (
            <Button size="sm" variant="primary" className="mt-3" onClick={() => setModalOpen(true)}>
              Add your first payment
            </Button>
          )}
        </div>
      ) : (
        <div className="min-w-0 overflow-x-auto rounded-xl border border-border/80 bg-white dark:bg-surface">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
                <tr className="h-11">
                <th className="px-4 py-2.5">Payment No</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Paid To</th>
                <th className="px-4 py-2.5">Paid From</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                {canReverse && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {sortedRows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                  <td className="px-4 py-3 font-mono">
                    <button
                      type="button"
                      onClick={() => openPayment(r)}
                      className="text-accent transition-transform hover:-translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      title="View payment details"
                    >
                      {r.voucherNo}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{new Date(r.date).toLocaleDateString()}</td>
                  <td className="px-4 py-3">{String(r.paymentType).replace(/_/g, " ")}</td>
                  <td className="px-4 py-3 font-medium text-text-primary">{r.paidTo}</td>
                  <td className="px-4 py-3 text-text-secondary">{r.fromAccountName}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(r.amount)}</td>
                  <td className="px-4 py-3 text-center">
                    <Badge size="sm" variant={r.status === "REVERSED" ? "danger" : "success"}>
                      {r.status}
                    </Badge>
                  </td>
                  {canReverse && (
                    <td className="px-4 py-3 text-right">
                      {r.status !== "REVERSED" && (
                        <Button size="sm" variant="ghost" onClick={() => handleReverse(r)} title="Reverse Payment">
                          <RotateCcw className="h-3.5 w-3.5 text-danger" />
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Payment (Money Out)" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "SUPPLIER_PAYMENT", label: "Supplier Payment" },
              { id: "EXPENSE", label: "Expense" },
              { id: "FUND_TRANSFER", label: "Fund Transfer" },
              { id: "OTHER", label: "Other" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    paymentType: t.id as typeof form.paymentType,
                    targetAccountId: "",
                  })
                }
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  form.paymentType === t.id
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-white text-text-secondary dark:bg-surface"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CalendarPicker mode="date" label="Date *" value={form.date} onChange={(date) => setForm({ ...form, date })} required className="h-9" />
            <Input
              label="Amount (₹) *"
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
          </div>

          <Select
            label="Paid From (Cash / Bank) *"
            value={form.fromAccountId}
            onChange={(e) => setForm({ ...form, fromAccountId: e.target.value })}
            required
            options={[
              { value: "", label: "Select Cash/Bank account..." },
              ...cashBankAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
            ]}
          />

          {form.paymentType === "SUPPLIER_PAYMENT" ? (
            <Select
              label="Supplier *"
              value={form.supplierId}
              onChange={(e) => setForm({ ...form, supplierId: e.target.value, selectedBills: {} })}
              required
              options={[
                { value: "", label: "Select supplier..." },
                ...suppliers.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          ) : form.paymentType === "EXPENSE" ? (
            <Select
              label="Expense Account *"
              value={form.targetAccountId}
              onChange={(e) => setForm({ ...form, targetAccountId: e.target.value })}
              required
              options={[
                { value: "", label: "Select expense category..." },
                ...expenseAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          ) : form.paymentType === "FUND_TRANSFER" ? (
            <Select
              label="Transfer To (Cash / Bank) *"
              value={form.targetAccountId}
              onChange={(e) => setForm({ ...form, targetAccountId: e.target.value })}
              required
              options={[
                { value: "", label: "Select destination account..." },
                ...cashBankAccounts
                  .filter((a) => a.id !== form.fromAccountId)
                  .map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          ) : (
            <Select
              label="Target Account *"
              value={form.targetAccountId}
              onChange={(e) => setForm({ ...form, targetAccountId: e.target.value })}
              required
              options={[
                { value: "", label: "Select account..." },
                ...equityPaymentAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          )}

          {form.paymentType === "SUPPLIER_PAYMENT" && (
            <div className="rounded-lg border border-border p-3 space-y-2">
              <div className="text-xs font-medium text-text-primary">Allocate to Open Bills <span className="text-danger">*</span></div>
              <p className="text-[11px] text-text-secondary">Allocate the complete payment amount. Select multiple bills when needed.</p>
              {openBills.length === 0 ? (
                <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">Select a supplier with an outstanding bill before saving this payment.</p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {openBills.map((b) => {
                    const bal = Number(b.balanceAmount || 0);
                    return (
                      <div key={b.id} className="flex items-center justify-between gap-2 text-xs">
                        <span>
                          {b.docNo || b.invoiceNumber} · Bal {formatINR(bal)}
                        </span>
                        <input
                          type="number"
                          min="0"
                          max={bal}
                          step="0.01"
                          placeholder="0.00"
                          value={form.selectedBills[b.id] || ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              selectedBills: { ...form.selectedBills, [b.id]: e.target.value },
                            })
                          }
                          className="w-28 rounded border border-border px-2 py-1 text-right font-mono text-xs"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
              {form.paymentType === "SUPPLIER_PAYMENT" && form.amount && (
                <div className="flex justify-between border-t border-border pt-2 text-xs font-medium">
                  <span>Allocated / Payment</span>
                  <span>{formatINR(Object.values(form.selectedBills).reduce((sum, value) => sum + Number(value || 0), 0))} / {formatINR(Number(form.amount || 0))}</span>
                </div>
              )}
            </div>
          )}

          <Input
            label="Notes"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Optional reference or notes"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save Payment
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(selectedPayment)}
        onClose={() => setSelectedPayment(null)}
        title={`Payment Details · ${selectedPayment?.entryNumber || ""}`}
        maxWidth="lg"
      >
        {selectedPayment && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between text-text-secondary">
              <span>Date: {new Date(selectedPayment.date).toLocaleDateString()}</span>
              <Badge size="sm" variant={selectedPayment.status === "REVERSED" ? "danger" : "success"}>
                {selectedPayment.status}
              </Badge>
            </div>
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-surface-secondary/30 p-3 sm:grid-cols-2">
              <div><span className="text-text-secondary">Narration</span><p className="font-medium text-text-primary">{selectedPayment.narration || "—"}</p></div>
              <div><span className="text-text-secondary">Reference</span><p className="font-medium text-text-primary">{selectedPayment.reference || "—"}</p></div>
              <div><span className="text-text-secondary">Source</span><p className="font-medium text-text-primary">{selectedPayment.sourceType || "—"}</p></div>
            </div>
            <div className="overflow-x-auto rounded border border-border">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-slate-50 dark:bg-surface-secondary">
                  <tr><th className="px-3 py-2 text-left">Account</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th></tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(selectedPayment.lines || []).map((line: any) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2">{line.account?.code} · {line.account?.name}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(line.debit || 0)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(line.credit || 0)}</td>
                    </tr>
                  ))}
                  {(() => {
                    const totalDebit = (selectedPayment.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
                    const totalCredit = (selectedPayment.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
                    return <tr className="bg-surface-secondary/50 font-semibold"><td className="px-3 py-2">Total</td><td className="px-3 py-2 text-right font-mono">{formatINR(totalDebit)}</td><td className="px-3 py-2 text-right font-mono">{formatINR(totalCredit)}</td></tr>;
                  })()}
                </tbody>
              </table>
            </div>
            {(() => {
              const totalDebit = (selectedPayment.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
              const totalCredit = (selectedPayment.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
              return <Badge size="sm" variant={totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005 ? "success" : "danger"}>{totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005 ? `Balanced · Dr ${formatINR(totalDebit)} = Cr ${formatINR(totalCredit)}` : `Unbalanced · Dr ${formatINR(totalDebit)} · Cr ${formatINR(totalCredit)}`}</Badge>;
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function JournalEntriesScreen({ canEdit, canCreate = canEdit, canReverse = canEdit, canExportPrint = true }: { canEdit: boolean; canCreate?: boolean; canReverse?: boolean; canExportPrint?: boolean }) {
  const { toast } = useToast();
  const [journals, setJournals] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedJournal, setSelectedJournal] = useState<any | null>(null);
  const [loadingJournal, setLoadingJournal] = useState(false);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  const sortedJournals = useMemo(
    () => (sortOrder === "oldest" ? [...journals].reverse() : journals),
    [journals, sortOrder],
  );
  const [date, setDate] = useState(today());
  const [narration, setNarration] = useState("");
  const [lines, setLines] = useState([
    { accountId: "", debit: "", credit: "", notes: "" },
    { accountId: "", debit: "", credit: "", notes: "" },
  ]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [jRes, aRes] = await Promise.all([
        apiFetch("/accounting/journals", { params: { limit: 100 } }),
        apiFetch("/accounting/chart-of-accounts"),
      ]);
      setJournals(jRes?.data || jRes || []);
      setAccounts(Array.isArray(aRes) ? aRes : aRes?.data || []);
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load journals", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useAutoRefresh(loadData);

  const totalDebit = lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const isBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBalanced) {
      toast({ type: "warning", title: "Journal Unbalanced", message: "Total Debit must equal Total Credit." });
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/accounting/journals", {
        method: "POST",
        body: JSON.stringify({
          date,
          narration: narration.trim() || "Manual journal adjustment",
          lines: lines
            .filter((l) => l.accountId && (Number(l.debit) > 0 || Number(l.credit) > 0))
            .map((l) => ({
              accountId: l.accountId,
              debit: Number(l.debit || 0),
              credit: Number(l.credit || 0),
              notes: l.notes || undefined,
            })),
        }),
      });
      toast({ type: "success", title: "Journal entry posted" });
      setModalOpen(false);
      setNarration("");
      setLines([
        { accountId: "", debit: "", credit: "", notes: "" },
        { accountId: "", debit: "", credit: "", notes: "" },
      ]);
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to post journal", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async (j: any) => {
    if (!window.confirm(`Reverse journal ${j.entryNumber}?`)) return;
    try {
      await apiFetch(`/books/vouchers/${j.id}/reverse`, { method: "POST" });
      toast({ type: "success", title: "Journal reversed" });
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Reversal failed", message: err.message });
    }
  };

  const viewJournal = async (journal: any) => {
    setLoadingJournal(true);
    try {
      const detail = await apiFetch(`/books/vouchers/${journal.id}`);
      setSelectedJournal(detail);
    } catch (err: any) {
      toast({ type: "error", title: "Unable to load journal", message: err.message });
    } finally {
      setLoadingJournal(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-text-primary">Journal Entries</h2>
            <Badge size="sm" variant="warning">Advanced</Badge>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-44">
            <Select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
              options={[
                { value: "newest", label: "Newest to Oldest" },
                { value: "oldest", label: "Oldest to Newest" },
              ]}
            />
          </div>
          {canCreate && (
            <Button size="sm" variant="primary" onClick={() => setModalOpen(true)} icon={<Plus className="h-3.5 w-3.5" />}>
              New Journal Entry
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
        <Info className="h-4 w-4 shrink-0" />
        <span>Use only for manual corrections and adjustments. Regular sales, purchases, income, and payments post automatically.</span>
      </div>

      {!canEdit && (
        <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-xs text-text-secondary">
          Admin or Accountant permission is required to create or reverse manual Journal Entries.
        </div>
      )}

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/80 bg-white dark:bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="px-4 py-2.5">Journal No</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Narration</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                {canReverse && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {sortedJournals.map((j) => {
                const amt = (j.lines || []).reduce((s: number, l: any) => s + Number(l.debit || 0), 0);
                return (
                  <tr key={j.id} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-2 font-mono">
                      <button
                        type="button"
                        onClick={() => viewJournal(j)}
                        aria-label={`View journal ${j.entryNumber}`}
                        className="text-accent transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        {j.entryNumber}
                      </button>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">{new Date(j.date).toLocaleDateString()}</td>
                    <td className="px-4 py-2 text-text-primary">{j.narration}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold">{formatINR(amt)}</td>
                    <td className="px-4 py-2 text-center">
                      <Badge size="sm" variant={j.status === "REVERSED" ? "danger" : "success"}>
                        {j.status}
                      </Badge>
                    </td>
                    {canReverse && (
                      <td className="px-4 py-2 text-right">
                        {j.status !== "REVERSED" && (
                          <Button size="sm" variant="ghost" onClick={() => handleReverse(j)} title="Reverse Journal">
                            <RotateCcw className="h-3.5 w-3.5 text-danger" />
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={Boolean(selectedJournal)}
        onClose={() => setSelectedJournal(null)}
        title={selectedJournal ? `Journal Details · ${selectedJournal.entryNumber}` : "Journal Details"}
        maxWidth="3xl"
      >
        {loadingJournal ? (
          <Skeleton className="h-40 w-full" />
        ) : selectedJournal ? (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-xl border border-border bg-surface-secondary/40 p-4 sm:grid-cols-2">
              <div><span className="text-text-tertiary">Journal No</span><p className="mt-0.5 font-mono font-semibold text-text-primary">{selectedJournal.entryNumber}</p></div>
              <div><span className="text-text-tertiary">Date</span><p className="mt-0.5 text-text-primary">{new Date(selectedJournal.date).toLocaleString()}</p></div>
              <div><span className="text-text-tertiary">Status</span><p className="mt-0.5"><Badge size="sm" variant={selectedJournal.status === "REVERSED" ? "danger" : "success"}>{selectedJournal.status}</Badge></p></div>
              <div><span className="text-text-tertiary">Source</span><p className="mt-0.5 text-text-primary">{selectedJournal.sourceType || "Manual Journal"}{selectedJournal.reference ? ` · ${selectedJournal.reference}` : ""}</p></div>
              <div className="sm:col-span-2"><span className="text-text-tertiary">Narration</span><p className="mt-0.5 font-medium text-text-primary">{selectedJournal.narration || "—"}</p></div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
                  <tr><th className="px-3 py-2">Account</th><th className="px-3 py-2">Notes</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th></tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(selectedJournal.lines || []).map((line: any) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 font-medium text-text-primary">{line.account?.code || "—"} · {line.account?.name || "Account"}</td>
                      <td className="px-3 py-2 text-text-secondary">{line.notes || "—"}{line.partyId ? ` · ${line.partyType || "Party"}: ${line.partyId}` : ""}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(line.debit) > 0 ? formatINR(line.debit) : "—"}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(line.credit) > 0 ? formatINR(line.credit) : "—"}</td>
                    </tr>
                  ))}
                  {(() => {
                    const totalDebit = (selectedJournal.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
                    const totalCredit = (selectedJournal.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
                    return <tr className="bg-surface-secondary/50 font-semibold"><td className="px-3 py-2" colSpan={2}>Total</td><td className="px-3 py-2 text-right font-mono">{formatINR(totalDebit)}</td><td className="px-3 py-2 text-right font-mono">{formatINR(totalCredit)}</td></tr>;
                  })()}
                </tbody>
              </table>
            </div>
            {(() => {
              const totalDebit = (selectedJournal.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
              const totalCredit = (selectedJournal.lines || []).reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
              return <Badge size="sm" variant={totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005 ? "success" : "danger"}>{totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005 ? `Balanced · Dr ${formatINR(totalDebit)} = Cr ${formatINR(totalCredit)}` : `Unbalanced · Dr ${formatINR(totalDebit)} · Cr ${formatINR(totalCredit)}`}</Badge>;
            })()}
          </div>
        ) : null}
      </Modal>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New Journal Entry (Advanced)" maxWidth="2xl">
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <CalendarPicker mode="date" label="Date *" value={date} onChange={setDate} required className="h-9" />
            <div className="sm:col-span-2">
              <Input label="Narration *" value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="Reason for adjustment" required />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold uppercase text-text-tertiary">
              <span className="col-span-5">Account</span>
              <span className="col-span-2 text-right">Debit</span>
              <span className="col-span-2 text-right">Credit</span>
              <span className="col-span-2">Narration</span>
              <span className="col-span-1" />
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <div className="col-span-5">
                  <Select
                    value={line.accountId}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].accountId = e.target.value;
                      setLines(next);
                    }}
                    options={[
                      { value: "", label: "Select account..." },
                      ...accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
                    ]}
                  />
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={line.debit}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx].debit = e.target.value;
                    if (Number(e.target.value) > 0) next[idx].credit = "";
                    setLines(next);
                  }}
                  className="col-span-2 h-8 rounded border border-border px-2 text-right font-mono text-xs"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={line.credit}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx].credit = e.target.value;
                    if (Number(e.target.value) > 0) next[idx].debit = "";
                    setLines(next);
                  }}
                  className="col-span-2 h-8 rounded border border-border px-2 text-right font-mono text-xs"
                />
                <input
                  type="text"
                  placeholder="Line note"
                  value={line.notes}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx].notes = e.target.value;
                    setLines(next);
                  }}
                  className="col-span-2 h-8 rounded border border-border px-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => lines.length > 2 && setLines(lines.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setLines([...lines, { accountId: "", debit: "", credit: "", notes: "" }])}
            >
              + Add Line
            </Button>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs font-mono dark:bg-surface-secondary">
            <span>Total Debit: {formatINR(totalDebit)}</span>
            <span>Total Credit: {formatINR(totalCredit)}</span>
            <Badge size="sm" variant={isBalanced ? "success" : "danger"}>
              {isBalanced ? "Balanced" : "Unbalanced"}
            </Badge>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving} disabled={!isBalanced}>
              Post Journal Entry
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
