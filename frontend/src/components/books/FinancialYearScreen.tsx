"use client";

import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { useToast } from "@/components/ui/toast";
import { ChevronDown, ChevronRight, Lock, MoreHorizontal, Plus, RefreshCw, Trash2, Unlock } from "lucide-react";

const defaultIndianFy = () => {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    name: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
    startDate: `${startYear}-04-01`,
    endDate: `${startYear + 1}-03-31`,
  };
};

const dateLabel = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));
const monthLabel = (value: string) => new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));

function ActionMenu({ children }: { children: React.ReactNode }) {
  return <details data-fy-action-menu className="relative inline-block text-left">
    <summary className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-surface text-text-secondary transition-colors hover:bg-surface-secondary hover:text-text-primary [&::-webkit-details-marker]:hidden" aria-label="Financial year actions" title="Actions"><MoreHorizontal className="h-4 w-4" /></summary>
    <div className="absolute right-0 z-30 mt-2 min-w-[170px] rounded-xl border border-border bg-surface p-1.5 shadow-lg">{children}</div>
  </details>;
}

function ActionItem({ onClick, children, danger = false }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return <button type="button" onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-surface-secondary ${danger ? "text-danger" : "text-text-primary"}`}>{children}</button>;
}

export function FinancialYearScreen({ canCreate, canEdit, canDelete }: { canCreate?: boolean; canEdit: boolean; canDelete?: boolean }) {
  const allowCreate = canCreate ?? canEdit;
  const allowDelete = canDelete ?? canEdit;
  const { toast } = useToast();
  const [context, setContext] = useState<any>({ financialYears: [], fiscalPeriods: [] });
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(() => defaultIndianFy());
  const [expandedYears, setExpandedYears] = useState<Record<string, boolean>>({});
  const pageRef = useRef<HTMLDivElement>(null);

  const toggleExpanded = (id: string) => {
    setExpandedYears((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const load = async () => {
    setLoading(true);
    try {
      const next = await apiFetch<any>("/accounting/context");
      const periods = next?.fiscalPeriods || [];
      const years = next?.financialYears?.length ? next.financialYears : [...new Map(periods.map((period: any) => {
        const name = String(period.name || "").split(" · ")[0];
        return [name, { id: period.financialYearId || `fy-${name}`, name, startDate: period.startDate, endDate: period.endDate, isClosed: false, isActive: true }];
      })).values()];
      setContext({ ...(next || {}), financialYears: years, fiscalPeriods: periods });
      setSelectedId((current) => years.some((year: any) => year.id === current) ? current : years[0]?.id || "");
    } catch (error: any) {
      toast({ type: "error", title: "Unable to load financial years", message: error.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const closeMenusOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const activeMenu = target?.closest("details[data-fy-action-menu]");
      pageRef.current?.querySelectorAll<HTMLDetailsElement>("details[data-fy-action-menu][open]").forEach((menu) => {
        if (menu !== activeMenu) menu.removeAttribute("open");
      });
    };
    document.addEventListener("pointerdown", closeMenusOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeMenusOnOutsideClick);
  }, []);

  const selected = context.financialYears?.find((year: any) => year.id === selectedId) || context.financialYears?.[0];
  const periodsFor = (year: any) => (context.fiscalPeriods || []).filter((period: any) => period.financialYearId === year.id || period.name.startsWith(`${year.name} ·`));
  const isYearClosed = (year: any, yearPeriods: any[]) => Boolean(year.isClosed || (yearPeriods.length > 0 && yearPeriods.every((period: any) => period.isLocked)));

  const createYear = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await apiFetch("/accounting/fiscal-periods", { method: "POST", body: JSON.stringify(form) });
      setModalOpen(false);
      setForm(defaultIndianFy());
      toast({ type: "success", title: "Financial year created" });
      await load();
    } catch (error: any) {
      toast({ type: "error", title: "Unable to create financial year", message: error.message });
    }
  };

  const updatePeriod = async (period: any) => {
    const reason = window.prompt(`${period.isLocked ? "Reason for reopening" : "Reason for locking"} ${period.name}`)?.trim();
    if (!reason) return;
    try {
      await apiFetch(`/accounting/fiscal-periods/${period.id}/${period.isLocked ? "reopen" : "lock"}`, { method: "POST", body: JSON.stringify({ reason }) });
      toast({ type: "success", title: period.isLocked ? "Period reopened" : "Period locked" });
      await load();
    } catch (error: any) {
      toast({ type: "error", title: "Unable to update period", message: error.message });
    }
  };

  const closeOrReopenYear = async (year: any, yearPeriods: any[], closed: boolean) => {
    const reason = window.prompt(`Reason for ${closed ? "reopening" : "closing"} ${year.name}`)?.trim();
    if (!reason) return;
    try {
      if (closed) await apiFetch(`/accounting/financial-years/${year.id}/reopen`, { method: "POST", body: JSON.stringify({ reason }) });
      else {
        const period = yearPeriods[0];
        if (!period) throw new Error("No accounting periods are available for this financial year");
        await apiFetch(`/accounting/fiscal-periods/${period.id}/close`, { method: "POST", body: JSON.stringify({ reason }) });
      }
      toast({ type: "success", title: closed ? "Financial year reopened" : "Financial year closed" });
      await load();
    } catch (error: any) {
      toast({ type: "error", title: "Unable to update financial year", message: error.message });
    }
  };

  const deleteYear = async (year: any) => {
    if (!window.confirm(`Delete ${year.name}? Only a completely unused financial year can be deleted.`)) return;
    try {
      await apiFetch(`/accounting/financial-years/${year.id}`, { method: "DELETE" });
      toast({ type: "success", title: "Financial year deleted" });
      await load();
    } catch (error: any) {
      toast({ type: "error", title: "Unable to delete financial year", message: error.message });
    }
  };

  return <div ref={pageRef} className="min-w-0 space-y-4">
    <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3">
      <h2 className="min-w-0 truncate text-lg font-semibold text-text-primary">FY &amp; Period Locking</h2>
      <div className="flex shrink-0 items-center gap-2"><Button size="sm" variant="secondary" onClick={() => void load()} icon={<RefreshCw className="h-3.5 w-3.5" />}>Refresh</Button>{allowCreate && <Button size="sm" variant="primary" onClick={() => { setForm(defaultIndianFy()); setModalOpen(true); }} icon={<Plus className="h-3.5 w-3.5" />}>Add Financial Year</Button>}</div>
    </div>

    {loading ? <div className="rounded-xl border border-border p-8 text-sm text-text-secondary">Loading financial years…</div> : <section className="relative min-w-0 overflow-visible rounded-xl border border-border bg-surface shadow-subtle">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3"><h3 className="text-sm font-semibold text-text-primary">Financial years &amp; posting periods</h3><span className="text-xs text-text-secondary">{(context.financialYears || []).length} {(context.financialYears || []).length === 1 ? "year" : "years"}</span></div>

      {(context.financialYears || []).length ? <>
        <div className="hidden grid-cols-[minmax(0,1.45fr)_minmax(110px,0.8fr)_minmax(110px,0.8fr)_90px_68px] items-center gap-3 border-b border-border bg-surface-secondary px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-text-secondary md:grid"><span>Financial year / period</span><span>Start</span><span>End</span><span>Status</span><span className="text-right">Actions</span></div>
        <div className="hidden divide-y divide-border md:block">
          {(context.financialYears || []).map((year: any) => {
            const yearPeriods = periodsFor(year);
            const closed = isYearClosed(year, yearPeriods);
            const persisted = !String(year.id).startsWith("fy-");
            const isExpanded = Boolean(expandedYears[year.id]);
            return <React.Fragment key={year.id}>
              <div className={`grid grid-cols-[minmax(0,1.45fr)_minmax(110px,0.8fr)_minmax(110px,0.8fr)_90px_68px] items-center gap-3 px-4 py-3 ${year.id === selected?.id ? "bg-accent/5" : ""}`}>
                <div className="flex min-w-0 items-center gap-2">
                  <button type="button" onClick={() => toggleExpanded(year.id)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-surface-secondary text-text-secondary" aria-label={`Toggle monthly periods for ${year.name}`}>
                    {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                  <button className="min-w-0 truncate text-left font-semibold text-accent hover:underline" onClick={() => { setSelectedId(year.id); toggleExpanded(year.id); }}>{year.name}<span className="ml-2 text-xs font-normal text-text-secondary">{yearPeriods.length} {yearPeriods.length === 1 ? "period" : "periods"}</span></button>
                </div>
                <span className="text-sm text-text-primary">{dateLabel(year.startDate)}</span><span className="text-sm text-text-primary">{dateLabel(year.endDate)}</span><span><Badge variant={closed ? "danger" : "success"}>{closed ? "Closed" : "Open"}</Badge></span>
                <div className="flex justify-end">{canEdit && <ActionMenu>{year.id === selected?.id && <ActionItem onClick={() => void closeOrReopenYear(year, yearPeriods, closed)}>{closed ? <><Unlock className="h-4 w-4" />Reopen FY</> : <><Lock className="h-4 w-4" />Close FY</>}</ActionItem>}{persisted && <ActionItem danger onClick={() => void deleteYear(year)}><Trash2 className="h-4 w-4" />Delete</ActionItem>}</ActionMenu>}</div>
              </div>
              {isExpanded && yearPeriods.map((period: any) => <div key={period.id} className="grid grid-cols-[minmax(0,1.45fr)_minmax(110px,0.8fr)_minmax(110px,0.8fr)_90px_68px] items-center gap-3 bg-surface-secondary/40 px-4 py-2.5 text-sm"><span className="min-w-0 truncate pl-10 text-text-secondary"><span className="mr-2 text-text-tertiary">↳</span>{period.name.includes(" · ") ? period.name.split(" · ").slice(1).join(" · ") : monthLabel(period.startDate)}</span><span className="text-text-secondary">{dateLabel(period.startDate)}</span><span className="text-text-secondary">{dateLabel(period.endDate)}</span><span><Badge variant={period.isLocked ? "danger" : "success"}>{period.isLocked ? "Locked" : "Open"}</Badge></span><div className="flex justify-end">{canEdit && !closed && <ActionMenu><ActionItem onClick={() => void updatePeriod(period)}>{period.isLocked ? <><Unlock className="h-4 w-4" />Unlock</> : <><Lock className="h-4 w-4" />Lock</>}</ActionItem></ActionMenu>}</div></div>)}
            </React.Fragment>;
          })}
        </div>

        <div className="divide-y divide-border md:hidden">
          {(context.financialYears || []).map((year: any) => {
            const yearPeriods = periodsFor(year);
            const closed = isYearClosed(year, yearPeriods);
            const persisted = !String(year.id).startsWith("fy-");
            const isExpanded = Boolean(expandedYears[year.id]);
            return <div key={year.id} className={`p-4 ${year.id === selected?.id ? "bg-accent/5" : ""}`}>
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><button className="truncate text-left font-semibold text-accent hover:underline" onClick={() => { setSelectedId(year.id); toggleExpanded(year.id); }}>{year.name}</button><p className="mt-1 text-xs text-text-secondary">{dateLabel(year.startDate)} – {dateLabel(year.endDate)} · {yearPeriods.length} {yearPeriods.length === 1 ? "period" : "periods"}</p></div><Badge variant={closed ? "danger" : "success"}>{closed ? "Closed" : "Open"}</Badge>{canEdit && <ActionMenu>{year.id === selected?.id && <ActionItem onClick={() => void closeOrReopenYear(year, yearPeriods, closed)}>{closed ? "Reopen FY" : "Close FY"}</ActionItem>}{persisted && <ActionItem danger onClick={() => void deleteYear(year)}>Delete</ActionItem>}</ActionMenu>}</div>
              {isExpanded && yearPeriods.length > 0 && <div className="mt-3 space-y-2 border-l-2 border-border pl-3">{yearPeriods.map((period: any) => <div key={period.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary/50 px-3 py-2"><div className="min-w-0"><p className="truncate text-sm text-text-primary">{period.name.includes(" · ") ? period.name.split(" · ").slice(1).join(" · ") : monthLabel(period.startDate)}</p><p className="text-[11px] text-text-secondary">{dateLabel(period.startDate)} – {dateLabel(period.endDate)}</p></div><div className="flex shrink-0 items-center gap-2"><Badge variant={period.isLocked ? "danger" : "success"}>{period.isLocked ? "Locked" : "Open"}</Badge>{canEdit && !closed && <ActionMenu><ActionItem onClick={() => void updatePeriod(period)}>{period.isLocked ? <><Unlock className="h-4 w-4" />Unlock</> : <><Lock className="h-4 w-4" />Lock</>}</ActionItem></ActionMenu>}</div></div>)}</div>}
            </div>;
          })}
        </div>
      </> : <p className="p-6 text-center text-sm text-text-secondary">No financial years have been configured.</p>}
    </section>}

    <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Financial Year" description="Create a financial year and generate monthly accounting periods." maxWidth="md"><form onSubmit={createYear} className="space-y-4"><Input placeholder="FY 2026-27" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><CalendarPicker mode="date" label="Start date" value={form.startDate} onChange={(value) => setForm({ ...form, startDate: value })} required /><CalendarPicker mode="date" label="End date" value={form.endDate} onChange={(value) => setForm({ ...form, endDate: value })} required /></div><div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit">Create</Button></div></form></Modal>
  </div>;
}
