"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { INDIAN_STATES } from "@/lib/indian-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Truck,
  XCircle,
} from "lucide-react";

type ReturnMode = "GSTR1" | "GSTR3B" | "ECOMPLIANCE";

type Gstr1Tab =
  | "B2B"
  | "B2CL"
  | "B2CS"
  | "CDNR"
  | "HSN"
  | "DOCS"
  | "CHECKS";

interface Gstr3bData {
  period: string;
  fp: string;
  gstin: string;
  legalName: string;
  branches: Array<{
    id: string;
    name: string;
    code: string;
    gstin?: string | null;
    stateCode?: string | null;
  }>;
  summary: {
    outwardTaxable: number;
    nilExemptTaxable: number;
    nonGstTaxable: number;
    totalOutputTax: number;
    totalEligibleItc: number;
    totalReversedItc: number;
    totalIneligibleItc: number;
    totalCashPayable: number;
    carryForwardItc: number;
  };
  table31: {
    outwardTaxable: { taxable: number; igst: number; cgst: number; sgst: number; cess: number };
    outwardZeroRated: { taxable: number; igst: number };
    outwardNilExempt: { taxable: number };
    inwardRcm: { taxable: number; igst: number; cgst: number; sgst: number };
    outwardNonGst: { taxable: number };
  };
  table32: Array<{ posCode: string; taxable: number; igst: number }>;
  table4: {
    eligible: {
      purchases: { igst: number; cgst: number; sgst: number; taxable: number; count: number };
      expenses: { igst: number; cgst: number; sgst: number; taxable: number; count: number };
      allOtherItc: { igst: number; cgst: number; sgst: number };
    };
    reversed: { igst: number; cgst: number; sgst: number; taxable: number; count: number };
    netItc: { igst: number; cgst: number; sgst: number };
    ineligible: { igst: number; cgst: number; sgst: number; taxable: number; count: number };
  };
  table61: Array<{
    head: string;
    taxPayable: number;
    paidThroughIgst: number;
    paidThroughCgst: number;
    paidThroughSgst: number;
    taxPaidInCash: number;
    closingItcBalance: number;
  }>;
  warnings: Array<{
    severity: "WARNING";
    code: string;
    message: string;
    href?: string;
  }>;
}

interface EComplianceInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceType: string;
  customerName: string;
  customerGstin: string | null;
  posCode: string;
  taxableValue: number;
  totalTax: number;
  grandTotal: number;
  sellerGstin: string;
  eInvoiceEligible: boolean;
  ewayBillEligible: boolean;
  missingHsn: boolean;
  deliveryMetadata: Record<string, any>;
  irn: string | null;
  ackNo: string | null;
  ackDate: string | null;
  irnStatus: string;
  ewayBillNo: string | null;
  ewayBillDate: string | null;
  ewayBillValidUpto: string | null;
  ewayBillStatus: string;
  nicPayload: any;
}

interface EComplianceData {
  period: string;
  gstin: string;
  legalName: string;
  branches: Array<{
    id: string;
    name: string;
    code: string;
    gstin?: string | null;
    stateCode?: string | null;
  }>;
  summary: {
    totalDocuments: number;
    irnEligible: number;
    irnGenerated: number;
    irnPending: number;
    ewbEligible: number;
    ewbGenerated: number;
    ewbPending: number;
  };
  invoices: EComplianceInvoice[];
}

interface Gstr1Data {
  period: string;
  fp: string;
  gstin: string;
  legalName: string;
  branches: Array<{
    id: string;
    name: string;
    code: string;
    gstin?: string | null;
    stateCode?: string | null;
  }>;
  summary: {
    b2bCount: number;
    b2clCount: number;
    b2csRowCount: number;
    cdnrCount: number;
    cdnurCount: number;
    hsnCount: number;
    netTaxable: number;
    netCgst: number;
    netSgst: number;
    netIgst: number;
    netTax: number;
    errorCount: number;
    warningCount: number;
    readyToFile: boolean;
  };
  sections: {
    b2b: any[];
    b2cl: any[];
    b2cs: any[];
    cdnr: any[];
    cdnur: any[];
    hsn: any[];
    docsIssued: any[];
  };
  validationIssues: Array<{
    severity: "ERROR" | "WARNING";
    code: string;
    message: string;
    docId?: string;
    docNumber?: string;
    href?: string;
  }>;
}

const fmtINR = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n || 0);

const fmtDate = (iso: string) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}-${m}-${y}`;
};

const getStateLabel = (code?: string) => {
  if (!code) return "—";
  const match = INDIAN_STATES.find((s) => s.code === code);
  return match ? `${code} - ${match.name}` : code;
};

const downloadFile = (filename: string, content: string, mime: string) => {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export default function GstManagementPage() {
  const { toast } = useToast();
  const [returnMode, setReturnMode] = useState<ReturnMode>("GSTR1");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [branchId, setBranchId] = useState<string>("");
  const [tab, setTab] = useState<Gstr1Tab>("B2B");
  const [data, setData] = useState<Gstr1Data | null>(null);
  const [gstr3b, setGstr3b] = useState<Gstr3bData | null>(null);
  const [eCompliance, setECompliance] = useState<EComplianceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // E-Way Bill Modal
  const [ewbTarget, setEwbTarget] = useState<EComplianceInvoice | null>(null);
  const [ewbMode, setEwbMode] = useState("ROAD");
  const [ewbDistance, setEwbDistance] = useState("50");
  const [ewbVehicle, setEwbVehicle] = useState("");
  const [ewbTransporterId, setEwbTransporterId] = useState("");
  const [ewbTransporterName, setEwbTransporterName] = useState("");

  const loadReturnData = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint =
        returnMode === "GSTR1"
          ? "/reports/gstr1"
          : returnMode === "GSTR3B"
            ? "/reports/gstr3b"
            : "/reports/e-compliance";
      const res = await apiFetch(endpoint, {
        params: {
          month,
          branchId: branchId || undefined,
        },
      });
      const payload = res?.data || res;
      if (returnMode === "GSTR1") {
        setData(payload as Gstr1Data);
      } else if (returnMode === "GSTR3B") {
        setGstr3b(payload as Gstr3bData);
      } else {
        setECompliance(payload as EComplianceData);
      }
    } catch (err: any) {
      toast({
        type: "error",
        title: `Failed to load ${
          returnMode === "GSTR1"
            ? "GSTR-1"
            : returnMode === "GSTR3B"
              ? "GSTR-3B"
              : "E-Compliance"
        } data`,
        message: err?.message || "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [returnMode, month, branchId, toast]);

  useEffect(() => {
    void loadReturnData();
  }, [loadReturnData]);

  const allNotes = useMemo(() => {
    if (!data) return [];
    return [
      ...data.sections.cdnr.map((r) => ({ ...r, regStatus: "Registered (CDNR)" })),
      ...data.sections.cdnur.map((r) => ({ ...r, regStatus: "Unregistered (CDNUR)" })),
    ];
  }, [data]);

  const exportGstr1Json = () => {
    if (!data) return;
    if (data.summary.errorCount > 0) {
      toast({
        type: "warning",
        title: "Exported with validation errors",
        message: `${data.summary.errorCount} blocking issue(s) should be fixed in Pre-Filing Checks before portal upload.`,
      });
    }

    const groupByGstin = (rows: any[]) => {
      const map = new Map<string, any[]>();
      for (const r of rows) {
        const ctin = r.customerGstin || "";
        if (!map.has(ctin)) map.set(ctin, []);
        map.get(ctin)!.push(r);
      }
      return Array.from(map.entries()).map(([ctin, invs]) => ({
        ctin,
        inv: invs.map((inv) => ({
          inum: inv.invoiceNumber,
          idt: fmtDate(inv.invoiceDate),
          val: inv.invoiceValue,
          pos: inv.posCode,
          rchrg: "N",
          inv_typ: "R",
          itms: (inv.items || []).map((it: any, idx: number) => ({
            num: idx + 1,
            itm_det: {
              rt: it.rate,
              txval: it.taxableValue,
              iamt: it.igst,
              camt: it.cgst,
              samt: it.sgst,
              csamt: 0,
            },
          })),
        })),
      }));
    };

    const payload = {
      gstin: data.gstin,
      fp: data.fp,
      gt: 0,
      cur_gt: 0,
      b2b: groupByGstin(data.sections.b2b),
      b2cl: Object.entries(
        data.sections.b2cl.reduce((acc: Record<string, any[]>, inv) => {
          acc[inv.posCode] = acc[inv.posCode] || [];
          acc[inv.posCode].push({
            inum: inv.invoiceNumber,
            idt: fmtDate(inv.invoiceDate),
            val: inv.invoiceValue,
            itms: (inv.items || []).map((it: any, idx: number) => ({
              num: idx + 1,
              itm_det: {
                rt: it.rate,
                txval: it.taxableValue,
                iamt: it.igst,
                csamt: 0,
              },
            })),
          });
          return acc;
        }, {}),
      ).map(([pos, inv]) => ({ pos, inv })),
      b2cs: data.sections.b2cs.map((row) => ({
        sply_ty: row.supplyType,
        rt: row.gstRate,
        typ: "OE",
        pos: row.posCode,
        txval: row.taxableValue,
        iamt: row.igst,
        camt: row.cgst,
        samt: row.sgst,
        csamt: 0,
      })),
      cdnr: data.sections.cdnr.map((r) => ({
        ctin: r.customerGstin,
        nt: [
          {
            nt_num: r.invoiceNumber,
            nt_dt: fmtDate(r.invoiceDate),
            ntty: r.noteType,
            val: r.invoiceValue,
            pos: r.posCode,
            rchrg: "N",
            itms: (r.items || []).map((it: any, idx: number) => ({
              num: idx + 1,
              itm_det: {
                rt: it.rate,
                txval: it.taxableValue,
                iamt: it.igst,
                camt: it.cgst,
                samt: it.sgst,
                csamt: 0,
              },
            })),
          },
        ],
      })),
      cdnur: data.sections.cdnur.map((r) => ({
        nt_num: r.invoiceNumber,
        nt_dt: fmtDate(r.invoiceDate),
        ntty: r.noteType,
        val: r.invoiceValue,
        pos: r.posCode,
        typ: "B2CL",
        itms: (r.items || []).map((it: any, idx: number) => ({
          num: idx + 1,
          itm_det: {
            rt: it.rate,
            txval: it.taxableValue,
            iamt: it.igst,
            csamt: 0,
          },
        })),
      })),
      hsn: {
        data: data.sections.hsn.map((h, idx) => ({
          num: idx + 1,
          hsn_sc: h.hsnCode,
          desc: h.description,
          uqc: h.uqc,
          qty: h.totalQty,
          rt: h.gstRate,
          txval: h.taxableValue,
          iamt: h.igst,
          camt: h.cgst,
          samt: h.sgst,
          csamt: 0,
        })),
      },
      doc_issue: {
        doc_det: data.sections.docsIssued.map((d, idx) => ({
          doc_num: idx + 1,
          docs: [
            {
              num: 1,
              from: d.fromNumber,
              to: d.toNumber,
              totnum: d.totalIssued,
              cancel: d.cancelled,
              net_issue: d.netIssued,
            },
          ],
        })),
      },
    };

    downloadFile(
      `GSTR1_${data.gstin || "UNREG"}_${data.fp}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8",
    );
    toast({
      type: "success",
      title: "GSTR-1 JSON exported",
      message: `Saved GSTR1_${data.gstin || "UNREG"}_${data.fp}.json`,
    });
  };

  const exportActiveCsv = () => {
    if (!data) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];

    if (tab === "B2B") {
      headers = ["Receiver GSTIN", "Customer", "Invoice No", "Date", "Place of Supply", "Taxable", "CGST", "SGST", "IGST", "Invoice Value"];
      rows = data.sections.b2b.map((r) => [r.customerGstin, r.customerName, r.invoiceNumber, r.invoiceDate, r.posCode, r.taxableValue, r.cgst, r.sgst, r.igst, r.invoiceValue]);
    } else if (tab === "B2CL") {
      headers = ["Customer", "Invoice No", "Date", "Place of Supply", "Taxable", "IGST", "Invoice Value"];
      rows = data.sections.b2cl.map((r) => [r.customerName, r.invoiceNumber, r.invoiceDate, r.posCode, r.taxableValue, r.igst, r.invoiceValue]);
    } else if (tab === "B2CS") {
      headers = ["Supply Type", "Place of Supply", "GST %", "Taxable", "CGST", "SGST", "IGST", "Total Value"];
      rows = data.sections.b2cs.map((r) => [r.supplyType, r.posCode, r.gstRate, r.taxableValue, r.cgst, r.sgst, r.igst, r.totalValue]);
    } else if (tab === "CDNR") {
      headers = ["Category", "GSTIN", "Customer", "Note No", "Date", "Type", "POS", "Taxable", "CGST", "SGST", "IGST", "Value"];
      rows = allNotes.map((r) => [r.regStatus, r.customerGstin || "", r.customerName, r.invoiceNumber, r.invoiceDate, r.noteType === "C" ? "Credit" : "Debit", r.posCode, r.taxableValue, r.cgst, r.sgst, r.igst, r.invoiceValue]);
    } else if (tab === "HSN") {
      headers = ["HSN/SAC", "Description", "UQC", "GST %", "Total Qty", "Taxable", "CGST", "SGST", "IGST", "Total Value"];
      rows = data.sections.hsn.map((h) => [h.hsnCode, h.description, h.uqc, h.gstRate, h.totalQty, h.taxableValue, h.cgst, h.sgst, h.igst, h.totalValue]);
    } else if (tab === "DOCS") {
      headers = ["Document Type", "From No", "To No", "Total Issued", "Cancelled", "Net Issued"];
      rows = data.sections.docsIssued.map((d) => [d.docType, d.fromNumber, d.toNumber, d.totalIssued, d.cancelled, d.netIssued]);
    } else {
      headers = ["Severity", "Code", "Document", "Message"];
      rows = data.validationIssues.map((i) => [i.severity, i.code, i.docNumber || "", i.message]);
    }

    const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
    downloadFile(`GSTR1_${tab}_${data.period}.csv`, csv, "text/csv;charset=utf-8");
  };

  const exportGstr3bJson = () => {
    if (!gstr3b) return;
    const payload = {
      gstin: gstr3b.gstin,
      ret_period: gstr3b.fp,
      sup_details: {
        osup_det: {
          txval: gstr3b.table31.outwardTaxable.taxable,
          iamt: gstr3b.table31.outwardTaxable.igst,
          camt: gstr3b.table31.outwardTaxable.cgst,
          samt: gstr3b.table31.outwardTaxable.sgst,
          csamt: 0,
        },
        osup_zero: { txval: 0, iamt: 0, csamt: 0 },
        osup_nil_exmp: { txval: gstr3b.table31.outwardNilExempt.taxable },
        isup_rev: { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 },
        osup_nongst: { txval: gstr3b.table31.outwardNonGst.taxable },
      },
      inter_sup: {
        unreg_details: gstr3b.table32.map((r) => ({
          pos: r.posCode,
          txval: r.taxable,
          iamt: r.igst,
        })),
      },
      itc_elg: {
        itc_avl: [
          {
            ty: "OTH",
            iamt: gstr3b.table4.eligible.allOtherItc.igst,
            camt: gstr3b.table4.eligible.allOtherItc.cgst,
            samt: gstr3b.table4.eligible.allOtherItc.sgst,
            csamt: 0,
          },
        ],
        itc_rev: [
          {
            ty: "OTH",
            iamt: gstr3b.table4.reversed.igst,
            camt: gstr3b.table4.reversed.cgst,
            samt: gstr3b.table4.reversed.sgst,
            csamt: 0,
          },
        ],
        itc_net: {
          iamt: gstr3b.table4.netItc.igst,
          camt: gstr3b.table4.netItc.cgst,
          samt: gstr3b.table4.netItc.sgst,
          csamt: 0,
        },
        itc_inelg: [
          {
            ty: "OTH",
            iamt: gstr3b.table4.ineligible.igst,
            camt: gstr3b.table4.ineligible.cgst,
            samt: gstr3b.table4.ineligible.sgst,
            csamt: 0,
          },
        ],
      },
    };
    downloadFile(
      `GSTR3B_${gstr3b.gstin || "UNREG"}_${gstr3b.fp}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8",
    );
    toast({
      type: "success",
      title: "GSTR-3B JSON exported",
      message: `Saved GSTR3B_${gstr3b.gstin || "UNREG"}_${gstr3b.fp}.json`,
    });
  };

  const exportGstr3bCsv = () => {
    if (!gstr3b) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Section", "Description", "Taxable", "IGST", "CGST", "SGST", "Cash Payable / Balance"],
      ["3.1(a)", "Outward taxable supplies", gstr3b.table31.outwardTaxable.taxable, gstr3b.table31.outwardTaxable.igst, gstr3b.table31.outwardTaxable.cgst, gstr3b.table31.outwardTaxable.sgst, ""],
      ["3.1(c)", "Nil rated / Exempted (Bill of Supply)", gstr3b.table31.outwardNilExempt.taxable, 0, 0, 0, ""],
      ["3.1(e)", "Non-GST outward supplies", gstr3b.table31.outwardNonGst.taxable, 0, 0, 0, ""],
      ["4A(5)", "All other ITC (Purchases + Expenses)", "", gstr3b.table4.eligible.allOtherItc.igst, gstr3b.table4.eligible.allOtherItc.cgst, gstr3b.table4.eligible.allOtherItc.sgst, ""],
      ["4B(2)", "ITC Reversed (Purchase Returns)", "", gstr3b.table4.reversed.igst, gstr3b.table4.reversed.cgst, gstr3b.table4.reversed.sgst, ""],
      ["4C", "Net Eligible ITC", "", gstr3b.table4.netItc.igst, gstr3b.table4.netItc.cgst, gstr3b.table4.netItc.sgst, ""],
      ...gstr3b.table61.map((r) => ["6.1", `${r.head} Set-off`, r.taxPayable, r.paidThroughIgst, r.paidThroughCgst, r.paidThroughSgst, `Cash: ${r.taxPaidInCash} | Cls ITC: ${r.closingItcBalance}`]),
    ];
    downloadFile(
      `GSTR3B_Summary_${gstr3b.period}.csv`,
      rows.map((r) => r.map(esc).join(",")).join("\n"),
      "text/csv;charset=utf-8",
    );
  };

  const handleGenerateIrn = async (inv: EComplianceInvoice) => {
    setBusyId(inv.id);
    try {
      await apiFetch(`/reports/e-compliance/${inv.id}/irn`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      toast({
        type: "success",
        title: "IRN Generated",
        message: `E-Invoice IRN saved for ${inv.invoiceNumber}.`,
      });
      await loadReturnData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "IRN Generation Failed",
        message: err?.message || "Check customer GSTIN and item HSN codes.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelIrn = async (inv: EComplianceInvoice) => {
    setBusyId(inv.id);
    try {
      await apiFetch(`/reports/e-compliance/${inv.id}/irn/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled in GST Management" }),
      });
      toast({
        type: "success",
        title: "IRN Cancelled",
        message: `IRN cancelled for ${inv.invoiceNumber}.`,
      });
      await loadReturnData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "IRN Cancel Failed",
        message: err?.message || "Unable to cancel IRN.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const openEwbModal = (inv: EComplianceInvoice) => {
    setEwbTarget(inv);
    setEwbMode(String(inv.deliveryMetadata?.transportMode || "ROAD"));
    setEwbDistance(String(inv.deliveryMetadata?.distanceKm || "50"));
    setEwbVehicle(String(inv.deliveryMetadata?.vehicleNumber || ""));
    setEwbTransporterId(String(inv.deliveryMetadata?.transporterId || ""));
    setEwbTransporterName(String(inv.deliveryMetadata?.transporterName || ""));
  };

  const handleGenerateEwb = async () => {
    if (!ewbTarget) return;
    setBusyId(ewbTarget.id);
    try {
      await apiFetch(`/reports/e-compliance/${ewbTarget.id}/eway-bill`, {
        method: "POST",
        body: JSON.stringify({
          transportMode: ewbMode,
          distanceKm: Number(ewbDistance || 50),
          vehicleNumber: ewbVehicle,
          transporterId: ewbTransporterId,
          transporterName: ewbTransporterName,
        }),
      });
      toast({
        type: "success",
        title: "E-Way Bill Generated",
        message: `E-Way Bill saved for ${ewbTarget.invoiceNumber}.`,
      });
      setEwbTarget(null);
      await loadReturnData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "E-Way Bill Failed",
        message: err?.message || "Unable to generate E-Way Bill.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelEwb = async (inv: EComplianceInvoice) => {
    setBusyId(inv.id);
    try {
      await apiFetch(`/reports/e-compliance/${inv.id}/eway-bill/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled in GST Management" }),
      });
      toast({
        type: "success",
        title: "E-Way Bill Cancelled",
        message: `E-Way Bill cancelled for ${inv.invoiceNumber}.`,
      });
      await loadReturnData();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Cancel Failed",
        message: err?.message || "Unable to cancel E-Way Bill.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const exportNicEInvoiceBulk = () => {
    if (!eCompliance) return;
    const eligible = eCompliance.invoices
      .filter((i) => i.eInvoiceEligible)
      .map((i) => i.nicPayload);
    downloadFile(
      `NIC_EInvoice_${eCompliance.gstin || "UNREG"}_${eCompliance.period}.json`,
      JSON.stringify(eligible, null, 2),
      "application/json;charset=utf-8",
    );
  };

  const exportNicEwbBulk = () => {
    if (!eCompliance) return;
    const payload = {
      version: "1.0.0",
      billLists: eCompliance.invoices
        .filter((i) => i.ewayBillEligible)
        .map((i) => ({
          userGstin: i.sellerGstin,
          supplyType: "O",
          subSupplyType: 1,
          docType: i.invoiceType === "DELIVERY_CHALLAN" ? "CHL" : "INV",
          docNo: i.invoiceNumber,
          docDate: fmtDate(i.invoiceDate),
          fromGstin: i.sellerGstin,
          toGstin: i.customerGstin || "URP",
          toTrdName: i.customerName,
          toStateCode: Number(i.posCode || 33),
          totInvValue: i.grandTotal,
          transMode: 1,
          transDistance: Number(i.deliveryMetadata?.distanceKm || 50),
          vehicleNo: i.deliveryMetadata?.vehicleNumber || "",
          transporterId: i.deliveryMetadata?.transporterId || "",
          itemList: (i.nicPayload?.ItemList || []).map((it: any) => ({
            productName: it.PrdDesc,
            hsnCode: Number(it.HsnCd || 0),
            quantity: it.Qty,
            qtyUnit: it.Unit,
            taxableAmount: it.AssAmt,
            cgstRate: i.posCode === (i.sellerGstin || "").slice(0, 2) ? it.GstRt / 2 : 0,
            sgstRate: i.posCode === (i.sellerGstin || "").slice(0, 2) ? it.GstRt / 2 : 0,
            igstRate: i.posCode !== (i.sellerGstin || "").slice(0, 2) ? it.GstRt : 0,
          })),
        })),
    };
    downloadFile(
      `NIC_EWayBill_${eCompliance.gstin || "UNREG"}_${eCompliance.period}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8",
    );
  };

  const tabItems: Array<{ key: Gstr1Tab; label: string; count?: number }> = data
    ? [
        { key: "B2B", label: "B2B (Table 4)", count: data.summary.b2bCount },
        { key: "B2CL", label: "B2C Large (5A)", count: data.summary.b2clCount },
        { key: "B2CS", label: "B2C Others (7)", count: data.summary.b2csRowCount },
        { key: "CDNR", label: "Credit/Debit Notes (9B)", count: data.summary.cdnrCount + data.summary.cdnurCount },
        { key: "HSN", label: "HSN Summary (12)", count: data.summary.hsnCount },
        { key: "DOCS", label: "Docs Issued (13)", count: data.sections.docsIssued.length },
        {
          key: "CHECKS",
          label: "Pre-Filing Checks",
          count: data.summary.errorCount + data.summary.warningCount,
        },
      ]
    : [];

  const activeBranches =
    returnMode === "GSTR1"
      ? data?.branches || []
      : returnMode === "GSTR3B"
        ? gstr3b?.branches || []
        : eCompliance?.branches || [];
  const activeGstin =
    returnMode === "GSTR1"
      ? data?.gstin
      : returnMode === "GSTR3B"
        ? gstr3b?.gstin
        : eCompliance?.gstin;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Page Header & Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-text-primary">
              {returnMode === "GSTR1"
                ? "GSTR-1 Data Preparation"
                : returnMode === "GSTR3B"
                  ? "GSTR-3B Data Preparation"
                  : "E-Invoice & E-Way Bill"}
            </h1>
            {returnMode === "GSTR1" && data && (
              <Badge
                variant={data.summary.readyToFile ? "success" : "danger"}
                className="text-xs"
              >
                {data.summary.readyToFile
                  ? "Ready for GSTR-1 Export"
                  : `${data.summary.errorCount} Blocking Error${data.summary.errorCount > 1 ? "s" : ""}`}
              </Badge>
            )}
            {returnMode === "GSTR3B" && gstr3b && (
              <Badge variant="accent" className="text-xs">
                Rule 88A ITC Set-Off
              </Badge>
            )}
            {returnMode === "ECOMPLIANCE" && eCompliance && (
              <Badge variant="accent" className="text-xs">
                NIC v1.1 / EWB v1.0.0
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            {returnMode === "GSTR1"
              ? "Prepare, validate, and export GSTN-ready outward supply tables from posted sales invoices."
              : returnMode === "GSTR3B"
                ? "Monthly summary of outward liability, eligible ITC (purchases & expenses), reversals, and Rule 88A cash payable."
                : "Generate, cancel, and export NIC E-Invoice (IRN) and E-Way Bill payloads for posted sales documents."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setReturnMode("GSTR1")}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                returnMode === "GSTR1"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              GSTR-1
            </button>
            <button
              type="button"
              onClick={() => setReturnMode("GSTR3B")}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                returnMode === "GSTR3B"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              GSTR-3B
            </button>
            <button
              type="button"
              onClick={() => setReturnMode("ECOMPLIANCE")}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                returnMode === "ECOMPLIANCE"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              E-Invoice &amp; E-Way Bill
            </button>
          </div>
          <input
            type="month"
            aria-label="Return Period"
            value={month}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="h-9 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
          {activeBranches.length > 1 && (
            <select
              aria-label="Branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-9 rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="">All Branches ({activeGstin || "Business"})</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} {b.gstin ? `(${b.gstin})` : ""}
                </option>
              ))}
            </select>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadReturnData()}
            icon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
          {returnMode !== "ECOMPLIANCE" ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={returnMode === "GSTR1" ? exportActiveCsv : exportGstr3bCsv}
                disabled={returnMode === "GSTR1" ? !data : !gstr3b}
                icon={<FileSpreadsheet className="h-4 w-4" />}
              >
                Export CSV
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={returnMode === "GSTR1" ? exportGstr1Json : exportGstr3bJson}
                disabled={returnMode === "GSTR1" ? !data : !gstr3b}
                icon={<FileJson className="h-4 w-4" />}
              >
                {returnMode === "GSTR1" ? "Export GSTR-1 JSON" : "Export GSTR-3B JSON"}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={exportNicEwbBulk}
                disabled={!eCompliance}
                icon={<Truck className="h-4 w-4" />}
              >
                Export EWB JSON
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={exportNicEInvoiceBulk}
                disabled={!eCompliance}
                icon={<FileJson className="h-4 w-4" />}
              >
                Export E-Invoice JSON
              </Button>
            </>
          )}
        </div>
      </div>
      </div>

      {/* Primary Return Mode Navigation Tabs */}
      <div className="border-b border-border">
        <nav aria-label="GST Return Modes" className="-mb-px flex items-center gap-6 overflow-x-auto">
          {(
            [
              { id: "GSTR1", label: "GSTR-1" },
              { id: "GSTR3B", label: "GSTR-3B" },
              { id: "ECOMPLIANCE", label: "E-Invoice & E-Way Bill" },
            ] as const
          ).map((item) => {
            const active = returnMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setReturnMode(item.id)}
                className={`whitespace-nowrap border-b-2 px-1 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-accent text-accent font-semibold"
                    : "border-transparent text-text-secondary hover:border-border hover:text-text-primary"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {loading &&
      ((returnMode === "GSTR1" && !data) ||
        (returnMode === "GSTR3B" && !gstr3b) ||
        (returnMode === "ECOMPLIANCE" && !eCompliance)) ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      ) : returnMode === "ECOMPLIANCE" && eCompliance ? (
        <div className="space-y-6">
          {/* E-Compliance KPIs */}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">IRN Generated</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {eCompliance.summary.irnGenerated}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">
                of {eCompliance.summary.irnEligible} B2B eligible
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">IRN Pending</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {eCompliance.summary.irnPending}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">Awaiting generation</div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">E-Way Bills Generated</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {eCompliance.summary.ewbGenerated}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">
                of {eCompliance.summary.ewbEligible} eligible (&ge; ₹50k / Challan)
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">E-Way Bills Pending</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {eCompliance.summary.ewbPending}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">Needs vehicle/transport</div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                  <tr>
                    <th className="px-4 py-3">Document</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3 text-right">Value</th>
                    <th className="px-4 py-3">E-Invoice (IRN)</th>
                    <th className="px-4 py-3">E-Way Bill</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {eCompliance.invoices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-text-secondary">
                        No posted invoices or delivery challans found for {eCompliance.period}.
                      </td>
                    </tr>
                  ) : (
                    eCompliance.invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-surface-secondary/30">
                        <td className="px-4 py-3">
                          <Link href={`/sales/${inv.id}`} className="font-semibold text-accent hover:underline">
                            {inv.invoiceNumber}
                          </Link>
                          <div className="text-xs text-text-secondary">
                            {fmtDate(inv.invoiceDate)} · {inv.invoiceType.replace(/_/g, " ")}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-text-primary">{inv.customerName}</div>
                          <div className="text-xs text-text-secondary">
                            {inv.customerGstin || "Unregistered (B2C)"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {fmtINR(inv.grandTotal)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              inv.irnStatus === "GENERATED"
                                ? "success"
                                : inv.irnStatus === "CANCELLED"
                                  ? "danger"
                                  : inv.irnStatus === "PENDING"
                                    ? "warning"
                                    : "neutral"
                            }
                          >
                            {inv.irnStatus}
                          </Badge>
                          {inv.irn && (
                            <div className="mt-1 text-xs font-mono text-text-secondary" title={inv.irn}>
                              IRN: {inv.irn.slice(0, 14)}…
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              inv.ewayBillStatus === "GENERATED"
                                ? "success"
                                : inv.ewayBillStatus === "CANCELLED"
                                  ? "danger"
                                  : inv.ewayBillStatus === "PENDING"
                                    ? "warning"
                                    : "neutral"
                            }
                          >
                            {inv.ewayBillStatus}
                          </Badge>
                          {inv.ewayBillNo && (
                            <div className="mt-1 text-xs tabular-nums text-text-secondary">
                              EWB #{inv.ewayBillNo}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {inv.eInvoiceEligible && inv.irnStatus !== "GENERATED" && (
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busyId === inv.id}
                                onClick={() => void handleGenerateIrn(inv)}
                                icon={<QrCode className="h-3.5 w-3.5" />}
                              >
                                Generate IRN
                              </Button>
                            )}
                            {inv.irnStatus === "GENERATED" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId === inv.id}
                                onClick={() => void handleCancelIrn(inv)}
                                icon={<XCircle className="h-3.5 w-3.5" />}
                              >
                                Cancel IRN
                              </Button>
                            )}
                            {inv.ewayBillStatus !== "GENERATED" ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId === inv.id}
                                onClick={() => openEwbModal(inv)}
                                icon={<Truck className="h-3.5 w-3.5" />}
                              >
                                Generate EWB
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId === inv.id}
                                onClick={() => void handleCancelEwb(inv)}
                                icon={<XCircle className="h-3.5 w-3.5" />}
                              >
                                Cancel EWB
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                downloadFile(
                                  `NIC_${inv.invoiceNumber}.json`,
                                  JSON.stringify(inv.nicPayload, null, 2),
                                  "application/json;charset=utf-8",
                                )
                              }
                              icon={<Download className="h-3.5 w-3.5" />}
                            >
                              JSON
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <Modal
            isOpen={Boolean(ewbTarget)}
            onClose={() => setEwbTarget(null)}
            title={`Generate E-Way Bill — ${ewbTarget?.invoiceNumber || ""}`}
            maxWidth="md"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text-primary">
                    Transport Mode
                  </label>
                  <select
                    value={ewbMode}
                    onChange={(e) => setEwbMode(e.target.value)}
                    className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary"
                  >
                    <option value="ROAD">Road</option>
                    <option value="RAIL">Rail</option>
                    <option value="AIR">Air</option>
                    <option value="SHIP">Ship</option>
                  </select>
                </div>
                <Input
                  label="Approx. Distance (km)"
                  type="number"
                  min="1"
                  value={ewbDistance}
                  onChange={(e) => setEwbDistance(e.target.value)}
                />
              </div>
              <Input
                label="Vehicle Number (for Road)"
                placeholder="TN01AB1234"
                value={ewbVehicle}
                onChange={(e) => setEwbVehicle(e.target.value.toUpperCase())}
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Transporter ID (optional)"
                  placeholder="15-digit GSTIN/TRANSIN"
                  value={ewbTransporterId}
                  onChange={(e) => setEwbTransporterId(e.target.value.toUpperCase())}
                />
                <Input
                  label="Transporter Name (optional)"
                  value={ewbTransporterName}
                  onChange={(e) => setEwbTransporterName(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-3">
                <Button variant="secondary" onClick={() => setEwbTarget(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={busyId === ewbTarget?.id}
                  onClick={() => void handleGenerateEwb()}
                >
                  Generate E-Way Bill
                </Button>
              </div>
            </div>
          </Modal>
        </div>
      ) : returnMode === "GSTR3B" && gstr3b ? (
        <div className="space-y-6">
          {/* GSTR-3B KPI Strip */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">Outward Taxable (3.1a)</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {fmtINR(gstr3b.summary.outwardTaxable)}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">
                Nil/Exempt: {fmtINR(gstr3b.summary.nilExemptTaxable)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">Total Output GST</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {fmtINR(gstr3b.summary.totalOutputTax)}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">Gross tax liability</div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">Net Eligible ITC (4C)</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {fmtINR(gstr3b.summary.totalEligibleItc)}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">
                Reversed: {fmtINR(gstr3b.summary.totalReversedItc)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">Cash Payable (PMT-06)</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-accent">
                {fmtINR(gstr3b.summary.totalCashPayable)}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">After Rule 88A offset</div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="text-xs font-medium text-text-secondary">Carry-Forward ITC</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {fmtINR(gstr3b.summary.carryForwardItc)}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">Closing credit balance</div>
            </div>
          </div>

          {gstr3b.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                GSTR-3B ITC Warnings ({gstr3b.warnings.length})
              </div>
              <ul className="mt-2 space-y-1 text-xs text-amber-800/90 dark:text-amber-300/90">
                {gstr3b.warnings.map((w, i) => (
                  <li key={i}>• {w.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Table 3.1 */}
          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            <div className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-base font-semibold text-text-primary">
                Table 3.1 — Outward Supplies &amp; Inward Supplies Liable to Reverse Charge
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                  <tr>
                    <th className="px-4 py-3">Nature of Supplies</th>
                    <th className="px-4 py-3 text-right">Total Taxable Value</th>
                    <th className="px-4 py-3 text-right">IGST</th>
                    <th className="px-4 py-3 text-right">CGST</th>
                    <th className="px-4 py-3 text-right">SGST / UTGST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  <tr>
                    <td className="px-4 py-3 font-medium text-text-primary">
                      (a) Outward taxable supplies (other than zero rated, nil rated and exempted)
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardTaxable.taxable)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardTaxable.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardTaxable.cgst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardTaxable.sgst)}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-text-secondary">
                      (b) Outward taxable supplies (zero rated)
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardZeroRated.taxable)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardZeroRated.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-text-secondary">
                      (c) Other outward supplies (Nil rated, exempted / Bill of Supply)
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardNilExempt.taxable)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-text-secondary">
                      (d) Inward supplies (liable to reverse charge)
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.inwardRcm.taxable)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.inwardRcm.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.inwardRcm.cgst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.inwardRcm.sgst)}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-text-secondary">(e) Non-GST outward supplies</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table31.outwardNonGst.taxable)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                    <td className="px-4 py-3 text-right tabular-nums">—</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 4: Eligible ITC */}
          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            <div className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-base font-semibold text-text-primary">
                Table 4 — Eligible ITC (Purchase Bills, GST Expenses &amp; Purchase Return Reversals)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                  <tr>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3 text-right">IGST</th>
                    <th className="px-4 py-3 text-right">CGST</th>
                    <th className="px-4 py-3 text-right">SGST / UTGST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  <tr>
                    <td className="px-4 py-3 font-medium text-text-primary">
                      (A)(5) All other ITC — Registered Purchases ({gstr3b.table4.eligible.purchases.count}) &amp; GST Expenses ({gstr3b.table4.eligible.expenses.count})
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table4.eligible.allOtherItc.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table4.eligible.allOtherItc.cgst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtINR(gstr3b.table4.eligible.allOtherItc.sgst)}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-text-secondary">
                      (B)(2) ITC Reversed — Purchase Returns ({gstr3b.table4.reversed.count})
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-rose-600">−{fmtINR(gstr3b.table4.reversed.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-rose-600">−{fmtINR(gstr3b.table4.reversed.cgst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-rose-600">−{fmtINR(gstr3b.table4.reversed.sgst)}</td>
                  </tr>
                  <tr className="bg-surface-secondary/30 font-semibold">
                    <td className="px-4 py-3 text-text-primary">(C) Net ITC Available ((A) − (B))</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{fmtINR(gstr3b.table4.netItc.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{fmtINR(gstr3b.table4.netItc.cgst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{fmtINR(gstr3b.table4.netItc.sgst)}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-text-secondary">
                      (D) Ineligible ITC — Unregistered Suppliers ({gstr3b.table4.ineligible.count})
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-text-tertiary">{fmtINR(gstr3b.table4.ineligible.igst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-text-tertiary">{fmtINR(gstr3b.table4.ineligible.cgst)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-text-tertiary">{fmtINR(gstr3b.table4.ineligible.sgst)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 6.1: Rule 88A ITC Set-Off */}
          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            <div className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-base font-semibold text-text-primary">
                Table 6.1 — Payment of Tax &amp; ITC Set-Off (Rule 88A Order)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                  <tr>
                    <th className="px-4 py-3">Tax Head</th>
                    <th className="px-4 py-3 text-right">Tax Payable</th>
                    <th className="px-4 py-3 text-right">Paid via IGST ITC</th>
                    <th className="px-4 py-3 text-right">Paid via CGST ITC</th>
                    <th className="px-4 py-3 text-right">Paid via SGST ITC</th>
                    <th className="px-4 py-3 text-right">Paid in Cash</th>
                    <th className="px-4 py-3 text-right">Closing ITC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {gstr3b.table61.map((row) => (
                    <tr key={row.head} className="hover:bg-surface-secondary/30">
                      <td className="px-4 py-3 font-semibold text-text-primary">{row.head}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtINR(row.taxPayable)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtINR(row.paidThroughIgst)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtINR(row.paidThroughCgst)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtINR(row.paidThroughSgst)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-accent">
                        {fmtINR(row.taxPaidInCash)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                        {fmtINR(row.closingItcBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 3.2: Inter-state Unregistered */}
          {gstr3b.table32.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-heading text-base font-semibold text-text-primary">
                  Table 3.2 — Inter-State Supplies Made to Unregistered Persons
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Place of Supply (State / UT)</th>
                      <th className="px-4 py-3 text-right">Total Taxable Value</th>
                      <th className="px-4 py-3 text-right">Amount of Integrated Tax (IGST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {gstr3b.table32.map((r) => (
                      <tr key={r.posCode}>
                        <td className="px-4 py-3 font-medium text-text-primary">{getStateLabel(r.posCode)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.taxable)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.igst)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : data ? (
        <>
          {/* Filing Context Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm shadow-subtle">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-text-tertiary">Supplier GSTIN:</span>
                <span
                  className={`font-semibold ${
                    data.gstin ? "font-mono text-text-primary" : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {data.gstin || "Not configured in Business Profile"}
                </span>
              </div>
              <div>
                <span className="text-text-tertiary">Legal Name: </span>
                <span className="font-medium text-text-primary">{data.legalName}</span>
              </div>
              <div>
                <span className="text-text-tertiary">Return Period: </span>
                <span className="font-semibold tabular-nums text-text-primary">
                  {data.period} (FP {data.fp})
                </span>
              </div>
            </div>
            {data.summary.errorCount > 0 || data.summary.warningCount > 0 ? (
              <button
                type="button"
                onClick={() => setTab("CHECKS")}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100/80 transition-colors dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {data.summary.errorCount} error(s), {data.summary.warningCount} warning(s) — Review
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                All posted invoices pass GSTR-1 checks
              </span>
            )}
          </div>

          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
              <div className="text-xs font-medium text-text-secondary">B2B Invoices (4A)</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {data.summary.b2bCount}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">Registered buyers</div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
              <div className="text-xs font-medium text-text-secondary">B2C Supplies (5A + 7)</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {data.summary.b2clCount + data.summary.b2csRowCount}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">
                {data.summary.b2clCount} large · {data.summary.b2csRowCount} rate groups
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
              <div className="text-xs font-medium text-text-secondary">Credit / Debit Notes</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {data.summary.cdnrCount + data.summary.cdnurCount}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">
                {data.summary.cdnrCount} CDNR · {data.summary.cdnurCount} CDNUR
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
              <div className="text-xs font-medium text-text-secondary">Net Outward Taxable</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-text-primary">
                {fmtINR(data.summary.netTaxable)}
              </div>
              <div className="mt-1 text-xs text-text-tertiary">Across all tables</div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 shadow-subtle">
              <div className="text-xs font-medium text-text-secondary">Total Output GST</div>
              <div className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-accent">
                {fmtINR(data.summary.netTax)}
              </div>
              <div className="mt-1 truncate text-xs tabular-nums text-text-tertiary">
                C: {fmtINR(data.summary.netCgst)} · S: {fmtINR(data.summary.netSgst)} · I: {fmtINR(data.summary.netIgst)}
              </div>
            </div>
          </div>

          {/* GSTR-1 Section Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-border bg-surface p-1.5 shadow-subtle">
            {tabItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-accent text-white shadow-sm"
                      : "text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : item.key === "CHECKS" && item.count > 0
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                            : "bg-surface-secondary text-text-secondary"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Section Table Card */}
          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {tab === "B2B" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Receiver GSTIN</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Invoice No</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">POS</th>
                      <th className="px-4 py-3 text-right">Taxable</th>
                      <th className="px-4 py-3 text-right">CGST</th>
                      <th className="px-4 py-3 text-right">SGST</th>
                      <th className="px-4 py-3 text-right">IGST</th>
                      <th className="px-4 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.sections.b2b.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-10 text-center text-text-secondary">
                          No B2B invoices found for {data.period}.
                        </td>
                      </tr>
                    ) : (
                      data.sections.b2b.map((r) => (
                        <tr key={r.id} className="hover:bg-surface-secondary/30">
                          <td className="px-4 py-3 font-medium text-text-primary">{r.customerGstin}</td>
                          <td className="px-4 py-3 text-text-primary">{r.customerName}</td>
                          <td className="px-4 py-3">
                            <Link href={`/sales/${r.id}`} className="font-medium text-accent hover:underline">
                              {r.invoiceNumber}
                            </Link>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-text-secondary">{fmtDate(r.invoiceDate)}</td>
                          <td className="px-4 py-3 text-text-secondary">{getStateLabel(r.posCode)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.taxableValue)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.cgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.sgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.igst)}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtINR(r.invoiceValue)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "B2CL" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Invoice No</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Place of Supply</th>
                      <th className="px-4 py-3 text-right">Taxable</th>
                      <th className="px-4 py-3 text-right">IGST</th>
                      <th className="px-4 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.sections.b2cl.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-text-secondary">
                          No B2C Large (inter-state &gt; ₹2,50,000) invoices found for {data.period}.
                        </td>
                      </tr>
                    ) : (
                      data.sections.b2cl.map((r) => (
                        <tr key={r.id} className="hover:bg-surface-secondary/30">
                          <td className="px-4 py-3 text-text-primary">{r.customerName}</td>
                          <td className="px-4 py-3">
                            <Link href={`/sales/${r.id}`} className="font-medium text-accent hover:underline">
                              {r.invoiceNumber}
                            </Link>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-text-secondary">{fmtDate(r.invoiceDate)}</td>
                          <td className="px-4 py-3 text-text-secondary">{getStateLabel(r.posCode)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.taxableValue)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.igst)}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtINR(r.invoiceValue)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "B2CS" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Supply Type</th>
                      <th className="px-4 py-3">Place of Supply</th>
                      <th className="px-4 py-3 text-right">GST Rate</th>
                      <th className="px-4 py-3 text-right">Taxable Value</th>
                      <th className="px-4 py-3 text-right">CGST</th>
                      <th className="px-4 py-3 text-right">SGST</th>
                      <th className="px-4 py-3 text-right">IGST</th>
                      <th className="px-4 py-3 text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.sections.b2cs.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-text-secondary">
                          No B2C Others supplies found for {data.period}.
                        </td>
                      </tr>
                    ) : (
                      data.sections.b2cs.map((r, i) => (
                        <tr key={`${r.posCode}-${r.gstRate}-${i}`} className="hover:bg-surface-secondary/30">
                          <td className="px-4 py-3 font-medium text-text-primary">
                            {r.supplyType === "INTER" ? "Inter-State" : "Intra-State"}
                          </td>
                          <td className="px-4 py-3 text-text-secondary">{getStateLabel(r.posCode)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{r.gstRate}%</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.taxableValue)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.cgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.sgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.igst)}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtINR(r.totalValue)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "CDNR" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Section</th>
                      <th className="px-4 py-3">Note No</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Customer / GSTIN</th>
                      <th className="px-4 py-3 text-right">Taxable</th>
                      <th className="px-4 py-3 text-right">CGST</th>
                      <th className="px-4 py-3 text-right">SGST</th>
                      <th className="px-4 py-3 text-right">IGST</th>
                      <th className="px-4 py-3 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {allNotes.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-10 text-center text-text-secondary">
                          No Credit/Debit Notes or Sales Returns found for {data.period}.
                        </td>
                      </tr>
                    ) : (
                      allNotes.map((r) => (
                        <tr key={r.id} className="hover:bg-surface-secondary/30">
                          <td className="px-4 py-3 text-xs font-medium text-text-secondary">{r.regStatus}</td>
                          <td className="px-4 py-3">
                            <Link href={`/sales/${r.id}`} className="font-medium text-accent hover:underline">
                              {r.invoiceNumber}
                            </Link>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-text-secondary">{fmtDate(r.invoiceDate)}</td>
                          <td className="px-4 py-3">
                            <Badge variant={r.noteType === "C" ? "warning" : "accent"}>
                              {r.noteType === "C" ? "Credit" : "Debit"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-text-primary">{r.customerName}</div>
                            {r.customerGstin && (
                              <div className="text-xs text-text-secondary">{r.customerGstin}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.taxableValue)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.cgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.sgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(r.igst)}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtINR(r.invoiceValue)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "HSN" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">HSN / SAC</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3">UQC</th>
                      <th className="px-4 py-3 text-right">GST %</th>
                      <th className="px-4 py-3 text-right">Total Qty</th>
                      <th className="px-4 py-3 text-right">Taxable</th>
                      <th className="px-4 py-3 text-right">CGST</th>
                      <th className="px-4 py-3 text-right">SGST</th>
                      <th className="px-4 py-3 text-right">IGST</th>
                      <th className="px-4 py-3 text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.sections.hsn.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-10 text-center text-text-secondary">
                          No HSN line items found for {data.period}.
                        </td>
                      </tr>
                    ) : (
                      data.sections.hsn.map((h, i) => (
                        <tr key={`${h.hsnCode}-${h.uqc}-${h.gstRate}-${i}`} className="hover:bg-surface-secondary/30">
                          <td className="px-4 py-3 font-semibold text-text-primary">
                            {h.hsnCode === "UNSPECIFIED" ? (
                              <span className="text-rose-600">Missing HSN</span>
                            ) : (
                              h.hsnCode
                            )}
                          </td>
                          <td className="px-4 py-3 max-w-[220px] truncate text-text-secondary" title={h.description}>
                            {h.description || "—"}
                          </td>
                          <td className="px-4 py-3 text-text-secondary">{h.uqc}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{h.gstRate}%</td>
                          <td className="px-4 py-3 text-right tabular-nums">{h.totalQty}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(h.taxableValue)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(h.cgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(h.sgst)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmtINR(h.igst)}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtINR(h.totalValue)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "DOCS" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-secondary/50 text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Document Type</th>
                      <th className="px-4 py-3">Sr. No. From</th>
                      <th className="px-4 py-3">Sr. No. To</th>
                      <th className="px-4 py-3 text-right">Total Issued</th>
                      <th className="px-4 py-3 text-right">Cancelled</th>
                      <th className="px-4 py-3 text-right">Net Issued</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.sections.docsIssued.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-text-secondary">
                          No documents issued in {data.period}.
                        </td>
                      </tr>
                    ) : (
                      data.sections.docsIssued.map((d) => (
                        <tr key={d.docType} className="hover:bg-surface-secondary/30">
                          <td className="px-4 py-3 font-medium text-text-primary">
                            {String(d.docType).replace(/_/g, " ")}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-text-secondary">{d.fromNumber}</td>
                          <td className="px-4 py-3 tabular-nums text-text-secondary">{d.toNumber}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{d.totalIssued}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-rose-600">{d.cancelled}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{d.netIssued}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "CHECKS" && (
              <div className="divide-y divide-border/70">
                {data.validationIssues.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                    <div className="text-base font-semibold text-text-primary">
                      No GSTR-1 validation issues found
                    </div>
                    <p className="text-sm text-text-secondary">
                      All posted outward documents for {data.period} have valid GSTINs and HSN/SAC codes.
                    </p>
                  </div>
                ) : (
                  data.validationIssues.map((issue, idx) => (
                    <div
                      key={`${issue.code}-${issue.docId || idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="flex items-start gap-3">
                        {issue.severity === "ERROR" ? (
                          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge variant={issue.severity === "ERROR" ? "danger" : "warning"}>
                              {issue.severity}
                            </Badge>
                            <span className="text-xs font-medium text-text-tertiary">
                              {issue.code}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-text-primary">{issue.message}</p>
                        </div>
                      </div>
                      {issue.href && (
                        <Link
                          href={issue.href}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-surface-secondary"
                        >
                          Fix <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
