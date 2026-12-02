import { apiFetch } from '@/lib/api';
import { INDIAN_STATES } from '@/lib/indian-states';
import {
  GstAuditEntry,
  GstIntegrationConfig,
  GstReturnPeriod,
  GstTransactionRecord,
  GstinRegistration,
  Gstr2bMatchStatus,
  HsnSacMaster,
  ItcClassification,
  IntegrationLog,
  VersionedRule,
} from './types';
import { checkFeatureEligibility, determineGstTax, validateGstin } from './gst-engine';

const STORAGE_KEY = 'nirvagam_gst_state_v2';

export interface GstModuleState {
  gstins: GstinRegistration[];
  hsnMasters: HsnSacMaster[];
  rules: VersionedRule[];
  transactions: GstTransactionRecord[];
  returnPeriods: GstReturnPeriod[];
  integrationConfig: GstIntegrationConfig;
  integrationLogs: IntegrationLog[];
  auditLogs: GstAuditEntry[];
}

interface GstLocalOverrides {
  customGstins: GstinRegistration[];
  customRules: VersionedRule[];
  ruleStatusOverrides: Record<string, { status: VersionedRule['status']; approvedBy?: string }>;
  customTransactions: GstTransactionRecord[];
  tx2bOverrides: Record<string, { gstr2bStatus: Gstr2bMatchStatus; itcStatus: ItcClassification }>;
  txComplianceOverrides: Record<string, { irn?: string; irnStatus?: GstTransactionRecord['irnStatus']; ewayBillNo?: string }>;
  lockedPeriods: Record<string, { filedAt: string }>;
  integrationConfig: GstIntegrationConfig;
  integrationLogs: IntegrationLog[];
  localAuditLogs: GstAuditEntry[];
}

function createEmptyState(): GstModuleState {
  return {
    gstins: [],
    hsnMasters: [],
    rules: [],
    transactions: [],
    returnPeriods: [],
    integrationConfig: {
      gspProvider: 'ClearTax GSP',
      mode: 'SANDBOX',
      clientIdMasked: '',
      credentialsEncrypted: true,
    },
    integrationLogs: [],
    auditLogs: [],
  };
}

function defaultOverrides(): GstLocalOverrides {
  return {
    customGstins: [],
    customRules: [],
    ruleStatusOverrides: {},
    customTransactions: [],
    tx2bOverrides: {},
    txComplianceOverrides: {},
    lockedPeriods: {},
    integrationConfig: {
      gspProvider: 'ClearTax GSP',
      mode: 'SANDBOX',
      clientIdMasked: '',
      credentialsEncrypted: true,
    },
    integrationLogs: [],
    localAuditLogs: [],
  };
}

let memoryState: GstModuleState = createEmptyState();
let memoryOverrides: GstLocalOverrides = defaultOverrides();

function loadOverrides(): GstLocalOverrides {
  if (typeof window === 'undefined') return memoryOverrides;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultOverrides();
    return { ...defaultOverrides(), ...(JSON.parse(raw) as Partial<GstLocalOverrides>) };
  } catch {
    return defaultOverrides();
  }
}

function saveOverrides(overrides: GstLocalOverrides) {
  memoryOverrides = overrides;
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  }
}

function getStateName(code?: string): string {
  if (!code) return '';
  return INDIAN_STATES.find((s) => s.code === code)?.name || '';
}

function getFinancialYear(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

function extractList(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

export const gstService = {
  getState(): GstModuleState {
    return memoryState;
  },

  async loadFromApi(businessId?: string): Promise<GstModuleState> {
    const overrides = loadOverrides();

    const [
      taxContextRes,
      businessRes,
      salesRes,
      purchasesRes,
      productsRes,
      taxRatesRes,
      auditRes,
    ] = await Promise.allSettled([
      apiFetch('/sales/tax-context'),
      businessId ? apiFetch(`/businesses/${businessId}`) : apiFetch('/businesses'),
      apiFetch('/sales/invoices?limit=100'),
      apiFetch('/purchases/invoices?limit=100'),
      apiFetch('/products?limit=100'),
      apiFetch('/products/meta/tax-rates'),
      apiFetch('/accounting/audit-history?limit=50'),
    ]);

    const taxContext =
      taxContextRes.status === 'fulfilled' ? taxContextRes.value?.data || taxContextRes.value : null;

    let business: any = null;
    if (businessRes.status === 'fulfilled') {
      const val = businessRes.value?.data || businessRes.value;
      business = Array.isArray(val) ? val[0] : val;
    }

    const branches: any[] = Array.isArray(business?.branches) ? business.branches : [];
    const gstRegs: any[] = Array.isArray(business?.gstRegistrations) ? business.gstRegistrations : [];

    // 1. Map GSTINs from business.gstRegistrations, branches, and taxContext
    const gstinMap = new Map<string, GstinRegistration>();
    const legalName = business?.legalName || taxContext?.businessName || 'Business';
    const defaultTradeName = business?.tradeName || legalName;

    gstRegs.forEach((reg: any) => {
      const stateCode = reg.stateCode || reg.gstin?.slice(0, 2) || business?.stateCode || '';
      const matchingBranches = branches
        .filter((b: any) => b.gstin === reg.gstin || b.stateCode === stateCode)
        .map((b: any) => b.name);
      gstinMap.set(reg.gstin, {
        id: reg.id || `gstin-${reg.gstin}`,
        gstin: reg.gstin,
        legalName,
        tradeName: reg.tradeName || defaultTradeName,
        stateCode,
        stateName: getStateName(stateCode),
        registrationType: (reg.registrationType || 'REGULAR') as GstinRegistration['registrationType'],
        effectiveFrom: (reg.effectiveFrom || business?.createdAt || new Date().toISOString()).slice(0, 10),
        status: reg.isActive === false ? 'SUSPENDED' : 'ACTIVE',
        branchNames: matchingBranches.length > 0 ? matchingBranches : branches.map((b: any) => b.name).slice(0, 1),
        annualTurnover: Number(reg.annualTurnover || 0),
        eInvoiceEnabled: Boolean(reg.eInvoiceEnabled),
        eWayBillEnabled: Boolean(reg.eWayBillEnabled ?? true),
        lutNumber: reg.lutNumber || undefined,
      });
    });

    branches.forEach((b: any) => {
      if (b.gstin && !gstinMap.has(b.gstin)) {
        const stateCode = b.stateCode || b.gstin.slice(0, 2);
        gstinMap.set(b.gstin, {
          id: `branch-${b.id}`,
          gstin: b.gstin,
          legalName,
          tradeName: b.name || defaultTradeName,
          stateCode,
          stateName: getStateName(stateCode),
          registrationType: 'REGULAR',
          effectiveFrom: (b.createdAt || new Date().toISOString()).slice(0, 10),
          status: b.isActive === false ? 'SUSPENDED' : 'ACTIVE',
          branchNames: [b.name],
          annualTurnover: 0,
          eInvoiceEnabled: false,
          eWayBillEnabled: true,
        });
      }
    });

    if (taxContext?.gstin && !gstinMap.has(taxContext.gstin)) {
      const stateCode = taxContext.stateCode || taxContext.gstin.slice(0, 2);
      gstinMap.set(taxContext.gstin, {
        id: `ctx-${taxContext.gstin}`,
        gstin: taxContext.gstin,
        legalName,
        tradeName: defaultTradeName,
        stateCode,
        stateName: getStateName(stateCode),
        registrationType: 'REGULAR',
        effectiveFrom: new Date().toISOString().slice(0, 10),
        status: 'ACTIVE',
        branchNames: branches.length > 0 ? [branches[0].name] : ['Head Office'],
        annualTurnover: 0,
        eInvoiceEnabled: false,
        eWayBillEnabled: true,
      });
    }

    if (gstinMap.size === 0 && (business || taxContext)) {
      const stateCode = taxContext?.stateCode || business?.stateCode || '33';
      gstinMap.set('UNREGISTERED', {
        id: 'branch-default',
        gstin: '',
        legalName,
        tradeName: defaultTradeName,
        stateCode,
        stateName: getStateName(stateCode),
        registrationType: 'UNREGISTERED',
        effectiveFrom: (business?.createdAt || new Date().toISOString()).slice(0, 10),
        status: 'ACTIVE',
        branchNames: branches.length > 0 ? [branches[0].name] : ['Head Office'],
        annualTurnover: 0,
        eInvoiceEnabled: false,
        eWayBillEnabled: false,
      });
    }

    const gstins = [...Array.from(gstinMap.values()), ...overrides.customGstins];
    const resolveGstinForBranch = (branchId?: string, branchGstin?: string): GstinRegistration | undefined => {
      if (branchGstin) {
        const byGstin = gstins.find((g) => g.gstin === branchGstin);
        if (byGstin) return byGstin;
      }
      if (branchId) {
        const branch = branches.find((b: any) => b.id === branchId);
        if (branch?.gstin) {
          const byBranchGstin = gstins.find((g) => g.gstin === branch.gstin);
          if (byBranchGstin) return byBranchGstin;
        }
        if (branch?.stateCode) {
          const byState = gstins.find((g) => g.stateCode === branch.stateCode);
          if (byState) return byState;
        }
      }
      return gstins[0];
    };

    // 2. Map HSN/SAC masters from products
    const products = productsRes.status === 'fulfilled' ? extractList(productsRes.value) : [];
    const hsnMap = new Map<string, HsnSacMaster>();
    products.forEach((p: any) => {
      const code = String(p.hsnCode || '').trim();
      if (!code || hsnMap.has(code)) return;
      hsnMap.set(code, {
        id: `hsn-${code}`,
        code,
        kind: code.startsWith('99') ? 'SAC' : 'HSN',
        description: p.category?.name ? `${p.category.name} (${p.name})` : p.name,
        uom: p.unit?.symbol || 'NOS',
        effectiveFrom: (p.createdAt || new Date().toISOString()).slice(0, 10),
      });
    });
    const hsnMasters = Array.from(hsnMap.values());

    // 3. Map tax rules from configured DB tax rates + custom rules
    const taxRates = taxRatesRes.status === 'fulfilled' ? extractList(taxRatesRes.value) : [];
    const dbRules: VersionedRule[] = taxRates.map((rate: any) => ({
      id: `db-rate-${rate.id}`,
      ruleCode: `GST-RATE-${Number(rate.rate)}`,
      ruleType: 'TAX_RATE',
      title: rate.name || `GST ${rate.rate}%`,
      jurisdiction: 'IN-ALL',
      conditionsSummary: `Configured tax rate (${rate.rate}%)`,
      taxRatePercent: Number(rate.rate || 0),
      cessPercent: 0,
      effectiveFrom: (rate.createdAt || business?.createdAt || new Date().toISOString()).slice(0, 10),
      version: 1,
      status: rate.isActive === false ? 'SUPERSEDED' : 'ACTIVE',
      notificationRef: 'Business Tax Master',
      createdBy: 'System',
      approvedBy: 'System',
      createdAt: (rate.createdAt || new Date().toISOString()).slice(0, 10),
    }));

    const rules = [...overrides.customRules, ...dbRules].map((rule) => {
      const ov = overrides.ruleStatusOverrides[rule.id];
      return ov ? { ...rule, status: ov.status, approvedBy: ov.approvedBy || rule.approvedBy } : rule;
    });

    // 4. Map outward sales invoices & inward purchase invoices
    const salesInvoices = salesRes.status === 'fulfilled' ? extractList(salesRes.value) : [];
    const purchaseInvoices = purchasesRes.status === 'fulfilled' ? extractList(purchasesRes.value) : [];

    const outwardTx: GstTransactionRecord[] = salesInvoices
      .filter((inv: any) => inv.status !== 'CANCELLED' && inv.status !== 'DRAFT')
      .map((inv: any) => {
        const reg = resolveGstinForBranch(inv.branchId, inv.branch?.gstin);
        const supplyDate = String(inv.invoiceDate || inv.createdAt || '').slice(0, 10);
        const isCredit = inv.invoiceType === 'CREDIT_NOTE' || inv.invoiceType === 'SALES_RETURN';
        const sign = isCredit ? -1 : 1;
        const pos = inv.placeOfSupplyCode || inv.customer?.billingStateCode || reg?.stateCode || '';
        const cgst = Number(inv.cgstAmount || 0);
        const sgst = Number(inv.sgstAmount || 0);
        const igst = Number(inv.igstAmount || 0);
        const cess = Number(inv.cessAmount || 0);
        const taxable = Number(inv.taxableAmount || 0);
        const total = Number(inv.grandTotal || taxable + cgst + sgst + igst + cess);
        const isInter = igst > 0 || (Boolean(pos) && Boolean(reg?.stateCode) && pos !== reg?.stateCode);
        const partyGstin = inv.customer?.gstin || undefined;
        const complianceOv = overrides.txComplianceOverrides[inv.id];

        const docType: GstTransactionRecord['docType'] = isCredit
          ? 'CREDIT_NOTE'
          : inv.invoiceType === 'DEBIT_NOTE'
            ? 'DEBIT_NOTE'
            : 'SALES_INVOICE';

        const taxClassification: GstTransactionRecord['taxClassification'] =
          inv.invoiceType === 'BILL_OF_SUPPLY'
            ? 'EXEMPT'
            : inv.invoiceType === 'NON_GST'
              ? 'NON_GST'
              : 'TAXABLE';

        const periodKey = `${reg?.id || 'branch-default'}::${supplyDate.slice(0, 7)}`;
        const isLocked = Boolean(overrides.lockedPeriods[periodKey]);

        return {
          id: inv.id,
          docNumber: inv.invoiceNumber,
          docType,
          direction: 'OUTWARD',
          supplyDate,
          financialYear: getFinancialYear(supplyDate),
          gstinId: reg?.id || 'branch-default',
          branchName: inv.branch?.name || reg?.branchNames[0] || 'Main Branch',
          partyName: inv.customer?.name || 'Walk-in Customer',
          partyGstin,
          placeOfSupplyCode: pos,
          supplyType: isInter ? 'INTER_STATE' : 'INTRA_STATE',
          taxClassification,
          hsnCode: inv.items?.[0]?.variant?.product?.hsnCode || inv.items?.[0]?.hsnCode || '',
          isRcm: Boolean(inv.isRcm),
          taxableValue: sign * Math.abs(taxable),
          cgst: sign * Math.abs(cgst),
          sgst: sign * Math.abs(sgst),
          igst: sign * Math.abs(igst),
          cess: sign * Math.abs(cess),
          totalValue: sign * Math.abs(total),
          ruleVersionUsed: 'Sales Accounting',
          irn: complianceOv?.irn || inv.irn || undefined,
          irnStatus:
            complianceOv?.irnStatus ||
            (inv.irn ? 'GENERATED' : partyGstin ? 'PENDING' : 'NOT_APPLICABLE'),
          ewayBillNo: complianceOv?.ewayBillNo || inv.ewayBillNo || undefined,
          status: isLocked ? 'LOCKED' : 'POSTED',
        };
      });

    const inwardTx: GstTransactionRecord[] = purchaseInvoices
      .filter((pur: any) => pur.status !== 'CANCELLED')
      .map((pur: any) => {
        const reg = resolveGstinForBranch(pur.branchId, pur.branch?.gstin);
        const supplyDate = String(pur.invoiceDate || pur.createdAt || '').slice(0, 10);
        const cgst = Number(pur.cgstAmount || 0);
        const sgst = Number(pur.sgstAmount || 0);
        const igst = Number(pur.igstAmount || 0);
        const cess = Number(pur.cessAmount || 0);
        const taxable = Number(pur.taxableAmount || 0);
        const total = Number(pur.grandTotal || taxable + cgst + sgst + igst + cess);
        const partyGstin = pur.supplier?.gstin || undefined;
        const pos = pur.placeOfSupplyCode || reg?.stateCode || '';
        const reconOv = overrides.tx2bOverrides[pur.id];
        const periodKey = `${reg?.id || 'branch-default'}::${supplyDate.slice(0, 7)}`;
        const isLocked = Boolean(overrides.lockedPeriods[periodKey]);

        return {
          id: pur.id,
          docNumber: pur.invoiceNumber || pur.supplierInvoiceNo || pur.id,
          docType: 'PURCHASE_BILL',
          direction: 'INWARD',
          supplyDate,
          financialYear: getFinancialYear(supplyDate),
          gstinId: reg?.id || 'branch-default',
          branchName: pur.branch?.name || reg?.branchNames[0] || 'Main Branch',
          partyName: pur.supplier?.name || 'Supplier',
          partyGstin,
          placeOfSupplyCode: pos,
          supplyType: igst > 0 ? 'INTER_STATE' : 'INTRA_STATE',
          taxClassification: 'TAXABLE',
          hsnCode: pur.items?.[0]?.variant?.product?.hsnCode || pur.items?.[0]?.hsnCode || '',
          isRcm: Boolean(pur.isRcm),
          taxableValue: taxable,
          cgst,
          sgst,
          igst,
          cess,
          totalValue: total,
          ruleVersionUsed: 'Purchase Accounting',
          itcStatus: reconOv?.itcStatus || (partyGstin ? 'ELIGIBLE' : 'INELIGIBLE'),
          gstr2bStatus: reconOv?.gstr2bStatus || (partyGstin ? 'MATCHED' : 'MISSING_IN_2B'),
          status: isLocked ? 'LOCKED' : 'POSTED',
        };
      });

    const transactions = [...overrides.customTransactions, ...outwardTx, ...inwardTx].sort((a, b) =>
      b.supplyDate.localeCompare(a.supplyDate)
    );

    // 5. Derive return periods from actual transaction months + current month
    const periodMap = new Map<string, GstReturnPeriod>();
    const currentMonth = new Date().toISOString().slice(0, 7);
    gstins.forEach((g) => {
      const key = `${g.id}::${currentMonth}`;
      const locked = overrides.lockedPeriods[key];
      periodMap.set(key, {
        id: `rp-${g.id}-${currentMonth}`,
        gstinId: g.id,
        period: currentMonth,
        gstr1Status: locked ? 'FILED' : 'DRAFT',
        gstr3bStatus: locked ? 'FILED' : 'DRAFT',
        isLocked: Boolean(locked),
        filedAt: locked?.filedAt,
      });
    });
    transactions.forEach((t) => {
      const period = t.supplyDate.slice(0, 7);
      if (!period) return;
      const key = `${t.gstinId}::${period}`;
      if (!periodMap.has(key)) {
        const locked = overrides.lockedPeriods[key];
        periodMap.set(key, {
          id: `rp-${t.gstinId}-${period}`,
          gstinId: t.gstinId,
          period,
          gstr1Status: locked ? 'FILED' : 'DRAFT',
          gstr3bStatus: locked ? 'FILED' : 'DRAFT',
          isLocked: Boolean(locked),
          filedAt: locked?.filedAt,
        });
      }
    });
    const returnPeriods = Array.from(periodMap.values()).sort((a, b) => b.period.localeCompare(a.period));

    // 6. Map accounting audit history + local GST audit entries
    const dbAuditRows = auditRes.status === 'fulfilled' ? extractList(auditRes.value) : [];
    const mappedAuditLogs: GstAuditEntry[] = dbAuditRows.map((entry: any) => ({
      id: entry.id || `aud-${Math.random().toString(36).slice(2)}`,
      entityType: entry.entityType || entry.module || 'Accounting',
      entityId: entry.entityId || entry.reference || entry.id || '-',
      action: entry.action || 'UPDATED',
      actor: entry.actorName || entry.user?.name || entry.actor || 'System',
      timestamp: String(entry.createdAt || entry.timestamp || '').slice(0, 16).replace('T', ' '),
      oldValue: entry.oldValue ? String(entry.oldValue) : undefined,
      newValue: entry.newValue ? String(entry.newValue) : entry.summary || undefined,
    }));

    memoryState = {
      gstins,
      hsnMasters,
      rules,
      transactions,
      returnPeriods,
      integrationConfig: overrides.integrationConfig,
      integrationLogs: overrides.integrationLogs,
      auditLogs: [...overrides.localAuditLogs, ...mappedAuditLogs],
    };

    return memoryState;
  },

  addGstin(input: Omit<GstinRegistration, 'id'>): GstinRegistration {
    const check = validateGstin(input.gstin);
    if (!check.valid) throw new Error(check.error);
    const state = memoryState;
    if (state.gstins.some((g) => g.gstin === input.gstin.trim().toUpperCase())) {
      throw new Error('This GSTIN is already registered.');
    }
    const created: GstinRegistration = {
      ...input,
      id: `gstin-${Date.now()}`,
      gstin: input.gstin.trim().toUpperCase(),
      stateCode: check.stateCode || input.stateCode,
    };
    const overrides = loadOverrides();
    overrides.customGstins.push(created);
    overrides.localAuditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'GstinRegistration',
      entityId: created.gstin,
      action: 'CREATED',
      actor: 'GST Admin',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `${created.tradeName} (${created.registrationType})`,
    });
    saveOverrides(overrides);
    memoryState = {
      ...state,
      gstins: [...state.gstins, created],
      auditLogs: [...overrides.localAuditLogs, ...state.auditLogs.filter((a) => !overrides.localAuditLogs.some((l) => l.id === a.id))],
    };
    return created;
  },

  createRuleDraft(input: Omit<VersionedRule, 'id' | 'version' | 'status' | 'createdAt'>): VersionedRule {
    const state = memoryState;
    const existingMaxVersion = state.rules
      .filter((r) => r.ruleCode === input.ruleCode)
      .reduce((max, r) => Math.max(max, r.version), 0);
    const created: VersionedRule = {
      ...input,
      id: `rule-${Date.now()}`,
      version: existingMaxVersion + 1,
      status: 'PENDING_APPROVAL',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const overrides = loadOverrides();
    overrides.customRules.unshift(created);
    overrides.localAuditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'VersionedRule',
      entityId: `${created.ruleCode} v${created.version}`,
      action: 'SUBMITTED_FOR_APPROVAL',
      actor: input.createdBy,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `Effective ${created.effectiveFrom}`,
    });
    saveOverrides(overrides);
    memoryState = {
      ...state,
      rules: [created, ...state.rules],
      auditLogs: [overrides.localAuditLogs[0], ...state.auditLogs],
    };
    return created;
  },

  approveRule(ruleId: string, approver: string): VersionedRule {
    const state = memoryState;
    const rule = state.rules.find((r) => r.id === ruleId);
    if (!rule) throw new Error('Rule not found');
    if (rule.createdBy === approver) {
      throw new Error('Maker-checker violation: creator cannot approve their own rule.');
    }
    const overrides = loadOverrides();
    state.rules.forEach((r) => {
      if (r.ruleCode === rule.ruleCode && r.id !== rule.id && r.status === 'ACTIVE') {
        r.status = 'SUPERSEDED';
        overrides.ruleStatusOverrides[r.id] = { status: 'SUPERSEDED', approvedBy: r.approvedBy };
      }
    });
    rule.status = 'ACTIVE';
    rule.approvedBy = approver;
    overrides.ruleStatusOverrides[rule.id] = { status: 'ACTIVE', approvedBy: approver };
    const auditEntry: GstAuditEntry = {
      id: `aud-${Date.now()}`,
      entityType: 'VersionedRule',
      entityId: `${rule.ruleCode} v${rule.version}`,
      action: 'APPROVED_AND_ACTIVATED',
      actor: approver,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `Activated (${rule.notificationRef})`,
    };
    overrides.localAuditLogs.unshift(auditEntry);
    saveOverrides(overrides);
    memoryState = {
      ...state,
      rules: [...state.rules],
      auditLogs: [auditEntry, ...state.auditLogs],
    };
    return rule;
  },

  recordTransaction(input: {
    gstinId: string;
    docNumber: string;
    docType: GstTransactionRecord['docType'];
    direction: 'OUTWARD' | 'INWARD';
    supplyDate: string;
    partyName: string;
    partyGstin?: string;
    placeOfSupplyCode: string;
    supplyType: GstTransactionRecord['supplyType'];
    taxClassification: GstTransactionRecord['taxClassification'];
    hsnCode: string;
    isRcm: boolean;
    taxableValue: number;
    itcStatus?: ItcClassification;
    linkedDocNumber?: string;
    reasonCode?: string;
  }): GstTransactionRecord {
    const state = memoryState;
    const gstinReg = state.gstins.find((g) => g.id === input.gstinId) || state.gstins[0];
    if (!gstinReg) throw new Error('GSTIN registration not found.');

    const period = input.supplyDate.slice(0, 7);
    const lockedPeriod = state.returnPeriods.find(
      (p) => p.gstinId === gstinReg.id && p.period === period && p.isLocked,
    );
    if (lockedPeriod) {
      throw new Error(`Return period ${period} is locked after filing. Use an amendment or Credit/Debit Note.`);
    }

    if (input.partyGstin) {
      const check = validateGstin(input.partyGstin);
      if (!check.valid) throw new Error(check.error);
    }

    const tax = determineGstTax({
      gstinReg,
      placeOfSupplyCode: input.placeOfSupplyCode,
      supplyType: input.supplyType,
      taxClassification: input.taxClassification,
      hsnCode: input.hsnCode,
      taxableValue: Math.abs(input.taxableValue),
      supplyDate: input.supplyDate,
      isRcm: input.isRcm,
      rules: state.rules,
    });
    if (tax.warnings.length > 0) {
      throw new Error(tax.warnings[0]);
    }

    const sign = input.docType === 'CREDIT_NOTE' ? -1 : 1;
    const einvCheck = checkFeatureEligibility({
      gstinReg,
      feature: 'E_INVOICE',
      rules: state.rules,
      asOfDate: input.supplyDate,
    });

    const record: GstTransactionRecord = {
      id: `gtx-${Date.now()}`,
      docNumber: input.docNumber.trim(),
      docType: input.docType,
      direction: input.direction,
      supplyDate: input.supplyDate,
      financialYear: getFinancialYear(input.supplyDate),
      gstinId: gstinReg.id,
      branchName: gstinReg.branchNames[0] || gstinReg.tradeName,
      partyName: input.partyName.trim(),
      partyGstin: input.partyGstin?.trim().toUpperCase() || undefined,
      placeOfSupplyCode: input.placeOfSupplyCode,
      supplyType: input.supplyType,
      taxClassification: input.taxClassification,
      hsnCode: input.hsnCode.trim(),
      isRcm: input.isRcm,
      taxableValue: sign * Math.abs(input.taxableValue),
      cgst: sign * tax.cgst,
      sgst: sign * tax.sgst,
      igst: sign * tax.igst,
      cess: sign * tax.cess,
      totalValue: sign * tax.totalValue,
      ruleVersionUsed: tax.appliedRuleLabel,
      itcStatus: input.direction === 'INWARD' ? input.itcStatus || 'ELIGIBLE' : undefined,
      gstr2bStatus: input.direction === 'INWARD' ? 'MATCHED' : undefined,
      linkedDocNumber: input.linkedDocNumber,
      reasonCode: input.reasonCode,
      irnStatus:
        input.direction === 'OUTWARD' && input.partyGstin && einvCheck.eligible
          ? 'PENDING'
          : 'NOT_APPLICABLE',
      status: 'POSTED',
    };

    const overrides = loadOverrides();
    overrides.customTransactions.unshift(record);
    const auditEntry: GstAuditEntry = {
      id: `aud-${Date.now()}`,
      entityType: 'GstTransaction',
      entityId: record.docNumber,
      action: `POSTED_${record.docType}`,
      actor: 'GST User',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `${record.ruleVersionUsed} | Total ₹${record.totalValue}`,
    };
    overrides.localAuditLogs.unshift(auditEntry);
    saveOverrides(overrides);
    memoryState = {
      ...state,
      transactions: [record, ...state.transactions],
      auditLogs: [auditEntry, ...state.auditLogs],
    };
    return record;
  },

  update2bStatus(txId: string, gstr2bStatus: Gstr2bMatchStatus, itcStatus: ItcClassification) {
    const state = memoryState;
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found');
    const oldVal = `${tx.gstr2bStatus}/${tx.itcStatus}`;
    tx.gstr2bStatus = gstr2bStatus;
    tx.itcStatus = itcStatus;
    const overrides = loadOverrides();
    overrides.tx2bOverrides[txId] = { gstr2bStatus, itcStatus };
    const auditEntry: GstAuditEntry = {
      id: `aud-${Date.now()}`,
      entityType: 'Gstr2bReconciliation',
      entityId: tx.docNumber,
      action: 'UPDATED_2B_RESOLUTION',
      actor: 'Tax Reviewer',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      oldValue: oldVal,
      newValue: `${gstr2bStatus}/${itcStatus}`,
    };
    overrides.localAuditLogs.unshift(auditEntry);
    saveOverrides(overrides);
    memoryState = {
      ...state,
      transactions: [...state.transactions],
      auditLogs: [auditEntry, ...state.auditLogs],
    };
  },

  generateIrn(txId: string): GstTransactionRecord {
    const state = memoryState;
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found');
    const gstinReg = state.gstins.find((g) => g.id === tx.gstinId) || state.gstins[0];
    if (!gstinReg) throw new Error('GSTIN registration not found');
    const elig = checkFeatureEligibility({
      gstinReg,
      feature: 'E_INVOICE',
      rules: state.rules,
      asOfDate: tx.supplyDate,
    });
    if (!elig.eligible) throw new Error(elig.reason);

    tx.irn = `irn${Date.now().toString(16)}${tx.docNumber.replace(/[^A-Z0-9]/gi, '').toLowerCase()}`;
    tx.irnStatus = 'GENERATED';
    const overrides = loadOverrides();
    overrides.txComplianceOverrides[txId] = {
      ...overrides.txComplianceOverrides[txId],
      irn: tx.irn,
      irnStatus: 'GENERATED',
    };
    const logEntry: IntegrationLog = {
      id: `ilog-${Date.now()}`,
      provider: state.integrationConfig.gspProvider,
      mode: state.integrationConfig.mode,
      requestType: 'IRN_GENERATE',
      documentNumber: tx.docNumber,
      status: 'SUCCESS',
      responseCode: '200 OK',
      message: `IRN ${tx.irn.slice(0, 16)}... generated.`,
      timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    overrides.integrationLogs.unshift(logEntry);
    saveOverrides(overrides);
    memoryState = {
      ...state,
      transactions: [...state.transactions],
      integrationLogs: [logEntry, ...state.integrationLogs],
    };
    return tx;
  },

  generateEwayBill(txId: string): GstTransactionRecord {
    const state = memoryState;
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found');
    const gstinReg = state.gstins.find((g) => g.id === tx.gstinId) || state.gstins[0];
    if (!gstinReg) throw new Error('GSTIN registration not found');
    const elig = checkFeatureEligibility({
      gstinReg,
      feature: 'E_WAY_BILL',
      rules: state.rules,
      asOfDate: tx.supplyDate,
      documentValue: Math.abs(tx.totalValue),
    });
    if (!elig.eligible) throw new Error(elig.reason);

    tx.ewayBillNo = `${gstinReg.stateCode}${Math.floor(1000000000 + Math.random() * 8999999999)}`;
    const overrides = loadOverrides();
    overrides.txComplianceOverrides[txId] = {
      ...overrides.txComplianceOverrides[txId],
      ewayBillNo: tx.ewayBillNo,
    };
    const logEntry: IntegrationLog = {
      id: `ilog-${Date.now()}`,
      provider: state.integrationConfig.gspProvider,
      mode: state.integrationConfig.mode,
      requestType: 'EWB_GENERATE',
      documentNumber: tx.docNumber,
      status: 'SUCCESS',
      responseCode: '200 OK',
      message: `E-Way Bill ${tx.ewayBillNo} generated.`,
      timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    overrides.integrationLogs.unshift(logEntry);
    saveOverrides(overrides);
    memoryState = {
      ...state,
      transactions: [...state.transactions],
      integrationLogs: [logEntry, ...state.integrationLogs],
    };
    return tx;
  },

  finalizeAndLockPeriod(periodId: string) {
    const state = memoryState;
    const rp = state.returnPeriods.find((p) => p.id === periodId);
    if (!rp) throw new Error('Return period not found');
    const filedAt = new Date().toISOString().slice(0, 10);
    rp.gstr1Status = 'FILED';
    rp.gstr3bStatus = 'FILED';
    rp.isLocked = true;
    rp.filedAt = filedAt;
    state.transactions.forEach((t) => {
      if (t.gstinId === rp.gstinId && t.supplyDate.startsWith(rp.period)) {
        t.status = 'LOCKED';
      }
    });
    const overrides = loadOverrides();
    overrides.lockedPeriods[`${rp.gstinId}::${rp.period}`] = { filedAt };
    const auditEntry: GstAuditEntry = {
      id: `aud-${Date.now()}`,
      entityType: 'GstReturnPeriod',
      entityId: `${rp.gstinId} (${rp.period})`,
      action: 'FILED_AND_LOCKED',
      actor: 'GST Approver',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: 'Period locked against edits',
    };
    overrides.localAuditLogs.unshift(auditEntry);
    saveOverrides(overrides);
    memoryState = {
      ...state,
      returnPeriods: [...state.returnPeriods],
      transactions: [...state.transactions],
      auditLogs: [auditEntry, ...state.auditLogs],
    };
  },

  updateIntegrationMode(mode: 'SANDBOX' | 'PRODUCTION', provider: GstIntegrationConfig['gspProvider']) {
    const state = memoryState;
    const overrides = loadOverrides();
    overrides.integrationConfig = { ...state.integrationConfig, mode, gspProvider: provider };
    saveOverrides(overrides);
    memoryState = {
      ...state,
      integrationConfig: overrides.integrationConfig,
    };
  },

  getLiabilitySummary(gstinId: string, period: string) {
    const state = memoryState;
    const txs = state.transactions.filter(
      (t) =>
        (gstinId === 'ALL' || t.gstinId === gstinId) &&
        (!period || t.supplyDate.startsWith(period)),
    );

    const outward = txs.filter((t) => t.direction === 'OUTWARD');
    const inward = txs.filter((t) => t.direction === 'INWARD');
    const rcm = txs.filter((t) => t.isRcm);

    const sum = (list: GstTransactionRecord[], key: 'cgst' | 'sgst' | 'igst' | 'cess' | 'taxableValue') =>
      Math.round(list.reduce((s, t) => s + t[key], 0) * 100) / 100;

    const outputTax = {
      cgst: sum(outward, 'cgst'),
      sgst: sum(outward, 'sgst'),
      igst: sum(outward, 'igst'),
      cess: sum(outward, 'cess'),
    };
    const rcmLiability = {
      cgst: sum(rcm, 'cgst'),
      sgst: sum(rcm, 'sgst'),
      igst: sum(rcm, 'igst'),
      cess: sum(rcm, 'cess'),
    };
    const eligibleInward = inward.filter((t) => t.itcStatus === 'ELIGIBLE');
    const eligibleItc = {
      cgst: sum(eligibleInward, 'cgst'),
      sgst: sum(eligibleInward, 'sgst'),
      igst: sum(eligibleInward, 'igst'),
      cess: sum(eligibleInward, 'cess'),
    };

    const totalOutput = outputTax.cgst + outputTax.sgst + outputTax.igst + outputTax.cess;
    const totalRcm = rcmLiability.cgst + rcmLiability.sgst + rcmLiability.igst + rcmLiability.cess;
    const totalItc = eligibleItc.cgst + eligibleItc.sgst + eligibleItc.igst + eligibleItc.cess;
    const netPayable = Math.max(0, Math.round((totalOutput + totalRcm - totalItc) * 100) / 100);

    return {
      outwardCount: outward.length,
      inwardCount: inward.length,
      taxableOutward: sum(outward, 'taxableValue'),
      taxableInward: sum(inward, 'taxableValue'),
      outputTax,
      rcmLiability,
      eligibleItc,
      totalOutput,
      totalRcm,
      totalItc,
      netPayable,
    };
  },
};
