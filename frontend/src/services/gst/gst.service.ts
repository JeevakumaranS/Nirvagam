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

const STORAGE_KEY = 'nirvagam_gst_state_v1';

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

function createSeedState(): GstModuleState {
  return {
    gstins: [
      {
        id: 'gstin-tn',
        gstin: '33AABCN1234F1Z5',
        legalName: 'Nirvagam Retail & Trading Pvt Ltd',
        tradeName: 'Nirvagam Chennai HQ',
        stateCode: '33',
        stateName: 'Tamil Nadu',
        registrationType: 'REGULAR',
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        branchNames: ['Chennai HQ', 'Coimbatore RS Puram'],
        annualTurnover: 68000000,
        eInvoiceEnabled: true,
        eWayBillEnabled: true,
        lutNumber: 'AD330426001234K',
      },
      {
        id: 'gstin-ka',
        gstin: '29AABCN1234F1Z4',
        legalName: 'Nirvagam Retail & Trading Pvt Ltd',
        tradeName: 'Nirvagam Bengaluru',
        stateCode: '29',
        stateName: 'Karnataka',
        registrationType: 'REGULAR',
        effectiveFrom: '2025-04-01',
        status: 'ACTIVE',
        branchNames: ['Bengaluru Indiranagar'],
        annualTurnover: 24000000,
        eInvoiceEnabled: false,
        eWayBillEnabled: true,
      },
    ],
    hsnMasters: [
      { id: 'hsn-1', code: '1006', kind: 'HSN', description: 'Rice & Food Grains', uom: 'KGS', effectiveFrom: '2024-04-01' },
      { id: 'hsn-2', code: '0902', kind: 'HSN', description: 'Tea & Packaged Beverages', uom: 'KGS', effectiveFrom: '2024-04-01' },
      { id: 'hsn-3', code: '3305', kind: 'HSN', description: 'Personal Care & Hair Preparations', uom: 'PCS', effectiveFrom: '2024-04-01' },
      { id: 'hsn-4', code: '9965', kind: 'SAC', description: 'Goods Transport Agency (GTA) Services', uom: 'NOS', effectiveFrom: '2024-04-01' },
      { id: 'hsn-5', code: '9983', kind: 'SAC', description: 'IT & Software Consulting Services', uom: 'NOS', effectiveFrom: '2024-04-01' },
    ],
    rules: [
      {
        id: 'rule-1',
        ruleCode: 'GST-RATE-0902',
        ruleType: 'TAX_RATE',
        title: 'Packaged Beverages GST Rate',
        jurisdiction: 'IN-ALL',
        hsnOrSacPattern: '0902',
        conditionsSummary: 'HSN starting with 0902 (Taxable)',
        taxRatePercent: 5,
        cessPercent: 0,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'CBIC Notif 01/2017-CT(R)',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
      {
        id: 'rule-2',
        ruleCode: 'GST-RATE-3305',
        ruleType: 'TAX_RATE',
        title: 'Personal Care Standard GST Rate',
        jurisdiction: 'IN-ALL',
        hsnOrSacPattern: '3305',
        conditionsSummary: 'HSN starting with 3305 (Taxable)',
        taxRatePercent: 18,
        cessPercent: 0,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'CBIC Notif 01/2017-CT(R)',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
      {
        id: 'rule-3',
        ruleCode: 'GST-RCM-GTA',
        ruleType: 'RCM',
        title: 'Reverse Charge on GTA Freight (SAC 9965)',
        jurisdiction: 'IN-ALL',
        hsnOrSacPattern: '9965',
        conditionsSummary: 'Inward GTA service from unregistered/GTA opting 5% RCM',
        taxRatePercent: 5,
        isRcmApplicable: true,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'CBIC Notif 13/2017-CT(R)',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
      {
        id: 'rule-4',
        ruleCode: 'EINV-THRESH',
        ruleType: 'E_INVOICE_ELIGIBILITY',
        title: 'E-Invoice Turnover Threshold',
        jurisdiction: 'IN-ALL',
        conditionsSummary: 'Aggregate turnover >= configured threshold',
        thresholdAmount: 50000000,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'CBIC Notif 10/2023-CT',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
      {
        id: 'rule-5',
        ruleCode: 'EWB-THRESH',
        ruleType: 'E_WAY_BILL_ELIGIBILITY',
        title: 'E-Way Bill Consignment Threshold',
        jurisdiction: 'IN-ALL',
        conditionsSummary: 'Movement of goods consignment value >= threshold',
        thresholdAmount: 50000,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'CGST Rule 138',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
      {
        id: 'rule-6',
        ruleCode: 'HSN-DIGITS',
        ruleType: 'HSN_LENGTH',
        title: 'Mandatory HSN Length (>5Cr)',
        jurisdiction: 'IN-ALL',
        conditionsSummary: 'Minimum 6-digit or 4-digit HSN validation',
        minHsnDigits: 4,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'CBIC Notif 78/2020-CT',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
      {
        id: 'rule-7',
        ruleCode: 'COMP-RATE-TRADER',
        ruleType: 'COMPOSITION',
        title: 'Composition Scheme Trader Rate',
        jurisdiction: 'IN-ALL',
        conditionsSummary: 'Eligible composition traders',
        taxRatePercent: 1,
        effectiveFrom: '2024-04-01',
        version: 1,
        status: 'ACTIVE',
        notificationRef: 'Sec 10 CGST Act',
        createdBy: 'Tax Admin',
        approvedBy: 'CA Reviewer',
        createdAt: '2026-04-01',
      },
    ],
    transactions: [
      {
        id: 'gtx-1',
        docNumber: 'INV-TN-2627-0101',
        docType: 'SALES_INVOICE',
        direction: 'OUTWARD',
        supplyDate: '2026-11-08',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Coromandel Supermart',
        partyGstin: '33AAACC1234A1Z1',
        placeOfSupplyCode: '33',
        supplyType: 'INTRA_STATE',
        taxClassification: 'TAXABLE',
        hsnCode: '3305',
        isRcm: false,
        taxableValue: 85000,
        cgst: 7650,
        sgst: 7650,
        igst: 0,
        cess: 0,
        totalValue: 100300,
        ruleVersionUsed: 'GST-RATE-3305 v1',
        irn: 'a94d8f12c09e41b881f90f12b78a4e91c4f01d8a',
        irnStatus: 'GENERATED',
        ewayBillNo: '331008945120',
        status: 'POSTED',
      },
      {
        id: 'gtx-2',
        docNumber: 'INV-TN-2627-0102',
        docType: 'SALES_INVOICE',
        direction: 'OUTWARD',
        supplyDate: '2026-11-12',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Malabar Mart LLP',
        partyGstin: '32AABCM9988K1Z2',
        placeOfSupplyCode: '32',
        supplyType: 'INTER_STATE',
        taxClassification: 'TAXABLE',
        hsnCode: '0902',
        isRcm: false,
        taxableValue: 60000,
        cgst: 0,
        sgst: 0,
        igst: 3000,
        cess: 0,
        totalValue: 63000,
        ruleVersionUsed: 'GST-RATE-0902 v1',
        irnStatus: 'PENDING',
        status: 'POSTED',
      },
      {
        id: 'gtx-3',
        docNumber: 'EXP-TN-2627-0012',
        docType: 'SALES_INVOICE',
        direction: 'OUTWARD',
        supplyDate: '2026-11-15',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Lanka Spice Imports Ltd',
        placeOfSupplyCode: '96',
        supplyType: 'EXPORT_WOPAY',
        taxClassification: 'ZERO_RATED',
        hsnCode: '0902',
        isRcm: false,
        taxableValue: 120000,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        totalValue: 120000,
        ruleVersionUsed: 'Export LUT (0%)',
        shippingBillNo: 'SB-992014',
        portCode: 'INMAA1',
        irnStatus: 'GENERATED',
        status: 'POSTED',
      },
      {
        id: 'gtx-4',
        docNumber: 'CN-TN-2627-0004',
        docType: 'CREDIT_NOTE',
        direction: 'OUTWARD',
        supplyDate: '2026-11-18',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Coromandel Supermart',
        partyGstin: '33AAACC1234A1Z1',
        placeOfSupplyCode: '33',
        supplyType: 'INTRA_STATE',
        taxClassification: 'TAXABLE',
        hsnCode: '3305',
        isRcm: false,
        taxableValue: -10000,
        cgst: -900,
        sgst: -900,
        igst: 0,
        cess: 0,
        totalValue: -11800,
        ruleVersionUsed: 'GST-RATE-3305 v1',
        linkedDocNumber: 'INV-TN-2627-0101',
        reasonCode: '01-Sales Return',
        irnStatus: 'GENERATED',
        status: 'POSTED',
      },
      {
        id: 'gtx-5',
        docNumber: 'PUR-TN-2627-0401',
        docType: 'PURCHASE_BILL',
        direction: 'INWARD',
        supplyDate: '2026-11-05',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Deccan Personal Care',
        partyGstin: '29AAACD4444D1Z4',
        placeOfSupplyCode: '33',
        supplyType: 'INTER_STATE',
        taxClassification: 'TAXABLE',
        hsnCode: '3305',
        isRcm: false,
        taxableValue: 50000,
        cgst: 0,
        sgst: 0,
        igst: 9000,
        cess: 0,
        totalValue: 59000,
        ruleVersionUsed: 'GST-RATE-3305 v1',
        itcStatus: 'ELIGIBLE',
        gstr2bStatus: 'MATCHED',
        status: 'POSTED',
      },
      {
        id: 'gtx-6',
        docNumber: 'RCM-TN-2627-0009',
        docType: 'RCM_SELF_INVOICE',
        direction: 'INWARD',
        supplyDate: '2026-11-10',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Sri Murugan Transport (GTA)',
        placeOfSupplyCode: '33',
        supplyType: 'INTRA_STATE',
        taxClassification: 'TAXABLE',
        hsnCode: '9965',
        isRcm: true,
        taxableValue: 18000,
        cgst: 450,
        sgst: 450,
        igst: 0,
        cess: 0,
        totalValue: 18900,
        ruleVersionUsed: 'GST-RCM-GTA v1',
        itcStatus: 'ELIGIBLE',
        gstr2bStatus: 'MATCHED',
        status: 'POSTED',
      },
      {
        id: 'gtx-7',
        docNumber: 'PUR-TN-2627-0408',
        docType: 'PURCHASE_BILL',
        direction: 'INWARD',
        supplyDate: '2026-11-19',
        financialYear: '2026-27',
        gstinId: 'gstin-tn',
        branchName: 'Chennai HQ',
        partyName: 'Nilgiri Tea & Beverages',
        partyGstin: '33AAACN2222B1Z2',
        placeOfSupplyCode: '33',
        supplyType: 'INTRA_STATE',
        taxClassification: 'TAXABLE',
        hsnCode: '0902',
        isRcm: false,
        taxableValue: 24000,
        cgst: 600,
        sgst: 600,
        igst: 0,
        cess: 0,
        totalValue: 25200,
        ruleVersionUsed: 'GST-RATE-0902 v1',
        itcStatus: 'PENDING',
        gstr2bStatus: 'MISSING_IN_2B',
        status: 'POSTED',
      },
    ],
    returnPeriods: [
      { id: 'rp-1', gstinId: 'gstin-tn', period: '2026-11', gstr1Status: 'DRAFT', gstr3bStatus: 'DRAFT', isLocked: false },
      { id: 'rp-2', gstinId: 'gstin-tn', period: '2026-10', gstr1Status: 'FILED', gstr3bStatus: 'FILED', isLocked: true, filedAt: '2026-11-11' },
      { id: 'rp-3', gstinId: 'gstin-ka', period: '2026-11', gstr1Status: 'DRAFT', gstr3bStatus: 'DRAFT', isLocked: false },
    ],
    integrationConfig: {
      gspProvider: 'ClearTax GSP',
      mode: 'SANDBOX',
      clientIdMasked: 'ct_live_••••892a',
      credentialsEncrypted: true,
    },
    integrationLogs: [
      {
        id: 'ilog-1',
        provider: 'ClearTax GSP',
        mode: 'SANDBOX',
        requestType: 'IRN_GENERATE',
        documentNumber: 'INV-TN-2627-0101',
        status: 'SUCCESS',
        responseCode: '200 OK',
        message: 'IRN & Signed QR generated via authorized GSP adapter.',
        timestamp: '2026-11-08 14:22:10',
      },
      {
        id: 'ilog-2',
        provider: 'ClearTax GSP',
        mode: 'SANDBOX',
        requestType: 'EWB_GENERATE',
        documentNumber: 'INV-TN-2627-0101',
        status: 'SUCCESS',
        responseCode: '200 OK',
        message: 'E-Way Bill 331008945120 generated (Part A + Part B).',
        timestamp: '2026-11-08 14:23:05',
      },
    ],
    auditLogs: [
      {
        id: 'aud-1',
        entityType: 'VersionedRule',
        entityId: 'GST-RATE-3305 v1',
        action: 'APPROVED_AND_ACTIVATED',
        actor: 'CA Reviewer',
        timestamp: '2026-04-01 10:00',
        newValue: '18% GST effective 2024-04-01',
      },
      {
        id: 'aud-2',
        entityType: 'GstTransaction',
        entityId: 'CN-TN-2627-0004',
        action: 'POSTED_CREDIT_NOTE',
        actor: 'Accountant',
        timestamp: '2026-11-18 11:30',
        newValue: 'Linked to INV-TN-2627-0101 (-₹11,800)',
      },
    ],
  };
}

let memoryState: GstModuleState | null = null;

function loadState(): GstModuleState {
  if (typeof window === 'undefined') {
    if (!memoryState) memoryState = createSeedState();
    return memoryState;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = createSeedState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    return JSON.parse(raw) as GstModuleState;
  } catch {
    return createSeedState();
  }
}

function saveState(state: GstModuleState): GstModuleState {
  if (typeof window === 'undefined') {
    memoryState = state;
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
  return state;
}

export const gstService = {
  getState(): GstModuleState {
    return loadState();
  },

  resetToSeed(): GstModuleState {
    return saveState(createSeedState());
  },

  addGstin(input: Omit<GstinRegistration, 'id'>): GstinRegistration {
    const check = validateGstin(input.gstin);
    if (!check.valid) throw new Error(check.error);
    const state = loadState();
    if (state.gstins.some((g) => g.gstin === input.gstin.trim().toUpperCase())) {
      throw new Error('This GSTIN is already registered.');
    }
    const created: GstinRegistration = {
      ...input,
      id: `gstin-${Date.now()}`,
      gstin: input.gstin.trim().toUpperCase(),
      stateCode: check.stateCode || input.stateCode,
    };
    state.gstins.push(created);
    state.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'GstinRegistration',
      entityId: created.gstin,
      action: 'CREATED',
      actor: 'GST Admin',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `${created.tradeName} (${created.registrationType})`,
    });
    saveState(state);
    return created;
  },

  createRuleDraft(input: Omit<VersionedRule, 'id' | 'version' | 'status' | 'createdAt'>): VersionedRule {
    const state = loadState();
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
    state.rules.unshift(created);
    state.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'VersionedRule',
      entityId: `${created.ruleCode} v${created.version}`,
      action: 'SUBMITTED_FOR_APPROVAL',
      actor: input.createdBy,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `Effective ${created.effectiveFrom}`,
    });
    saveState(state);
    return created;
  },

  approveRule(ruleId: string, approver: string): VersionedRule {
    const state = loadState();
    const rule = state.rules.find((r) => r.id === ruleId);
    if (!rule) throw new Error('Rule not found');
    if (rule.createdBy === approver) {
      throw new Error('Maker-checker violation: creator cannot approve their own rule.');
    }
    // Supersede older active versions of same ruleCode
    state.rules.forEach((r) => {
      if (r.ruleCode === rule.ruleCode && r.id !== rule.id && r.status === 'ACTIVE') {
        r.status = 'SUPERSEDED';
      }
    });
    rule.status = 'ACTIVE';
    rule.approvedBy = approver;
    state.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'VersionedRule',
      entityId: `${rule.ruleCode} v${rule.version}`,
      action: 'APPROVED_AND_ACTIVATED',
      actor: approver,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `Activated (${rule.notificationRef})`,
    });
    saveState(state);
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
    const state = loadState();
    const gstinReg = state.gstins.find((g) => g.id === input.gstinId);
    if (!gstinReg) throw new Error('GSTIN registration not found.');

    const period = input.supplyDate.slice(0, 7);
    const lockedPeriod = state.returnPeriods.find(
      (p) => p.gstinId === input.gstinId && p.period === period && p.isLocked,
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
      financialYear: '2026-27',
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

    state.transactions.unshift(record);
    state.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'GstTransaction',
      entityId: record.docNumber,
      action: `POSTED_${record.docType}`,
      actor: 'GST User',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: `${record.ruleVersionUsed} | Total ₹${record.totalValue}`,
    });
    saveState(state);
    return record;
  },

  update2bStatus(txId: string, gstr2bStatus: Gstr2bMatchStatus, itcStatus: ItcClassification) {
    const state = loadState();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found');
    const oldVal = `${tx.gstr2bStatus}/${tx.itcStatus}`;
    tx.gstr2bStatus = gstr2bStatus;
    tx.itcStatus = itcStatus;
    state.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'Gstr2bReconciliation',
      entityId: tx.docNumber,
      action: 'UPDATED_2B_RESOLUTION',
      actor: 'Tax Reviewer',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      oldValue: oldVal,
      newValue: `${gstr2bStatus}/${itcStatus}`,
    });
    saveState(state);
  },

  generateIrn(txId: string): GstTransactionRecord {
    const state = loadState();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found');
    const gstinReg = state.gstins.find((g) => g.id === tx.gstinId)!;
    const elig = checkFeatureEligibility({
      gstinReg,
      feature: 'E_INVOICE',
      rules: state.rules,
      asOfDate: tx.supplyDate,
    });
    if (!elig.eligible) throw new Error(elig.reason);

    tx.irn = `irn${Date.now().toString(16)}${tx.docNumber.replace(/[^A-Z0-9]/gi, '').toLowerCase()}`;
    tx.irnStatus = 'GENERATED';
    state.integrationLogs.unshift({
      id: `ilog-${Date.now()}`,
      provider: state.integrationConfig.gspProvider,
      mode: state.integrationConfig.mode,
      requestType: 'IRN_GENERATE',
      documentNumber: tx.docNumber,
      status: 'SUCCESS',
      responseCode: '200 OK',
      message: `IRN ${tx.irn.slice(0, 16)}... generated.`,
      timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });
    saveState(state);
    return tx;
  },

  generateEwayBill(txId: string): GstTransactionRecord {
    const state = loadState();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found');
    const gstinReg = state.gstins.find((g) => g.id === tx.gstinId)!;
    const elig = checkFeatureEligibility({
      gstinReg,
      feature: 'E_WAY_BILL',
      rules: state.rules,
      asOfDate: tx.supplyDate,
      documentValue: Math.abs(tx.totalValue),
    });
    if (!elig.eligible) throw new Error(elig.reason);

    tx.ewayBillNo = `${gstinReg.stateCode}${Math.floor(1000000000 + Math.random() * 8999999999)}`;
    state.integrationLogs.unshift({
      id: `ilog-${Date.now()}`,
      provider: state.integrationConfig.gspProvider,
      mode: state.integrationConfig.mode,
      requestType: 'EWB_GENERATE',
      documentNumber: tx.docNumber,
      status: 'SUCCESS',
      responseCode: '200 OK',
      message: `E-Way Bill ${tx.ewayBillNo} generated.`,
      timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });
    saveState(state);
    return tx;
  },

  finalizeAndLockPeriod(periodId: string) {
    const state = loadState();
    const rp = state.returnPeriods.find((p) => p.id === periodId);
    if (!rp) throw new Error('Return period not found');
    rp.gstr1Status = 'FILED';
    rp.gstr3bStatus = 'FILED';
    rp.isLocked = true;
    rp.filedAt = new Date().toISOString().slice(0, 10);
    state.transactions.forEach((t) => {
      if (t.gstinId === rp.gstinId && t.supplyDate.startsWith(rp.period)) {
        t.status = 'LOCKED';
      }
    });
    state.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      entityType: 'GstReturnPeriod',
      entityId: `${rp.gstinId} (${rp.period})`,
      action: 'FILED_AND_LOCKED',
      actor: 'GST Approver',
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newValue: 'Period locked against edits',
    });
    saveState(state);
  },

  updateIntegrationMode(mode: 'SANDBOX' | 'PRODUCTION', provider: GstIntegrationConfig['gspProvider']) {
    const state = loadState();
    state.integrationConfig.mode = mode;
    state.integrationConfig.gspProvider = provider;
    saveState(state);
  },

  getLiabilitySummary(gstinId: string, period: string) {
    const state = loadState();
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
