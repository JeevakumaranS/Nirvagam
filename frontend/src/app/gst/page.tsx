'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  GstModuleState,
  gstService,
} from '@/services/gst/gst.service';
import {
  checkFeatureEligibility,
  determineGstTax,
  runPreFilingValidation,
  validateGstin,
} from '@/services/gst/gst-engine';
import {
  GstinRegistration,
  GstRegistrationType,
  GstTransactionRecord,
  ItcClassification,
  RuleType,
  SupplyType,
  TaxClassification,
} from '@/services/gst/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth-context';
import { INDIAN_STATES } from '@/lib/indian-states';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  History,
  Landmark,
  Lock,
  Plus,
  QrCode,
  Scale,
  ShieldCheck,
  Sliders,
  Truck,
} from 'lucide-react';

type GstTab =
  | 'MASTERS'
  | 'SIMULATOR'
  | 'TRANSACTIONS'
  | 'ITC_RECON'
  | 'RETURNS'
  | 'E_COMPLIANCE'
  | 'RULES_AUDIT';

const fmtINR = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n || 0);

const today = () => new Date().toISOString().slice(0, 10);

export default function GstManagementPage() {
  const { toast } = useToast();
  const { activeBusiness } = useAuth();
  const [state, setState] = useState<GstModuleState | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<GstTab>('MASTERS');
  const [selectedGstinId, setSelectedGstinId] = useState<string>('ALL');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');

  // Add GSTIN modal
  const [showAddGstin, setShowAddGstin] = useState(false);
  const [newGstin, setNewGstin] = useState('');
  const [newLegalName, setNewLegalName] = useState('');
  const [newTradeName, setNewTradeName] = useState('');
  const [newRegType, setNewRegType] = useState<GstRegistrationType>('REGULAR');
  const [newBranch, setNewBranch] = useState('');

  // Tax Simulator state
  const [simSupplyDate, setSimSupplyDate] = useState(today);
  const [simPos, setSimPos] = useState('33');
  const [simSupplyType, setSimSupplyType] = useState<SupplyType>('INTRA_STATE');
  const [simClass, setSimClass] = useState<TaxClassification>('TAXABLE');
  const [simHsn, setSimHsn] = useState('');
  const [simValue, setSimValue] = useState('10000');
  const [simRcm, setSimRcm] = useState(false);

  // New Transaction modal
  const [showNewTx, setShowNewTx] = useState(false);
  const [txDocNo, setTxDocNo] = useState('');
  const [txDocType, setTxDocType] = useState<GstTransactionRecord['docType']>('SALES_INVOICE');
  const [txParty, setTxParty] = useState('');
  const [txPartyGstin, setTxPartyGstin] = useState('');
  const [txPos, setTxPos] = useState('33');
  const [txSupplyType, setTxSupplyType] = useState<SupplyType>('INTRA_STATE');
  const [txHsn, setTxHsn] = useState('');
  const [txValue, setTxValue] = useState('0');
  const [txDate, setTxDate] = useState(today);
  const [txRcm, setTxRcm] = useState(false);

  // New Rule modal
  const [showNewRule, setShowNewRule] = useState(false);
  const [ruleCode, setRuleCode] = useState('');
  const [ruleType, setRuleType] = useState<RuleType>('TAX_RATE');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleHsn, setRuleHsn] = useState('');
  const [ruleRate, setRuleRate] = useState('18');
  const [ruleFrom, setRuleFrom] = useState(today);
  const [ruleNotif, setRuleNotif] = useState('');

  const refresh = () => setState(gstService.getState());

  useEffect(() => {
    let active = true;
    setLoading(true);
    gstService
      .loadFromApi(activeBusiness?.id)
      .then((loaded) => {
        if (!active) return;
        setState(loaded);
        if (loaded.gstins[0]) {
          setNewLegalName((prev) => prev || loaded.gstins[0].legalName);
          setSimPos(loaded.gstins[0].stateCode || '33');
          setTxPos(loaded.gstins[0].stateCode || '33');
        }
        if (loaded.hsnMasters[0]) {
          setSimHsn((prev) => prev || loaded.hsnMasters[0].code);
          setTxHsn((prev) => prev || loaded.hsnMasters[0].code);
        }
      })
      .catch((err: any) => {
        if (active) {
          toast({ type: 'error', title: 'Failed to load GST data', message: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeBusiness?.id]);

  const activeGstin: GstinRegistration | undefined = useMemo(
    () => state?.gstins.find((g) => g.id === selectedGstinId) || state?.gstins[0],
    [state, selectedGstinId],
  );

  const filteredTx = useMemo(() => {
    if (!state) return [];
    return state.transactions.filter(
      (t) =>
        (selectedGstinId === 'ALL' || t.gstinId === selectedGstinId) &&
        (!selectedPeriod || t.supplyDate.startsWith(selectedPeriod)),
    );
  }, [state, selectedGstinId, selectedPeriod]);

  const liability = useMemo(
    () => (state ? gstService.getLiabilitySummary(selectedGstinId, selectedPeriod) : null),
    [state, selectedGstinId, selectedPeriod],
  );

  const validationIssues = useMemo(() => {
    if (!state || !activeGstin) return [];
    return runPreFilingValidation({
      gstinReg: activeGstin,
      transactions: filteredTx,
      rules: state.rules,
    });
  }, [state, activeGstin, filteredTx]);

  const simResult = useMemo(() => {
    if (!state || !activeGstin) return null;
    return determineGstTax({
      gstinReg: activeGstin,
      placeOfSupplyCode: simPos,
      supplyType: simSupplyType,
      taxClassification: simClass,
      hsnCode: simHsn,
      taxableValue: Number(simValue || 0),
      supplyDate: simSupplyDate,
      isRcm: simRcm,
      rules: state.rules,
    });
  }, [state, activeGstin, simPos, simSupplyType, simClass, simHsn, simValue, simSupplyDate, simRcm]);

  if (loading || !state || !liability) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  const gstinCheck = newGstin ? validateGstin(newGstin) : null;

  const tabs: Array<{ id: GstTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'MASTERS', label: 'A. Masters & GSTINs', icon: Landmark },
    { id: 'SIMULATOR', label: 'B. Tax Engine & Simulator', icon: Sliders },
    { id: 'TRANSACTIONS', label: 'C. Transactions & Notes', icon: FileSpreadsheet },
    { id: 'ITC_RECON', label: 'D. ITC & 2B Recon', icon: Scale },
    { id: 'RETURNS', label: 'E. Returns (GSTR-1 & 3B)', icon: FileCheck2 },
    { id: 'E_COMPLIANCE', label: 'F. E-Invoice & E-Way Bill', icon: QrCode },
    { id: 'RULES_AUDIT', label: 'Versioned Rules & Audit', icon: History },
  ];

  const handleExportReturnJson = () => {
    const payload = {
      gstin: activeGstin?.gstin,
      ret_period: selectedPeriod,
      gstr1: {
        b2b: filteredTx.filter((t) => t.direction === 'OUTWARD' && t.partyGstin && t.docType === 'SALES_INVOICE'),
        exp: filteredTx.filter((t) => t.supplyType.startsWith('EXPORT')),
        cdnr: filteredTx.filter((t) => t.docType === 'CREDIT_NOTE' || t.docType === 'DEBIT_NOTE'),
      },
      gstr3b: liability,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gst-return-${activeGstin?.gstin || 'all'}-${selectedPeriod}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-accent" />
            <h1 className="text-lg font-bold text-text-primary">Module 6: GST Management</h1>
            <Badge size="sm" variant="accent">
              Versioned Rules Engine
            </Badge>
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            Multi-GSTIN compliance, data-driven tax determination, ITC/2B reconciliation, GSTR-1 &amp; 3B preparation, and authorized GSP/IRP integration.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedGstinId}
            onChange={(e) => setSelectedGstinId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-primary"
          >
            <option value="ALL">All GSTINs</option>
            {state.gstins.map((g) => (
              <option key={g.id} value={g.id}>
                {g.gstin} ({g.stateName})
              </option>
            ))}
          </select>
          <CalendarPicker
            mode="month"
            value={selectedPeriod}
            onChange={setSelectedPeriod}
            aria-label="GST return period"
            className="w-40"
          />
        </div>
      </header>

      {/* Liability Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Output Tax (Outward)</div>
          <div className="mt-1 font-mono text-lg font-bold text-text-primary">
            {fmtINR(liability.totalOutput)}
          </div>
          <div className="text-[11px] text-text-tertiary">{liability.outwardCount} outward docs</div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Reverse Charge Liability</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-600">
            {fmtINR(liability.totalRcm)}
          </div>
          <div className="text-[11px] text-text-tertiary">Cash-payable RCM tax</div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Eligible ITC Available</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-600">
            {fmtINR(liability.totalItc)}
          </div>
          <div className="text-[11px] text-text-tertiary">{liability.inwardCount} inward docs</div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="text-xs text-text-secondary">Net GST Payable</div>
          <div className="mt-1 font-mono text-lg font-bold text-accent">
            {fmtINR(liability.netPayable)}
          </div>
          <div className="text-[11px] text-text-tertiary">Output + RCM − Eligible ITC</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-accent text-white'
                  : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB A: MASTERS & GSTINS */}
      {tab === 'MASTERS' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-primary">
              Multi-GSTIN Registrations ({state.gstins.length})
            </h2>
            <Button size="sm" onClick={() => setShowAddGstin(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add GSTIN
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {state.gstins.map((g) => {
              const einv = checkFeatureEligibility({
                gstinReg: g,
                feature: 'E_INVOICE',
                rules: state.rules,
                asOfDate: today(),
              });
              return (
                <div key={g.id} className="rounded-xl border border-border bg-surface p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-accent">{g.gstin}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge size="sm" variant="neutral">{g.registrationType}</Badge>
                      <Badge size="sm" variant={g.status === 'ACTIVE' ? 'success' : 'danger'}>
                        {g.status}
                      </Badge>
                    </div>
                  </div>
                  <div className="text-xs font-semibold text-text-primary">
                    {g.tradeName} — {g.stateName} ({g.stateCode})
                  </div>
                  <div className="text-xs text-text-secondary">
                    Branches: {g.branchNames.join(', ')} • Turnover: {fmtINR(g.annualTurnover)}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                    <Badge size="sm" variant={einv.eligible ? 'success' : 'warning'}>
                      E-Invoice: {einv.eligible ? 'Eligible' : 'Not Eligible'}
                    </Badge>
                    <Badge size="sm" variant={g.eWayBillEnabled ? 'success' : 'neutral'}>
                      E-Way Bill: {g.eWayBillEnabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                    {g.lutNumber && <Badge size="sm" variant="accent">LUT: {g.lutNumber}</Badge>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-border bg-surface overflow-x-auto">
            <div className="border-b border-border px-4 py-2.5 text-xs font-bold text-text-primary">
              HSN / SAC Master ({state.hsnMasters.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-secondary text-text-secondary uppercase">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">UoM</th>
                  <th className="px-3 py-2">Effective From</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.hsnMasters.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2 font-mono font-semibold">{h.code}</td>
                    <td className="px-3 py-2"><Badge size="sm" variant="neutral">{h.kind}</Badge></td>
                    <td className="px-3 py-2">{h.description}</td>
                    <td className="px-3 py-2">{h.uom}</td>
                    <td className="px-3 py-2 font-mono text-text-tertiary">{h.effectiveFrom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB B: TAX ENGINE & SIMULATOR */}
      {tab === 'SIMULATOR' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <h2 className="text-sm font-bold text-text-primary">
              Data-Driven Tax Determination Simulator
            </h2>
            <p className="text-xs text-text-secondary">
              Evaluates active versioned rules on the selected supply date without hardcoding rates.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <CalendarPicker mode="date" label="Supply Date" value={simSupplyDate} onChange={setSimSupplyDate} />
              <Input label="Place of Supply State Code" value={simPos} onChange={(e) => setSimPos(e.target.value)} />
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Supply Type</label>
                <select
                  value={simSupplyType}
                  onChange={(e) => setSimSupplyType(e.target.value as SupplyType)}
                  className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
                >
                  <option value="INTRA_STATE">Intra-State</option>
                  <option value="INTER_STATE">Inter-State</option>
                  <option value="SEZ">SEZ Supply</option>
                  <option value="EXPORT_WPAY">Export (With Payment)</option>
                  <option value="EXPORT_WOPAY">Export (LUT / Without Payment)</option>
                  <option value="IMPORT">Import</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Classification</label>
                <select
                  value={simClass}
                  onChange={(e) => setSimClass(e.target.value as TaxClassification)}
                  className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
                >
                  <option value="TAXABLE">Taxable</option>
                  <option value="EXEMPT">Exempt</option>
                  <option value="NIL_RATED">Nil-Rated</option>
                  <option value="NON_GST">Non-GST</option>
                  <option value="ZERO_RATED">Zero-Rated</option>
                </select>
              </div>
              <Input label="HSN / SAC Code" value={simHsn} onChange={(e) => setSimHsn(e.target.value)} />
              <Input label="Taxable Value (₹)" type="number" value={simValue} onChange={(e) => setSimValue(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-xs text-text-primary">
              <input type="checkbox" checked={simRcm} onChange={(e) => setSimRcm(e.target.checked)} />
              Reverse Charge Mechanism (RCM) Applicable
            </label>
          </div>

          {simResult && (
            <div className="rounded-xl border border-accent/30 bg-accent/5 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-text-primary">Simulation Result</h3>
                <Badge size="sm" variant="accent">{simResult.appliedRuleLabel}</Badge>
              </div>
              <div className="divide-y divide-border text-xs">
                <div className="flex justify-between py-2"><span>CGST</span><span className="font-mono font-semibold">{fmtINR(simResult.cgst)}</span></div>
                <div className="flex justify-between py-2"><span>SGST / UTGST</span><span className="font-mono font-semibold">{fmtINR(simResult.sgst)}</span></div>
                <div className="flex justify-between py-2"><span>IGST</span><span className="font-mono font-semibold">{fmtINR(simResult.igst)}</span></div>
                <div className="flex justify-between py-2"><span>Cess</span><span className="font-mono font-semibold">{fmtINR(simResult.cess)}</span></div>
                <div className="flex justify-between py-2.5 text-sm font-bold text-accent">
                  <span>Total Invoice Value</span>
                  <span className="font-mono">{fmtINR(simResult.totalValue)}</span>
                </div>
              </div>
              {simResult.warnings.map((w, idx) => (
                <div key={idx} className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-600">{w}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB C: TRANSACTIONS & NOTES */}
      {tab === 'TRANSACTIONS' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-primary">
              GST Transactions, Credit/Debit Notes, Exports &amp; RCM ({filteredTx.length})
            </h2>
            <Button size="sm" onClick={() => setShowNewTx(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Record GST Document
            </Button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-surface-secondary text-text-secondary uppercase">
                <tr>
                  <th className="px-3 py-2.5">Doc #</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Party &amp; GSTIN</th>
                  <th className="px-3 py-2.5">HSN</th>
                  <th className="px-3 py-2.5">Rule Version</th>
                  <th className="px-3 py-2.5 text-right">Taxable</th>
                  <th className="px-3 py-2.5 text-right">GST</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTx.map((t) => (
                  <tr key={t.id} className="hover:bg-surface-secondary/40">
                    <td className="px-3 py-2 font-mono font-semibold text-accent">
                      {t.docNumber}
                      {t.status === 'LOCKED' && <Lock className="ml-1 inline h-3 w-3 text-text-tertiary" />}
                    </td>
                    <td className="px-3 py-2">
                      <Badge size="sm" variant={t.direction === 'OUTWARD' ? 'accent' : 'neutral'}>
                        {t.docType}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 font-mono">{t.supplyDate}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-text-primary">{t.partyName}</div>
                      <div className="font-mono text-[10px] text-text-tertiary">
                        {t.partyGstin || 'Unregistered / Export'} • PoS {t.placeOfSupplyCode}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono">{t.hsnCode}</td>
                    <td className="px-3 py-2 text-text-secondary">{t.ruleVersionUsed}</td>
                    <td className="px-3 py-2 text-right font-mono">{fmtINR(t.taxableValue)}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {fmtINR(t.cgst + t.sgst + t.igst + t.cess)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{fmtINR(t.totalValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB D: ITC & GSTR-2B RECONCILIATION */}
      {tab === 'ITC_RECON' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-4">
            <h2 className="mb-2 text-sm font-bold text-text-primary">
              GSTR-2B Reconciliation &amp; ITC Classification
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="bg-surface-secondary text-text-secondary uppercase">
                  <tr>
                    <th className="px-3 py-2">Purchase Doc #</th>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2 text-right">Tax Amount</th>
                    <th className="px-3 py-2">2B Match Status</th>
                    <th className="px-3 py-2">ITC Status</th>
                    <th className="px-3 py-2 text-right">Resolution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredTx
                    .filter((t) => t.direction === 'INWARD')
                    .map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2 font-mono font-semibold">{t.docNumber}</td>
                        <td className="px-3 py-2">{t.partyName}</td>
                        <td className="px-3 py-2 text-right font-mono">
                          {fmtINR(t.cgst + t.sgst + t.igst)}
                        </td>
                        <td className="px-3 py-2">
                          <Badge size="sm" variant={t.gstr2bStatus === 'MATCHED' ? 'success' : 'warning'}>
                            {t.gstr2bStatus}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          <Badge size="sm" variant={t.itcStatus === 'ELIGIBLE' ? 'success' : 'warning'}>
                            {t.itcStatus}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <select
                            value={t.itcStatus || 'PENDING'}
                            onChange={(e) => {
                              const nextItc = e.target.value as ItcClassification;
                              gstService.update2bStatus(
                                t.id,
                                nextItc === 'ELIGIBLE' ? 'MATCHED' : 'MISMATCH_VALUE',
                                nextItc,
                              );
                              toast({ type: 'success', title: 'ITC resolution updated' });
                              refresh();
                            }}
                            className="rounded border border-border bg-surface px-2 py-1 text-xs"
                          >
                            <option value="ELIGIBLE">Eligible (Matched)</option>
                            <option value="PENDING">Pending 2B</option>
                            <option value="BLOCKED">Blocked u/s 17(5)</option>
                            <option value="REVERSED">Reversed</option>
                            <option value="INELIGIBLE">Ineligible</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB E: RETURNS (GSTR-1 & 3B) */}
      {tab === 'RETURNS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-text-primary">
              Pre-Filing Validation &amp; Return Preparation ({selectedPeriod})
            </h2>
            <Button size="sm" variant="secondary" onClick={handleExportReturnJson}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export Portal JSON
            </Button>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
            <div className="text-xs font-bold text-text-primary">
              Pre-Filing Validation Report ({validationIssues.length} issue(s))
            </div>
            {validationIssues.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-600">
                <CheckCircle2 className="h-4 w-4" /> All transactions pass GSTIN, HSN, and duplicate checks.
              </div>
            ) : (
              validationIssues.map((iss) => (
                <div key={iss.id} className="flex items-center gap-2 text-xs text-amber-600">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-mono font-semibold">{iss.docNumber}:</span> {iss.message}
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-4 space-y-2 text-xs">
              <div className="font-bold text-text-primary">GSTR-1 Section Summary</div>
              <div className="flex justify-between py-1 border-b border-border">
                <span>B2B Supplies</span>
                <span className="font-mono font-semibold">
                  {filteredTx.filter((t) => t.direction === 'OUTWARD' && t.partyGstin && t.docType === 'SALES_INVOICE').length} docs
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-border">
                <span>Exports / Zero-Rated</span>
                <span className="font-mono font-semibold">
                  {filteredTx.filter((t) => t.supplyType.startsWith('EXPORT')).length} docs
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span>Credit / Debit Notes (CDNR)</span>
                <span className="font-mono font-semibold">
                  {filteredTx.filter((t) => t.docType === 'CREDIT_NOTE' || t.docType === 'DEBIT_NOTE').length} docs
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4 space-y-2 text-xs">
              <div className="font-bold text-text-primary">Return Period Lock Status</div>
              {state.returnPeriods
                .filter((rp) => selectedGstinId === 'ALL' || rp.gstinId === selectedGstinId)
                .map((rp) => (
                  <div key={rp.id} className="flex items-center justify-between py-1.5 border-b border-border last:border-0">
                    <div>
                      <span className="font-mono font-semibold">{rp.period}</span>{' '}
                      <Badge size="sm" variant={rp.isLocked ? 'success' : 'warning'}>
                        {rp.isLocked ? 'FILED & LOCKED' : 'DRAFT'}
                      </Badge>
                    </div>
                    {!rp.isLocked && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          gstService.finalizeAndLockPeriod(rp.id);
                          toast({ type: 'success', title: `Period ${rp.period} finalized & locked` });
                          refresh();
                        }}
                      >
                        Finalize &amp; Lock
                      </Button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB F: E-INVOICE & E-WAY BILL */}
      {tab === 'E_COMPLIANCE' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 text-xs">
            <div>
              <div className="font-bold text-text-primary">
                Authorized GSP / IRP Adapter: {state.integrationConfig.gspProvider}
              </div>
              <div className="text-text-secondary">
                Client ID: <span className="font-mono">{state.integrationConfig.clientIdMasked}</span> •
                Encrypted Credentials: {state.integrationConfig.credentialsEncrypted ? 'Yes (AES-256)' : 'No'}
              </div>
            </div>
            <select
              value={state.integrationConfig.mode}
              onChange={(e) => {
                gstService.updateIntegrationMode(
                  e.target.value as 'SANDBOX' | 'PRODUCTION',
                  state.integrationConfig.gspProvider,
                );
                refresh();
              }}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium"
            >
              <option value="SANDBOX">Mode: SANDBOX</option>
              <option value="PRODUCTION">Mode: PRODUCTION</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-surface-secondary text-text-secondary uppercase">
                <tr>
                  <th className="px-3 py-2">Invoice #</th>
                  <th className="px-3 py-2">Party</th>
                  <th className="px-3 py-2 text-right">Total Value</th>
                  <th className="px-3 py-2">IRN Status</th>
                  <th className="px-3 py-2">E-Way Bill</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTx
                  .filter((t) => t.direction === 'OUTWARD')
                  .map((t) => (
                    <tr key={t.id}>
                      <td className="px-3 py-2 font-mono font-semibold">{t.docNumber}</td>
                      <td className="px-3 py-2">{t.partyName}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtINR(t.totalValue)}</td>
                      <td className="px-3 py-2">
                        <Badge size="sm" variant={t.irnStatus === 'GENERATED' ? 'success' : 'warning'}>
                          {t.irnStatus || 'NOT_APPLICABLE'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 font-mono">{t.ewayBillNo || '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex gap-1.5">
                          {t.irnStatus !== 'GENERATED' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                try {
                                  gstService.generateIrn(t.id);
                                  toast({ type: 'success', title: `IRN generated for ${t.docNumber}` });
                                  refresh();
                                } catch (err) {
                                  toast({
                                    type: 'error',
                                    title: 'Ineligible / Blocked',
                                    message: err instanceof Error ? err.message : 'Failed',
                                  });
                                }
                              }}
                            >
                              <QrCode className="mr-1 h-3 w-3" /> Generate IRN
                            </Button>
                          )}
                          {!t.ewayBillNo && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                try {
                                  gstService.generateEwayBill(t.id);
                                  toast({ type: 'success', title: `E-Way Bill generated for ${t.docNumber}` });
                                  refresh();
                                } catch (err) {
                                  toast({
                                    type: 'error',
                                    title: 'Ineligible / Blocked',
                                    message: err instanceof Error ? err.message : 'Failed',
                                  });
                                }
                              }}
                            >
                              <Truck className="mr-1 h-3 w-3" /> E-Way Bill
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2 text-xs">
            <div className="font-bold text-text-primary">API Integration Request / Response Log</div>
            {state.integrationLogs.map((l) => (
              <div key={l.id} className="flex items-center justify-between border-b border-border py-1.5 last:border-0">
                <div>
                  <span className="font-mono font-semibold">{l.requestType}</span> • {l.documentNumber} —{' '}
                  <span className="text-text-secondary">{l.message}</span>
                </div>
                <span className="font-mono text-text-tertiary">{l.timestamp}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB G: VERSIONED RULES & AUDIT */}
      {tab === 'RULES_AUDIT' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-primary">
              Versioned GST Rules (Maker-Checker Controlled)
            </h2>
            <Button size="sm" onClick={() => setShowNewRule(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New Rule Version
            </Button>
          </div>
          <div className="space-y-2">
            {state.rules.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-accent">{r.ruleCode} v{r.version}</span>
                    <Badge size="sm" variant={r.status === 'ACTIVE' ? 'success' : r.status === 'PENDING_APPROVAL' ? 'warning' : 'neutral'}>
                      {r.status}
                    </Badge>
                    <span className="font-semibold text-text-primary">{r.title}</span>
                  </div>
                  <div className="mt-0.5 text-text-secondary">
                    Effective: {r.effectiveFrom} • Ref: {r.notificationRef} • {r.conditionsSummary}
                  </div>
                </div>
                {r.status === 'PENDING_APPROVAL' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      try {
                        gstService.approveRule(r.id, 'CA Reviewer');
                        toast({ type: 'success', title: `Rule ${r.ruleCode} v${r.version} activated` });
                        refresh();
                      } catch (err) {
                        toast({
                          type: 'error',
                          title: 'Approval Blocked',
                          message: err instanceof Error ? err.message : 'Error',
                        });
                      }
                    }}
                  >
                    Approve &amp; Activate
                  </Button>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2 text-xs">
            <div className="font-bold text-text-primary">Immutable GST Audit Trail</div>
            {state.auditLogs.map((a) => (
              <div key={a.id} className="flex items-center justify-between border-b border-border py-1.5 last:border-0">
                <div>
                  <span className="font-semibold text-text-primary">{a.action}</span> ({a.entityType}{' '}
                  <span className="font-mono">{a.entityId}</span>) by {a.actor}
                  {a.newValue && <span className="ml-2 text-text-secondary">— {a.newValue}</span>}
                </div>
                <span className="font-mono text-text-tertiary">{a.timestamp}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ADD GSTIN MODAL */}
      <Modal isOpen={showAddGstin} onClose={() => setShowAddGstin(false)} title="Register GSTIN" maxWidth="md">
        <div className="space-y-3 text-xs">
          <Input
            label="15-Digit GSTIN *"
            value={newGstin}
            onChange={(e) => setNewGstin(e.target.value.toUpperCase())}
            placeholder="33AABCN1234F1Z5"
          />
          {gstinCheck && (
            <div className={gstinCheck.valid ? 'text-emerald-600' : 'text-rose-500'}>
              {gstinCheck.valid ? `Valid GSTIN (State Code ${gstinCheck.stateCode})` : gstinCheck.error}
            </div>
          )}
          <Input label="Legal Name" value={newLegalName} onChange={(e) => setNewLegalName(e.target.value)} />
          <Input label="Trade Name" value={newTradeName} onChange={(e) => setNewTradeName(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Registration Type</label>
              <select
                value={newRegType}
                onChange={(e) => setNewRegType(e.target.value as GstRegistrationType)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
              >
                <option value="REGULAR">Regular</option>
                <option value="COMPOSITION">Composition</option>
                <option value="SEZ">SEZ</option>
                <option value="CASUAL">Casual</option>
                <option value="ISD">ISD</option>
              </select>
            </div>
            <Input label="Mapped Branch" value={newBranch} onChange={(e) => setNewBranch(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowAddGstin(false)}>Cancel</Button>
            <Button
              onClick={() => {
                try {
                  const stateCode = newGstin.slice(0, 2);
                  gstService.addGstin({
                    gstin: newGstin,
                    legalName: newLegalName,
                    tradeName: newTradeName || newBranch,
                    stateCode,
                    stateName: INDIAN_STATES.find((s) => s.code === stateCode)?.name || '',
                    registrationType: newRegType,
                    effectiveFrom: today(),
                    status: 'ACTIVE',
                    branchNames: newBranch ? [newBranch] : [],
                    annualTurnover: 0,
                    eInvoiceEnabled: false,
                    eWayBillEnabled: true,
                  });
                  toast({ type: 'success', title: 'GSTIN registered' });
                  setShowAddGstin(false);
                  setNewGstin('');
                  refresh();
                } catch (err) {
                  toast({
                    type: 'error',
                    title: 'Invalid GSTIN',
                    message: err instanceof Error ? err.message : 'Check GSTIN',
                  });
                }
              }}
            >
              Save GSTIN
            </Button>
          </div>
        </div>
      </Modal>

      {/* RECORD TRANSACTION MODAL */}
      <Modal isOpen={showNewTx} onClose={() => setShowNewTx(false)} title="Record GST Document" maxWidth="md">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <Input label="Document # *" value={txDocNo} onChange={(e) => setTxDocNo(e.target.value)} placeholder="INV-TN-2627-0105" />
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Document Type</label>
              <select
                value={txDocType}
                onChange={(e) => setTxDocType(e.target.value as GstTransactionRecord['docType'])}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
              >
                <option value="SALES_INVOICE">Sales Invoice</option>
                <option value="PURCHASE_BILL">Purchase Bill</option>
                <option value="CREDIT_NOTE">Credit Note</option>
                <option value="DEBIT_NOTE">Debit Note</option>
                <option value="RCM_SELF_INVOICE">RCM Self-Invoice</option>
              </select>
            </div>
            <Input label="Party Name *" value={txParty} onChange={(e) => setTxParty(e.target.value)} />
            <Input label="Party GSTIN (Optional)" value={txPartyGstin} onChange={(e) => setTxPartyGstin(e.target.value.toUpperCase())} />
            <CalendarPicker mode="date" label="Supply Date" value={txDate} onChange={setTxDate} />
            <Input label="Place of Supply Code" value={txPos} onChange={(e) => setTxPos(e.target.value)} />
            <Input label="HSN / SAC" value={txHsn} onChange={(e) => setTxHsn(e.target.value)} />
            <Input label="Taxable Value (₹)" type="number" value={txValue} onChange={(e) => setTxValue(e.target.value)} />
          </div>
          <div className="flex items-center justify-between">
            <select
              value={txSupplyType}
              onChange={(e) => setTxSupplyType(e.target.value as SupplyType)}
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
            >
              <option value="INTRA_STATE">Intra-State</option>
              <option value="INTER_STATE">Inter-State</option>
              <option value="SEZ">SEZ</option>
              <option value="EXPORT_WOPAY">Export (LUT)</option>
            </select>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={txRcm} onChange={(e) => setTxRcm(e.target.checked)} />
              Reverse Charge (RCM)
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowNewTx(false)}>Cancel</Button>
            <Button
              onClick={() => {
                try {
                  const isInward = txDocType === 'PURCHASE_BILL' || txDocType === 'RCM_SELF_INVOICE';
                  gstService.recordTransaction({
                    gstinId: selectedGstinId === 'ALL' ? (activeGstin?.id || '') : selectedGstinId,
                    docNumber: txDocNo || `DOC-${Date.now().toString().slice(-4)}`,
                    docType: txDocType,
                    direction: isInward ? 'INWARD' : 'OUTWARD',
                    supplyDate: txDate,
                    partyName: txParty || 'Party',
                    partyGstin: txPartyGstin || undefined,
                    placeOfSupplyCode: txPos,
                    supplyType: txSupplyType,
                    taxClassification: txSupplyType === 'EXPORT_WOPAY' ? 'ZERO_RATED' : 'TAXABLE',
                    hsnCode: txHsn,
                    isRcm: txRcm || txDocType === 'RCM_SELF_INVOICE',
                    taxableValue: Number(txValue || 0),
                  });
                  toast({ type: 'success', title: 'GST document posted' });
                  setShowNewTx(false);
                  refresh();
                } catch (err) {
                  toast({
                    type: 'error',
                    title: 'Validation Error',
                    message: err instanceof Error ? err.message : 'Unable to post',
                  });
                }
              }}
            >
              Post Document
            </Button>
          </div>
        </div>
      </Modal>

      {/* NEW RULE VERSION MODAL */}
      <Modal isOpen={showNewRule} onClose={() => setShowNewRule(false)} title="Create Versioned GST Rule" maxWidth="md">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <Input label="Rule Code" value={ruleCode} onChange={(e) => setRuleCode(e.target.value)} />
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Rule Type</label>
              <select
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value as RuleType)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
              >
                <option value="TAX_RATE">Tax Rate</option>
                <option value="RCM">Reverse Charge</option>
                <option value="E_INVOICE_ELIGIBILITY">E-Invoice Eligibility</option>
                <option value="E_WAY_BILL_ELIGIBILITY">E-Way Bill Eligibility</option>
                <option value="HSN_LENGTH">HSN Length</option>
              </select>
            </div>
            <Input label="Title" value={ruleTitle} onChange={(e) => setRuleTitle(e.target.value)} placeholder="Updated GST Rate" />
            <Input label="HSN/SAC Pattern" value={ruleHsn} onChange={(e) => setRuleHsn(e.target.value)} />
            <Input label="Rate (%) / Threshold" type="number" value={ruleRate} onChange={(e) => setRuleRate(e.target.value)} />
            <CalendarPicker mode="date" label="Effective From" value={ruleFrom} onChange={setRuleFrom} />
          </div>
          <Input label="CBIC Notification Reference" value={ruleNotif} onChange={(e) => setRuleNotif(e.target.value)} placeholder="Notif 14/2026-CT(R)" />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowNewRule(false)}>Cancel</Button>
            <Button
              onClick={() => {
                gstService.createRuleDraft({
                  ruleCode,
                  ruleType,
                  title: ruleTitle || `Updated ${ruleCode}`,
                  jurisdiction: 'IN-ALL',
                  hsnOrSacPattern: ruleHsn || undefined,
                  conditionsSummary: `Pattern ${ruleHsn || 'ALL'}`,
                  taxRatePercent: ruleType === 'TAX_RATE' || ruleType === 'RCM' ? Number(ruleRate) : undefined,
                  thresholdAmount: ruleType.includes('ELIGIBILITY') ? Number(ruleRate) : undefined,
                  effectiveFrom: ruleFrom,
                  notificationRef: ruleNotif || 'Pending Notification Ref',
                  createdBy: 'Tax Admin',
                });
                toast({ type: 'success', title: 'Rule draft submitted for Maker-Checker approval' });
                setShowNewRule(false);
                refresh();
              }}
            >
              Submit Draft
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
