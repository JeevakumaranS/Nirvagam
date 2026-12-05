"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatINR } from "@/components/accounting/format";
import { CheckCircle2, Lock } from "lucide-react";

export default function AccountingSetupPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entries, setEntries] = useState<Record<string, { debit: string; credit: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const canEdit = Boolean(
    user?.roles?.some((r) =>
      ["SUPER_ADMIN", "BUSINESS_OWNER", "BUSINESS_ADMIN", "ACCOUNTANT"].includes(r),
    ) || user?.permissions?.includes("accounting:edit"),
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [accRes, custRes, supRes, obRes] = await Promise.all([
        apiFetch("/accounting/chart-of-accounts"),
        apiFetch("/customers", { params: { limit: 100 } }),
        apiFetch("/suppliers", { params: { limit: 100 } }),
        apiFetch("/accounting/opening-balances").catch(() => []),
      ]);
      setAccounts(Array.isArray(accRes) ? accRes : accRes?.data || []);
      setCustomers(custRes?.data || custRes || []);
      setSuppliers(supRes?.data || supRes || []);
      setBatches(Array.isArray(obRes) ? obRes : obRes?.data || []);
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load setup data", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const finalizedBatch = batches.find((b) => b.status === "FINALIZED");
  const isLocked = Boolean(finalizedBatch);

  const rows = [
    ...accounts.map((a) => ({
      key: `ACC:${a.id}`,
      kind: "Account",
      name: `${a.code} · ${a.name}`,
      accountId: a.id,
      partyType: undefined,
      partyId: undefined,
    })),
    ...customers.map((c) => ({
      key: `CUST:${c.id}`,
      kind: "Customer",
      name: c.name,
      accountId: accounts.find((a) => a.code === "1030")?.id || accounts[0]?.id,
      partyType: "CUSTOMER",
      partyId: c.id,
    })),
    ...suppliers.map((s) => ({
      key: `SUP:${s.id}`,
      kind: "Supplier",
      name: s.name,
      accountId: accounts.find((a) => a.code === "2010")?.id || accounts[0]?.id,
      partyType: "SUPPLIER",
      partyId: s.id,
    })),
  ];

  const totalDebit = Object.values(entries).reduce((s, v) => s + Number(v.debit || 0), 0);
  const totalCredit = Object.values(entries).reduce((s, v) => s + Number(v.credit || 0), 0);
  const difference = totalDebit - totalCredit;

  const handleSaveAndFinalize = async () => {
    if (!canEdit || isLocked) return;
    const lines = rows
      .map((r) => {
        const val = entries[r.key];
        const debit = Number(val?.debit || 0);
        const credit = Number(val?.credit || 0);
        if (debit <= 0 && credit <= 0) return null;
        return {
          accountId: r.accountId,
          debit,
          credit,
          partyType: r.partyType,
          partyId: r.partyId,
        };
      })
      .filter(Boolean);

    if (lines.length === 0) {
      toast({ type: "warning", title: "Enter at least one opening balance" });
      return;
    }

    setSaving(true);
    try {
      const created = await apiFetch("/accounting/opening-balances", {
        method: "POST",
        body: JSON.stringify({
          asOfDate,
          lines,
          autoBalanceToEquity: true,
        }),
      });
      if (created?.id) {
        await apiFetch(`/accounting/opening-balances/${created.id}/finalize`, {
          method: "POST",
        });
      }
      toast({
        type: "success",
        title: "Opening Balances Finalized",
        message: "Opening balances locked and posted to ledger.",
      });
      loadData();
    } catch (err: any) {
      toast({ type: "error", title: "Unable to save opening balances", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-text-primary">
            Settings &gt; Accounting Setup · Opening Balances
          </h1>
          <p className="text-xs text-text-secondary">
            One-time setup of opening balances per account, customer, and supplier. Any difference posts to Opening Balance Equity.
          </p>
        </div>
        {isLocked ? (
          <Badge size="sm" variant="success">
            <Lock className="mr-1 inline h-3 w-3" />
            Finalized &amp; Locked
          </Badge>
        ) : (
          canEdit && (
            <Button
              size="sm"
              variant="primary"
              loading={saving}
              onClick={handleSaveAndFinalize}
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
            >
              Finalize &amp; Lock Opening Balances
            </Button>
          )
        )}
      </div>

      {!canEdit && (
        <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-xs text-text-secondary">
          Admin or Accountant permission is required to modify Opening Balances.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <CalendarPicker
          mode="date"
          label="As of Date *"
          disabled={isLocked || !canEdit}
          value={asOfDate}
          onChange={setAsOfDate}
          className="h-9 w-full"
          required
        />
        <div className="rounded-lg border border-border bg-white p-3 dark:bg-surface">
          <div className="text-[11px] uppercase text-text-tertiary">Total Debit</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(totalDebit)}</div>
        </div>
        <div className="rounded-lg border border-border bg-white p-3 dark:bg-surface">
          <div className="text-[11px] uppercase text-text-tertiary">Total Credit</div>
          <div className="mt-1 font-mono text-sm font-semibold">{formatINR(totalCredit)}</div>
        </div>
        <div className="rounded-lg border border-border bg-white p-3 dark:bg-surface">
          <div className="text-[11px] uppercase text-text-tertiary">Opening Balance Equity Diff</div>
          <div className="mt-1 font-mono text-sm font-semibold text-accent">
            {formatINR(Math.abs(difference))}
          </div>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-56 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/80 bg-white dark:bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="w-28 px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Account / Party</th>
                <th className="w-40 px-4 py-2.5 text-right">Debit (₹)</th>
                <th className="w-40 px-4 py-2.5 text-right">Credit (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {rows.map((r) => {
                const val = entries[r.key] || { debit: "", credit: "" };
                return (
                  <tr key={r.key} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-2">
                      <Badge size="sm" variant="neutral">{r.kind}</Badge>
                    </td>
                    <td className="px-4 py-2 font-medium text-text-primary">{r.name}</td>
                    <td className="px-4 py-2 text-right">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={isLocked || !canEdit}
                        placeholder="0.00"
                        value={val.debit}
                        onChange={(e) =>
                          setEntries({
                            ...entries,
                            [r.key]: { debit: e.target.value, credit: e.target.value ? "" : val.credit },
                          })
                        }
                        className="w-32 rounded border border-border px-2 py-1 text-right font-mono text-xs"
                      />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={isLocked || !canEdit}
                        placeholder="0.00"
                        value={val.credit}
                        onChange={(e) =>
                          setEntries({
                            ...entries,
                            [r.key]: { credit: e.target.value, debit: e.target.value ? "" : val.debit },
                          })
                        }
                        className="w-32 rounded border border-border px-2 py-1 text-right font-mono text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
