"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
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
import {
  CheckCircle2,
  Download,
  Printer,
  RotateCcw,
  X,
  Upload,
} from "lucide-react";

const today = () => new Date().toISOString().slice(0, 10);

interface ImportedStatementRow {
  id?: string;
  date: string;
  amount: number | null;
  description?: string;
  reference?: string;
}

type ComparisonFilter = "ALL" | "MATCHED" | "UNMATCHED" | "DISCREPANCIES";

interface ComparisonStatementRow extends ImportedStatementRow {
  id: string;
  isLocked?: boolean;
  isPersisted?: boolean;
  matchedEntryId?: string;
  status: "MATCHED" | "UNMATCHED" | "DISCREPANCY";
}

const statementDatePattern = /\b(?:\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/i;
const statementAmountPattern = /(?:₹|rs\.?|inr)?\s*\(?-?\d[\d,]*(?:\.\d{1,2})?\)?/gi;

const normalizeDate = (value: unknown): string => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }
  const text = String(value ?? "").trim();
  const writtenDate = text.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/);
  if (writtenDate) {
    const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(writtenDate[2].slice(0, 3).toLowerCase()) + 1;
    if (month > 0) return `${writtenDate[3]}-${String(month).padStart(2, "0")}-${writtenDate[1].padStart(2, "0")}`;
  }
  const match = text.match(/^(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{1,4})/);
  if (!match) return "";
  const [, first, second, third] = match;
  const year = first.length === 4 ? first : third.length === 4 ? third : `20${third}`;
  const month = first.length === 4 ? second : first;
  const day = first.length === 4 ? third : second;
  const parsed = new Date(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
};

const parseStatementAmount = (value: unknown): number | null => {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text) || /\bdr\b/i.test(text);
  const numeric = Number(text.replace(/[₹$,\s]/g, "").replace(/[()]/g, "").replace(/(?:cr|dr)$/i, ""));
  if (!Number.isFinite(numeric)) return null;
  return negative ? -Math.abs(numeric) : numeric;
};

const extractTabularRows = (rows: unknown[][]): ImportedStatementRow[] => {
  const headerIndex = rows.findIndex((row) => row.some((cell) => {
    const value = String(cell ?? "").toLowerCase();
    return value.includes("date") || value.includes("amount") || value.includes("debit") || value.includes("credit");
  }));
  const start = headerIndex >= 0 ? headerIndex : 0;
  const headers = (rows[start] || []).map((cell) => String(cell ?? "").toLowerCase());
  const dateIndex = headers.findIndex((header) => header.includes("date"));
  const amountIndex = headers.findIndex((header) => header.includes("amount") || header.includes("value"));
  const debitIndex = headers.findIndex((header) => header.includes("debit") || header.includes("withdraw"));
  const creditIndex = headers.findIndex((header) => header.includes("credit") || header.includes("deposit"));

  return rows.slice(headerIndex >= 0 ? start + 1 : start).flatMap((row) => {
    const date = dateIndex >= 0
      ? normalizeDate(row[dateIndex])
      : row.map(normalizeDate).find(Boolean) || "";
    if (!date) return [];
    const debit = debitIndex >= 0 ? parseStatementAmount(row[debitIndex]) : null;
    const credit = creditIndex >= 0 ? parseStatementAmount(row[creditIndex]) : null;
    const amount = amountIndex >= 0
      ? parseStatementAmount(row[amountIndex])
      : debit !== null || credit !== null
        ? (credit || 0) - (debit || 0)
        : row
          .slice()
          .reverse()
          .map((cell) => ({ cell, date: normalizeDate(cell), amount: parseStatementAmount(cell) }))
          .find((candidate) => !candidate.date && candidate.amount !== null)?.amount ?? null;
    const description = row.filter((cell) => String(cell ?? "").trim() && !normalizeDate(cell) && parseStatementAmount(cell) === null).map(String).join(" ").trim();
    return [{ date, amount, description }];
  });
};

const extractPdfRows = async (file: File): Promise<ImportedStatementRow[]> => {
  const pdfjs = await import("pdfjs-dist/build/pdf.js");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.js", import.meta.url).toString();
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const rows: ImportedStatementRow[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines = new Map<number, string[]>();
    content.items.forEach((item: any) => {
      if (!item.str || !item.transform) return;
      const y = Math.round(Number(item.transform[5]));
      const line = lines.get(y) || [];
      line.push(item.str);
      lines.set(y, line);
    });
    Array.from(lines.entries()).sort(([a], [b]) => b - a).forEach(([, parts]) => {
      const line = parts.join(" ");
      const dateMatch = line.match(statementDatePattern);
      if (!dateMatch) return;
      const date = normalizeDate(dateMatch[0]);
      const amounts = line.replace(dateMatch[0], "").match(statementAmountPattern) || [];
      const amount = parseStatementAmount(amounts[amounts.length - 1]);
      if (date) rows.push({ date, amount });
    });
  }
  return rows;
};

const extractImageRows = async (file: File): Promise<ImportedStatementRow[]> => {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const result = await worker.recognize(file);
    return String(result.data.text || "").split(/\r?\n/).flatMap((line) => {
      const dateMatch = line.match(statementDatePattern);
      if (!dateMatch) return [];
      const date = normalizeDate(dateMatch[0]);
      const amounts = line.replace(dateMatch[0], "").match(statementAmountPattern) || [];
      const amount = parseStatementAmount(amounts[amounts.length - 1]);
      return date ? [{ date, amount }] : [];
    });
  } finally {
    await worker.terminate();
  }
};

export function BankReconciliationScreen({ canEdit, canExportPrint = true }: { canEdit: boolean; canExportPrint?: boolean }) {
  const { toast } = useToast();
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [accountId, setAccountId] = useState("");
  const [statementDate, setStatementDate] = useState(today());
  const [statementBalance, setStatementBalance] = useState("");
  const [bookBalance, setBookBalance] = useState(0);
  const [entries, setEntries] = useState<any[]>([]);
  const [statements, setStatements] = useState<any[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [pendingRows, setPendingRows] = useState<ComparisonStatementRow[]>([]);
  const [hasPendingImport, setHasPendingImport] = useState(false);
  const [manualMatches, setManualMatches] = useState<Record<string, string>>({});
  const [selectedStatementId, setSelectedStatementId] = useState<string | null>(null);
  const [comparisonFilter, setComparisonFilter] = useState<ComparisonFilter>("ALL");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [extractedStatement, setExtractedStatement] = useState<{ fileName: string; rows: ImportedStatementRow[] } | null>(null);

  useEffect(() => {
    Promise.all([apiFetch("/accounting/chart-of-accounts"), apiFetch("/accounting/context").catch(() => null)])
      .then(([res, context]) => {
        const list = (Array.isArray(res) ? res : res?.data || []).filter((a: any) => a.isBank);
        setBankAccounts(list);
        setBranches(context?.branches || []);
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
          params: { bankAccountId: accountId, to: `${statementDate}T23:59:59.999Z` },
        }).catch(() => null),
      ]);
      setBookBalance(Number(ledgerRes?.closingBalance || 0));
      setEntries(ledgerRes?.entries || []);
      const loadedStatements = Array.isArray(recRes) ? recRes : recRes?.statements || [];
      setStatements(loadedStatements);
      const latest = loadedStatements[0];
      if (latest?.closingBalance != null) setStatementBalance(String(latest.closingBalance));
      setPendingRows([]);
      setHasPendingImport(false);
      setManualMatches({});
      setSelectedStatementId(null);
    } catch (err: any) {
      toast({ type: "error", title: "Failed to load reconciliation", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accountId) loadReconciliation();
  }, [accountId, statementDate]);

  const activeStatement = statements[0];
  const persistedRows = useMemo<ComparisonStatementRow[]>(() => {
    return (activeStatement?.lines || []).map((line: any) => ({
      id: line.id,
      date: new Date(line.transactionDate).toISOString().slice(0, 10),
      amount: Number(line.credit || 0) - Number(line.debit || 0),
      description: line.description || "—",
      reference: line.reference || "",
      isLocked: Boolean(line.isLocked),
      isPersisted: true,
      matchedEntryId: line.matchedJournalEntryId || undefined,
      status: line.isMatched ? "MATCHED" : "UNMATCHED",
    }));
  }, [activeStatement]);

  const comparisonRows = hasPendingImport ? pendingRows : persistedRows;
  const effectiveMatch = (row: ComparisonStatementRow) => row.matchedEntryId || manualMatches[row.id];

  const comparisonCounts = useMemo(() => comparisonRows.reduce((result, row) => {
    const status = effectiveMatch(row) ? "MATCHED" : row.status;
    result[status === "DISCREPANCY" ? "DISCREPANCY" : status] += 1;
    return result;
  }, { MATCHED: 0, UNMATCHED: 0, DISCREPANCY: 0 } as Record<string, number>), [comparisonRows, manualMatches]);

  const visibleComparisonRows = comparisonRows.filter((row) => {
    if (comparisonFilter === "ALL") return true;
    if (comparisonFilter === "MATCHED") return Boolean(effectiveMatch(row));
    if (comparisonFilter === "DISCREPANCIES") return !effectiveMatch(row) && row.status === "DISCREPANCY";
    return !effectiveMatch(row) && row.status === "UNMATCHED";
  });

  const isEntryMatched = (entry: any) => comparisonRows.some((row) => {
    const match = effectiveMatch(row);
    return Boolean(match && (match === entry.id || match === entry.voucherId));
  });
  const statementStart = activeStatement?.statementStart?.slice(0, 10) || pendingRows.map((row) => row.date).filter(Boolean).sort()[0] || statementDate;
  const periodEntries = entries.filter((entry) => {
    const date = String(entry.date).slice(0, 10);
    return date >= statementStart && date <= statementDate;
  });
  const statementMovement = comparisonRows.reduce((sum, row) => sum + (row.amount === null ? 0 : Number(row.amount)), 0);
  const bookMovement = periodEntries.reduce((sum, entry) => sum + Number(entry.debit || 0) - Number(entry.credit || 0), 0);
  const unclearedTotal = useMemo(() => periodEntries.reduce((sum, entry) => {
    if (isEntryMatched(entry)) return sum;
    return sum + Number(entry.debit || 0) - Number(entry.credit || 0);
  }, 0), [periodEntries, comparisonRows, manualMatches]);

  const enteredStatementBal = Number(statementBalance || 0);
  const difference = statementMovement - bookMovement;

  const candidateEntries = (row: ComparisonStatementRow) => {
    const target = Number(row.amount);
    if (!Number.isFinite(target)) return [];
    return entries.filter((entry) => {
      if (isEntryMatched(entry) && entry.id !== effectiveMatch(row) && entry.voucherId !== effectiveMatch(row)) return false;
      const net = Number(entry.debit || 0) - Number(entry.credit || 0);
      return Math.abs(net - target) < 0.01;
    });
  };

  const handleManualMatch = async (row: ComparisonStatementRow, entry: any) => {
    if (row.isPersisted) {
      try {
        await apiFetch(`/accounting/bank-statement-lines/${row.id}/match`, { method: "POST", body: JSON.stringify({ journalEntryId: entry.voucherId }) });
        toast({ type: "success", title: "Statement line matched" });
        await loadReconciliation();
      } catch (err: any) {
        toast({ type: "error", title: "Unable to match statement line", message: err.message });
      }
      return;
    }
    setManualMatches((current) => ({ ...current, [row.id]: entry.id }));
    setSelectedStatementId(null);
  };

  const handleUnmatch = async (row: ComparisonStatementRow) => {
    if (row.isPersisted) {
      try {
        await apiFetch(`/accounting/bank-statement-lines/${row.id}/unmatch`, { method: "POST" });
        toast({ type: "success", title: "Statement line unmatched" });
        await loadReconciliation();
      } catch (err: any) {
        toast({ type: "error", title: "Unable to unmatch statement line", message: err.message });
      }
      return;
    }
    setManualMatches((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setPendingRows((current) => current.map((item) => item.id === row.id ? { ...item, matchedEntryId: undefined, status: "UNMATCHED" } : item));
  };

  const removePendingRow = (row: ComparisonStatementRow) => {
    if (row.isPersisted) {
      toast({ type: "error", title: "Saved statement line cannot be removed", message: "Financial statement records remain protected after import." });
      return;
    }
    setPendingRows((current) => current.filter((item) => item.id !== row.id));
    setManualMatches((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    if (selectedStatementId === row.id) setSelectedStatementId(null);
  };

  const handleSaveAndLock = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      if (!hasPendingImport) {
        if (activeStatement?.id && activeStatement.status !== "FINALIZED") {
          await apiFetch(`/accounting/bank-statements/${activeStatement.id}/finalize`, { method: "POST" });
          toast({ type: "success", title: "Bank reconciliation locked" });
          await loadReconciliation();
        } else {
          toast({ type: "info", title: "Nothing new to save", message: "Import and verify a statement before saving it." });
        }
        return;
      }
      if (!pendingRows.length) throw new Error("Add at least one statement line before saving.");
      if (!branches[0]?.id) throw new Error("No active branch is available for this reconciliation.");
      if (pendingRows.some((row) => !effectiveMatch(row))) {
        throw new Error("Match every statement line before saving and locking the reconciliation.");
      }
      const rows = pendingRows.filter((row) => row.amount !== null);
      const movement = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const dates = rows.map((row) => row.date).sort();
      const closingBalance = enteredStatementBal;
      const openingBalance = closingBalance - movement;
      const importPayload = {
        branchId: branches[0].id,
        bankAccountId: accountId,
        statementStart: dates[0] || statementDate,
        statementEnd: statementDate,
        openingBalance,
        closingBalance,
        importHash: `sha256:${btoa(unescape(encodeURIComponent(JSON.stringify(rows))))}`,
        lines: rows.map((row) => ({
          transactionDate: row.date,
          description: row.description || "Bank statement transaction",
          reference: row.reference || undefined,
          debit: Number(row.amount) < 0 ? Math.abs(Number(row.amount)) : 0,
          credit: Number(row.amount) >= 0 ? Number(row.amount) : 0,
        })),
      };
      const saved = await apiFetch("/accounting/bank-statements", {
        method: "POST",
        body: JSON.stringify(importPayload),
      });
      if (saved?.id) await apiFetch(`/accounting/bank-statements/${saved.id}/finalize`, { method: "POST" });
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

  const compareImportedRows = (rows: ImportedStatementRow[]) => {
    try {
      if (!rows.some((row) => row.amount !== null)) {
        throw new Error("No valid transaction amounts were found to compare.");
      }
      const used = new Set<string>();
      const nextRows = rows.map((row, index): ComparisonStatementRow => {
        const candidates = entries.filter((entry) => {
          const net = Number(entry.debit || 0) - Number(entry.credit || 0);
          return row.amount !== null && Math.abs(net - row.amount) < 0.01 && !used.has(entry.id);
        });
        const ranked = candidates.map((entry) => {
          const days = row.date && entry.date ? Math.abs(new Date(entry.date).getTime() - new Date(row.date).getTime()) / 86400000 : 999;
          const text = `${entry.voucherNumber || ""} ${entry.narration || ""}`.toLowerCase();
          const referenceScore = row.reference && text.includes(row.reference.toLowerCase()) ? 25 : 0;
          return { entry, score: (days <= 3 ? 20 : days <= 7 ? 10 : 0) + referenceScore, days, referenceScore };
        }).sort((a, b) => b.score - a.score);
        const unique = ranked.length === 1
          ? ranked[0].days <= 7 || ranked[0].referenceScore > 0
          : ranked.length > 1 && ranked[0].score > ranked[1].score && ranked[0].score >= 10;
        const match = unique ? ranked[0]?.entry : undefined;
        if (match) used.add(match.id);
        return { ...row, id: `imported-${index}`, description: row.description || "Bank statement transaction", matchedEntryId: match?.id, status: match ? "MATCHED" : candidates.length ? "DISCREPANCY" : "UNMATCHED" };
      });
      setPendingRows(nextRows);
    setHasPendingImport(true);
      setSelectedStatementId(null);
      setExtractedStatement(null);
      toast({
        type: "success",
        title: "Statement verified and compared",
        message: `${nextRows.filter((row) => row.status === "MATCHED").length} matched automatically. Review unmatched or discrepant rows before saving.`,
      });
    } catch (err: any) {
      toast({ type: "error", title: "Verification failed", message: err.message || "The extracted statement could not be compared." });
    }
  };

  const handleStatementImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      let rows: ImportedStatementRow[];
      if (file.type.startsWith("image/") || /\.(png|jpe?g)$/i.test(file.name)) {
        rows = await extractImageRows(file);
      } else if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        rows = await extractPdfRows(file);
      } else {
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
        rows = extractTabularRows(XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "" }) as unknown[][]);
      }
      if (!rows.length) {
        throw new Error("No dated transaction amounts could be extracted from this statement file.");
      }

      setExtractedStatement({
        fileName: file.name,
        rows: [...rows].sort((a, b) => String(b.date).localeCompare(String(a.date))),
      });
    } catch (err: any) {
      toast({ type: "error", title: "Statement import failed", message: err.message || "Unable to extract statement transactions." });
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Bank Reconciliation</h2>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-surface-secondary dark:bg-surface">
              <Upload className="h-3.5 w-3.5" />
              {importing ? "Extracting Statement…" : "Import Statement"}
              <input type="file" accept=".csv,.xlsx,.xls,.pdf,.png,.jpg,.jpeg,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf,image/png,image/jpeg" className="hidden" onChange={handleStatementImport} disabled={importing} />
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
              disabled={Math.abs(difference) > 0.01 || statementBalance === "" || (!pendingRows.length && !activeStatement?.id)}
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
        <CalendarPicker mode="date" label="Statement Closing Date" value={statementDate} onChange={setStatementDate} className="h-9" />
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

      {loading ? <Skeleton className="h-56 w-full" /> : (
        <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">Statement vs accounting books</h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "MATCHED", "UNMATCHED", "DISCREPANCIES"] as ComparisonFilter[]).map((filter) => (
                <button key={filter} type="button" onClick={() => setComparisonFilter(filter)} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${comparisonFilter === filter ? "border-accent bg-accent text-white" : "border-border text-text-secondary hover:bg-surface-secondary"}`}>
                  {filter === "ALL" ? `All (${comparisonRows.length})` : filter === "DISCREPANCIES" ? `Discrepancies (${comparisonCounts.DISCREPANCY})` : `${filter[0]}${filter.slice(1).toLowerCase()} (${comparisonCounts[filter]})`}
                </button>
              ))}
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
            <div className="min-w-0 overflow-hidden rounded-lg border border-border">
              <div className="border-b border-border bg-surface-secondary/60 px-3 py-2 text-xs font-semibold text-text-primary">Bank statement lines ({visibleComparisonRows.length}/{comparisonRows.length})</div>
              <div className="max-h-[420px] overflow-y-auto divide-y divide-border/70">
                {visibleComparisonRows.length === 0 ? <div className="px-3 py-10 text-center text-xs text-text-tertiary">No statement lines in this view.</div> : visibleComparisonRows.map((row) => {
                  const matched = Boolean(effectiveMatch(row));
                  const selected = selectedStatementId === row.id;
                  return <div role="button" tabIndex={row.isLocked ? -1 : 0} key={row.id} onClick={() => !row.isLocked && setSelectedStatementId(row.id)} onKeyDown={(event) => { if ((event.key === "Enter" || event.key === " ") && !row.isLocked) setSelectedStatementId(row.id); }} className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-left text-xs ${selected ? "bg-accent/10" : matched ? "bg-emerald-500/5" : "hover:bg-surface-secondary/40"}`}>
                    <span className="min-w-0"><span className="block truncate font-medium text-text-primary">{row.description || "Bank transaction"}</span><span className="block truncate text-text-tertiary">{row.date} {row.reference ? `· ${row.reference}` : ""}</span></span>
                    <span className="flex shrink-0 items-center gap-2"><span className={`font-mono font-semibold ${Number(row.amount) >= 0 ? "text-emerald-600" : "text-rose-500"}`}>{row.amount === null ? "—" : formatINR(Number(row.amount))}</span>{matched && canEdit && !row.isLocked ? <span role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); handleUnmatch(row); }} className="text-[11px] text-text-secondary hover:text-danger">Unmatch</span> : null}<Badge variant={matched ? "success" : row.status === "DISCREPANCY" ? "warning" : "outline"}>{row.isLocked ? "Locked" : matched ? "Matched" : row.status === "DISCREPANCY" ? "Discrepancy" : "Unmatched"}</Badge>{pendingRows.length > 0 && !row.isPersisted ? <button type="button" aria-label="Remove imported statement line" title="Remove before saving" onClick={(event) => { event.stopPropagation(); removePendingRow(row); }} className="rounded p-1 text-text-tertiary hover:bg-danger/10 hover:text-danger"><X className="h-3.5 w-3.5" /></button> : null}</span>
                  </div>;
                })}
              </div>
            </div>
            <div className="min-w-0 overflow-hidden rounded-lg border border-border">
              <div className="border-b border-border bg-surface-secondary/60 px-3 py-2 text-xs font-semibold text-text-primary">Book transactions ({entries.length})</div>
              <div className="max-h-[420px] overflow-y-auto divide-y divide-border/70">
                {entries.length === 0 ? <div className="px-3 py-10 text-center text-xs text-text-tertiary">No book entries found for this bank account.</div> : entries.map((entry) => {
                  const matched = isEntryMatched(entry);
                  const selectedRow = comparisonRows.find((row) => row.id === selectedStatementId);
                  const canMatch = Boolean(selectedRow && !selectedRow.isLocked && !matched && candidateEntries(selectedRow).some((candidate) => candidate.id === entry.id) && canEdit);
                  const net = Number(entry.debit || 0) - Number(entry.credit || 0);
                  return <div key={entry.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-xs ${matched ? "bg-emerald-500/5" : ""}`}><div className="min-w-0"><div className="truncate font-medium text-text-primary">{entry.voucherNumber || "Journal entry"} · {entry.narration || "—"}</div><div className="text-text-tertiary">{String(entry.date).slice(0, 10)}</div></div><div className="flex shrink-0 items-center gap-2"><span className="font-mono font-semibold">{formatINR(net)}</span>{matched ? <Badge variant="success">Matched</Badge> : canMatch ? <Button type="button" size="sm" variant="outline" onClick={() => handleManualMatch(selectedRow!, entry)}>Match</Button> : null}</div></div>;
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <Modal
        isOpen={Boolean(extractedStatement)}
        onClose={() => setExtractedStatement(null)}
        title="Review extracted statement"
        description={extractedStatement?.fileName}
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2 text-xs text-text-secondary">
            Verify the extracted dates and amounts. Only confirmed rows will be compared with the selected bank account records.
          </div>
          <div className="max-h-80 overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-border bg-surface-secondary text-[11px] uppercase text-text-secondary">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Transaction Date</th>
                  <th className="px-3 py-2 text-right">Extracted Amount</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {extractedStatement?.rows.map((row, index) => (
                  <tr key={`${row.date}-${index}`}>
                    <td className="px-3 py-2 text-text-tertiary">{index + 1}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{row.date || "—"}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{row.amount === null ? "—" : formatINR(row.amount)}</td>
                    <td className={`px-3 py-2 ${row.amount === null ? "text-danger" : "text-emerald-600"}`}>
                      {row.amount === null ? "Amount not detected" : "Ready to compare"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setExtractedStatement(null)}>Cancel</Button>
            <Button type="button" variant="primary" disabled={!extractedStatement?.rows.some((row) => row.amount !== null)} onClick={() => extractedStatement && compareImportedRows(extractedStatement.rows)}>
              Verify &amp; Compare
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function PartyBalanceScreen({
  mode,
  onActionClick,
  canExportPrint = true,
}: {
  mode: "CUSTOMER" | "SUPPLIER";
  onActionClick?: (partyId: string) => void;
  canExportPrint?: boolean;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [asOf, setAsOf] = useState(today());
  const [statementParty, setStatementParty] = useState<any | null>(null);
  const [statementRows, setStatementRows] = useState<any[]>([]);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [statementSortOrder, setStatementSortOrder] = useState<"newest" | "oldest">("newest");

  const isCustomer = mode === "CUSTOMER";
  const showAction = !isCustomer && Boolean(onActionClick);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(isCustomer ? "/accounting/receivables" : "/accounting/payables", {
        params: { asOf, ...(isCustomer ? {} : { includeSettled: true }) },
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

  useAutoRefresh(loadData);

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
        latestDate: string;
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
        latestDate: "",
      };
      const bal = Number(r.balance || 0);
      existing.totalInvoiced += Number(r.total || 0);
      existing.totalSettled += Number(r.paid || 0);
      existing.outstanding += bal;
      const docDate = String(r.invoiceDate || r.billDate || r.date || r.dueDate || "").slice(0, 10);
      if (docDate && (!existing.latestDate || docDate > existing.latestDate)) {
        existing.latestDate = docDate;
      }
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
    return Array.from(map.values())
      .filter((p) => {
        if (p.outstanding <= 0.005) return false;
        if (overdueOnly && p.overdueAmount <= 0) return false;
        if (q && !p.partyName.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) =>
        sortOrder === "oldest"
          ? a.latestDate.localeCompare(b.latestDate)
          : b.latestDate.localeCompare(a.latestDate),
      );
  }, [rows, search, overdueOnly, isCustomer, sortOrder]);

  const sortedStatementRows = useMemo(
    () => (statementSortOrder === "oldest" ? [...statementRows].reverse() : statementRows),
    [statementRows, statementSortOrder],
  );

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
        </div>
        {canExportPrint && <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            exportToExcel(
              isCustomer ? "receivables.xlsx" : "payables.xlsx",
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
          Export Excel
        </Button>}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-h-[84px] rounded-xl border border-border/80 bg-slate-50/70 p-4 dark:bg-surface-secondary/30">
          <div className="text-[11px] uppercase text-text-tertiary">
            {isCustomer ? "Total Receivable" : "Total Payable"}
          </div>
          <div className="mt-1 font-mono text-base font-semibold text-text-primary">
            {formatINR(summary.totalOutstanding)}
          </div>
        </div>
        <div className="min-h-[84px] rounded-xl border border-danger/30 bg-red-50/50 p-4 dark:bg-red-950/20">
          <div className="text-[11px] uppercase text-danger">Overdue Amount</div>
          <div className="mt-1 font-mono text-base font-semibold text-danger">
            {formatINR(summary.totalOverdue)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border/70 bg-surface-secondary/30 p-3 sm:grid-cols-[minmax(0,1fr)_220px_180px_auto]">
        <div className="min-w-0"><label className="mb-1 block text-xs font-medium text-text-secondary">Search</label><Input placeholder={`Search ${isCustomer ? "customer" : "supplier"}...`} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <CalendarPicker mode="date" label="As of Date" value={asOf} onChange={setAsOf} className="h-9" />
        <div className="min-w-0">
          <label className="mb-1 block text-xs font-medium text-text-secondary">Sort</label>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <option value="newest">Newest to Oldest</option>
            <option value="oldest">Oldest to Newest</option>
          </select>
        </div>
        <label className="flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-secondary"><input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} /><span>Overdue only</span></label>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : (
        <div className="min-w-0 overflow-x-auto rounded-xl border border-border/80 bg-white dark:bg-surface">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-[11px] uppercase text-text-secondary dark:bg-surface-secondary">
              <tr>
                <th className="px-4 py-2.5">{isCustomer ? "Customer Name" : "Supplier Name"}</th>
                <th className="px-4 py-2.5 text-right">{isCustomer ? "Total Invoiced" : "Total Billed"}</th>
                <th className="px-4 py-2.5 text-right">{isCustomer ? "Total Received" : "Total Paid"}</th>
                <th className="px-4 py-2.5 text-right">Outstanding Amount</th>
                <th className="px-4 py-2.5">Oldest Due Date</th>
                {showAction && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {groupedParties.length === 0 ? (
                <tr className="h-11">
                  <td colSpan={showAction ? 6 : 5} className="px-4 py-8 text-center text-text-tertiary">
                    No outstanding {isCustomer ? "receivables" : "payables"} found.
                  </td>
                </tr>
              ) : (
                groupedParties.map((p) => (
                  <tr key={p.partyId} className="hover:bg-slate-50/60 dark:hover:bg-surface-secondary/20">
                    <td className="px-4 py-3 font-medium">
                      <button type="button" onClick={() => openStatement(p)} className="text-left text-accent transition-transform hover:-translate-y-px">
                        {p.partyName}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(p.totalInvoiced)}</td>
                    <td className="px-4 py-3 text-right font-mono text-text-secondary">{formatINR(p.totalSettled)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(p.outstanding)}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {p.oldestDueDate ? (
                        <span className={p.overdueAmount > 0 ? "text-danger font-medium" : ""}>
                          {new Date(p.oldestDueDate).toLocaleDateString()}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    {showAction && (
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="primary" onClick={() => onActionClick?.(p.partyId)} className="h-7 px-2.5 text-xs">
                          Make Payment
                        </Button>
                      </td>
                    )}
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
        <div className="accounting-print-root space-y-3">
          <h2 className="hidden text-base font-semibold text-black print:block">{isCustomer ? "Customer" : "Supplier"} Statement · {statementParty?.partyName || ""}</h2>
          <div className="accounting-print-controls flex items-center justify-end gap-2">
            <select
              aria-label="Sort statement entries"
              value={statementSortOrder}
              onChange={(e) => setStatementSortOrder(e.target.value as "newest" | "oldest")}
              className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <option value="newest">Newest to Oldest</option>
              <option value="oldest">Oldest to Newest</option>
            </select>
            {canExportPrint && <Button size="sm" variant="secondary" onClick={() => window.print()} icon={<Printer className="h-3.5 w-3.5" />}>
              Print / PDF
            </Button>}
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
                {sortedStatementRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-text-tertiary">
                      No statement entries found.
                    </td>
                  </tr>
                ) : (
                  sortedStatementRows.map((row: any, i: number) => (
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

export function ReceivablesScreen({ canExportPrint = true }: { canExportPrint?: boolean }) {
  return <PartyBalanceScreen mode="CUSTOMER" canExportPrint={canExportPrint} />;
}

export function PayablesScreen({ onMakePayment, canPay, canExportPrint = true }: { onMakePayment: (supplierId: string) => void; canPay: boolean; canExportPrint?: boolean }) {
  return <PartyBalanceScreen mode="SUPPLIER" onActionClick={canPay ? onMakePayment : undefined} canExportPrint={canExportPrint} />;
}
