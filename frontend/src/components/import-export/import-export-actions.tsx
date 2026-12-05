"use client";
import React, { useRef, useState } from "react";
import { Download, History, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { apiDownload, apiFetch, saveDownloadedFile } from "@/lib/api";
import { useToast } from "@/components/ui/toast";

export function ImportExportActions({ operation, canImport = false, onComplete }: { operation: string; canImport?: boolean; onComplete?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyJobs, setHistoryJobs] = useState<any[]>([]);
  const { toast } = useToast();
  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await apiFetch(`/import-export/jobs?page=1&limit=20`);
      setHistoryJobs((res?.data || []).filter((job: any) => !operation || job.operation === operation));
    } catch (error: any) {
      toast({ title: "Failed to load history", message: error.message, type: "error" });
    } finally {
      setHistoryLoading(false);
    }
  };
  const openHistory = () => {
    setHistoryOpen(true);
    loadHistory();
  };
  const download = async (endpoint: string, fallback: string) => {
    setBusy(true);
    try { saveDownloadedFile(await apiDownload(endpoint, {}, fallback)); }
    catch (error: any) { toast({ title: "Download failed", message: error.message, type: "error" }); }
    finally { setBusy(false); }
  };
  const downloadTemplate = () => {
    const fallback = operation === "catalog" ? "products-import.xlsx" : `nirvagam-${operation}-template-v2.xlsx`;
    return download(`/import-export/templates/${operation}`, fallback);
  };
  const waitForJob = async (id: string) => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const job = await apiFetch(`/import-export/jobs/${id}`);
      if (["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"].includes(job.status)) return job;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return null;
  };
  const showFailureWarnings = (errList: any[]) => {
    const maxWarnings = 5;
    errList.slice(0, maxWarnings).forEach((err: any) => {
      const loc = [err?.sheet, err?.row ? `Row ${err.row}` : "", err?.record].filter(Boolean).join(" • ");
      toast({
        title: loc ? `Failed: ${loc}` : "Record failed",
        message: err?.message || "Unknown import error",
        type: "warning",
        duration: 8000,
      });
    });
    if (errList.length > maxWarnings) {
      toast({
        title: `${errList.length - maxWarnings} more record(s) failed`,
        message: "Check Import History for the full error report.",
        type: "warning",
        duration: 8000,
      });
    }
  };
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const body = new FormData(); body.append("file", file);
      const result = await apiFetch(`/import-export/inventory/${operation}/validate`, { method: "POST", body });
      const errors = result?.errors || [];
      const id = result?.id;
      if (result?.alreadyProcessed && result.status !== "READY") {
        toast({ title: "Import already submitted", message: `This file is already ${String(result.status).toLowerCase()}. Check Import History for its result.`, type: result.status === "FAILED" ? "error" : "info" });
        return;
      }
      if (errors.length === 0 && (result?.validRows ?? 0) === 0 && (result?.skippedRows ?? 0) > 0) {
        toast({ title: "Duplicate SKUs found", message: `${result.skippedRows} duplicate SKU(s) found in database. 0 new rows imported.`, type: "info", duration: 6000 });
        return;
      }
      if ((result?.validRows ?? 0) === 0 && errors.length > 0) {
        toast({
          title: "Import completed with errors",
          message: `0 inserted, ${result?.skippedRows || 0} skipped, ${errors.length} failed.`,
          type: "warning",
          duration: 6000,
        });
        showFailureWarnings(errors);
        return;
      }
      const confirmed = await apiFetch(`/import-export/${id}/confirm`, { method: "POST", body: JSON.stringify({ mode: "CREATE_ONLY", allowPartial: true }) });
      const finalJob = await waitForJob(confirmed.id || id);
      const insertedCount = finalJob?.successRows || 0;
      const skippedCount = finalJob?.skippedRows ?? result?.skippedRows ?? 0;
      const failedCount = finalJob?.failedRows || 0;
      const jobErrors = finalJob?.result?.errors || errors;
      if (insertedCount > 0) onComplete?.();
      toast({
        title: failedCount > 0 ? (insertedCount > 0 ? "Import partially completed" : "Import completed with errors") : "Import completed",
        message: finalJob
          ? `${insertedCount} inserted, ${skippedCount} duplicate SKU(s) skipped, ${failedCount} failed.`
          : "The import is still processing. Check Import History for progress.",
        type: failedCount > 0 ? "warning" : "success",
        duration: 6000,
      });
      if (jobErrors.length > 0) showFailureWarnings(jobErrors);
    } catch (error: any) { toast({ title: "Import failed", message: error.message, type: "error", duration: 6000 }); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return <div className="flex gap-2">
    {canImport && <><input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(event) => event.target.files?.[0] && upload(event.target.files[0])} /><Button size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()} icon={<Upload className="h-3.5 w-3.5" />}>{busy ? "Validating…" : "Import"}</Button><Button size="sm" variant="secondary" disabled={busy} onClick={openHistory} icon={<History className="h-3.5 w-3.5" />}>History</Button></>}
    <Button size="sm" variant="secondary" disabled={busy} onClick={downloadTemplate} icon={<Download className="h-3.5 w-3.5" />}>Excel template</Button>
    <Modal isOpen={historyOpen} onClose={() => setHistoryOpen(false)} title="Import History" maxWidth="lg">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs text-text-secondary">Recent {operation} import runs and error reports.</p>
          <Button size="sm" variant="secondary" disabled={historyLoading} onClick={loadHistory} icon={<RefreshCw className="h-3.5 w-3.5" />}>Refresh</Button>
        </div>
        {historyLoading ? (
          <p className="py-6 text-center text-xs text-text-secondary">Loading import history…</p>
        ) : historyJobs.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-secondary">No import history found yet.</p>
        ) : (
          <div className="max-h-96 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {historyJobs.map((job: any) => {
              const jobErrors = job?.result?.errors || job?.validation?.errors || [];
              const skippedDetails = job?.validation?.skippedDetails || jobErrors.filter((e: any) => e.status === "skipped");
              const skippedCount = job.skippedRows ?? job?.validation?.skippedRows ?? 0;
              const badgeVariant = job.status === "COMPLETED" ? "success" : job.status === "PARTIAL" ? "warning" : job.status === "FAILED" ? "danger" : "neutral";
              const reasonText =
                job.errorMessage ||
                jobErrors.find((e: any) => e.status !== "skipped")?.message ||
                (skippedDetails.length ? `Duplicate SKUs skipped: ${skippedDetails.slice(0, 3).map((d: any) => d.record).join(", ")}${skippedDetails.length > 3 ? ` (+${skippedDetails.length - 3} more)` : ""}` : "");
              return (
                <div key={job.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-text-primary">{job.fileName || "import.xlsx"}</span>
                      <Badge variant={badgeVariant as any}>{job.status}</Badge>
                    </div>
                    <p className="text-[11px] text-text-secondary">
                      {new Date(job.createdAt).toLocaleString()} • {job.successRows || 0} inserted • {skippedCount} skipped • {job.failedRows || 0} failed
                    </p>
                    {reasonText && (
                      <p className="truncate text-[11px] text-amber-700 dark:text-amber-400" title={reasonText}>
                        {jobErrors[0]?.record && !reasonText.startsWith("Duplicate SKUs") ? `${jobErrors[0].record}: ` : ""}{reasonText}
                      </p>
                    )}
                  </div>
                  {(job.failedRows > 0 || jobErrors.length > 0 || skippedCount > 0) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => download(`/import-export/jobs/${job.id}/errors`, `import-errors-${job.id}.xlsx`)}
                      icon={<Download className="h-3.5 w-3.5" />}
                    >
                      Report
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  </div>;
}
