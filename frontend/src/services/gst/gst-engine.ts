import {
  GstRegistrationType,
  GstTransactionRecord,
  GstinRegistration,
  SupplyType,
  TaxClassification,
  VersionedRule,
} from './types';

const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function validateGstin(gstin: string): { valid: boolean; error?: string; stateCode?: string } {
  const clean = gstin.trim().toUpperCase();
  if (!clean) return { valid: false, error: 'GSTIN is required.' };
  if (!GSTIN_REGEX.test(clean)) {
    return { valid: false, error: 'Invalid GSTIN format (expected 15-character alphanumeric).' };
  }

  // Mod-36 checksum validation
  let factor = 2;
  let sum = 0;
  for (let i = 13; i >= 0; i--) {
    const codePoint = GSTIN_CHARSET.indexOf(clean[i]);
    if (codePoint === -1) return { valid: false, error: 'Invalid character in GSTIN.' };
    const addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    const quotient = Math.floor(addend / 36);
    const remainder = addend % 36;
    sum += quotient + remainder;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  const expectedChar = GSTIN_CHARSET[checkCodePoint];
  if (clean[14] !== expectedChar) {
    return {
      valid: false,
      error: `GSTIN checksum mismatch (expected check digit "${expectedChar}", got "${clean[14]}").`,
    };
  }
  return { valid: true, stateCode: clean.slice(0, 2) };
}

export function resolveActiveRule(
  rules: VersionedRule[],
  ruleType: VersionedRule['ruleType'],
  supplyDate: string,
  predicate?: (r: VersionedRule) => boolean,
): VersionedRule | undefined {
  return rules
    .filter(
      (r) =>
        r.status === 'ACTIVE' &&
        r.ruleType === ruleType &&
        r.effectiveFrom <= supplyDate &&
        (!r.effectiveTo || supplyDate <= r.effectiveTo) &&
        (!predicate || predicate(r)),
    )
    .sort((a, b) => b.version - a.version || b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
}

export function checkFeatureEligibility(params: {
  gstinReg: GstinRegistration;
  feature: 'E_INVOICE' | 'E_WAY_BILL' | 'INTER_STATE_TAXABLE' | 'INPUT_TAX_CREDIT' | 'EXPORT_LUT';
  rules: VersionedRule[];
  asOfDate: string;
  documentValue?: number;
}): { eligible: boolean; reason: string } {
  const { gstinReg, feature, rules, asOfDate, documentValue = 0 } = params;
  if (gstinReg.status !== 'ACTIVE') {
    return { eligible: false, reason: `GSTIN ${gstinReg.gstin} is ${gstinReg.status}.` };
  }

  const regType: GstRegistrationType = gstinReg.registrationType;

  if (feature === 'INPUT_TAX_CREDIT' && regType === 'COMPOSITION') {
    return { eligible: false, reason: 'Composition dealers are ineligible to claim Input Tax Credit.' };
  }
  if (feature === 'INTER_STATE_TAXABLE' && regType === 'COMPOSITION') {
    return { eligible: false, reason: 'Composition dealers cannot make inter-state taxable supplies.' };
  }
  if (feature === 'EXPORT_LUT' && !gstinReg.lutNumber) {
    return { eligible: false, reason: 'No active LUT/Bond number configured on this GSTIN.' };
  }
  if (feature === 'E_INVOICE') {
    if (!gstinReg.eInvoiceEnabled) {
      return { eligible: false, reason: 'E-Invoicing is not enabled for this GSTIN.' };
    }
    const rule = resolveActiveRule(rules, 'E_INVOICE_ELIGIBILITY', asOfDate);
    const threshold = rule?.thresholdAmount ?? Number.MAX_SAFE_INTEGER;
    if (gstinReg.annualTurnover < threshold) {
      return {
        eligible: false,
        reason: `Annual turnover below configured E-Invoice rule threshold (${rule?.ruleCode || 'N/A'}).`,
      };
    }
    return { eligible: true, reason: `Eligible under rule ${rule?.ruleCode} v${rule?.version}.` };
  }

  if (feature === 'E_WAY_BILL') {
    if (!gstinReg.eWayBillEnabled) {
      return { eligible: false, reason: 'E-Way Bill is not enabled for this GSTIN.' };
    }
    const rule = resolveActiveRule(rules, 'E_WAY_BILL_ELIGIBILITY', asOfDate);
    const threshold = rule?.thresholdAmount ?? Number.MAX_SAFE_INTEGER;
    if (documentValue < threshold) {
      return {
        eligible: false,
        reason: `Consignment value below configured E-Way Bill threshold (${rule?.ruleCode || 'N/A'}).`,
      };
    }
    return { eligible: true, reason: `Eligible under rule ${rule?.ruleCode} v${rule?.version}.` };
  }

  return { eligible: true, reason: 'Eligible' };
}

export function determineGstTax(params: {
  gstinReg: GstinRegistration;
  placeOfSupplyCode: string;
  supplyType: SupplyType;
  taxClassification: TaxClassification;
  hsnCode: string;
  taxableValue: number;
  supplyDate: string;
  isRcm: boolean;
  rules: VersionedRule[];
}): {
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  totalTax: number;
  totalValue: number;
  appliedRuleLabel: string;
  warnings: string[];
} {
  const warnings: string[] = [];
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  if (params.taxClassification !== 'TAXABLE' && params.taxClassification !== 'ZERO_RATED') {
    return {
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0,
      totalValue: round2(params.taxableValue),
      appliedRuleLabel: `${params.taxClassification} (0%)`,
      warnings,
    };
  }

  if (params.supplyType === 'EXPORT_WOPAY') {
    return {
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      totalTax: 0,
      totalValue: round2(params.taxableValue),
      appliedRuleLabel: 'Zero-Rated Export under LUT (0%)',
      warnings,
    };
  }

  if (params.gstinReg.registrationType === 'COMPOSITION') {
    const compRule = resolveActiveRule(params.rules, 'COMPOSITION', params.supplyDate);
    const rate = compRule?.taxRatePercent ?? 0;
    if (params.supplyType === 'INTER_STATE') {
      warnings.push('Blocked: Composition dealer cannot make inter-state supply.');
    }
    const tax = round2((params.taxableValue * rate) / 100);
    return {
      cgst: round2(tax / 2),
      sgst: round2(tax / 2),
      igst: 0,
      cess: 0,
      totalTax: tax,
      totalValue: round2(params.taxableValue + tax),
      appliedRuleLabel: compRule ? `${compRule.ruleCode} v${compRule.version} (${rate}%)` : 'Composition Rule',
      warnings,
    };
  }

  const rateRule =
    resolveActiveRule(
      params.rules,
      'TAX_RATE',
      params.supplyDate,
      (r) => !r.hsnOrSacPattern || params.hsnCode.startsWith(r.hsnOrSacPattern),
    ) || resolveActiveRule(params.rules, 'TAX_RATE', params.supplyDate);

  const rate = rateRule?.taxRatePercent ?? 0;
  const cessRate = rateRule?.cessPercent ?? 0;
  const isInterState =
    params.supplyType === 'INTER_STATE' ||
    params.supplyType === 'SEZ' ||
    params.supplyType === 'EXPORT_WPAY' ||
    params.supplyType === 'IMPORT' ||
    params.placeOfSupplyCode !== params.gstinReg.stateCode;

  const totalGst = round2((params.taxableValue * rate) / 100);
  const cess = round2((params.taxableValue * cessRate) / 100);
  const cgst = isInterState ? 0 : round2(totalGst / 2);
  const sgst = isInterState ? 0 : round2(totalGst - cgst);
  const igst = isInterState ? totalGst : 0;

  return {
    cgst,
    sgst,
    igst,
    cess,
    totalTax: round2(totalGst + cess),
    totalValue: round2(params.taxableValue + totalGst + cess),
    appliedRuleLabel: rateRule
      ? `${rateRule.ruleCode} v${rateRule.version} (${rate}%${params.isRcm ? ' RCM' : ''})`
      : 'No active rate rule found',
    warnings,
  };
}

export interface PreFilingIssue {
  id: string;
  severity: 'ERROR' | 'WARNING';
  docNumber: string;
  message: string;
}

export function runPreFilingValidation(params: {
  gstinReg: GstinRegistration;
  transactions: GstTransactionRecord[];
  rules: VersionedRule[];
}): PreFilingIssue[] {
  const issues: PreFilingIssue[] = [];
  const seenDocs = new Set<string>();

  for (const tx of params.transactions) {
    const dupKey = `${tx.gstinId}:${tx.financialYear}:${tx.docNumber}`;
    if (seenDocs.has(dupKey)) {
      issues.push({
        id: `dup-${tx.id}`,
        severity: 'ERROR',
        docNumber: tx.docNumber,
        message: 'Duplicate document number in same GSTIN and financial year.',
      });
    }
    seenDocs.add(dupKey);

    if (tx.partyGstin) {
      const check = validateGstin(tx.partyGstin);
      if (!check.valid) {
        issues.push({
          id: `gstin-${tx.id}`,
          severity: 'ERROR',
          docNumber: tx.docNumber,
          message: `Party GSTIN invalid: ${check.error}`,
        });
      }
    }

    const hsnRule = resolveActiveRule(params.rules, 'HSN_LENGTH', tx.supplyDate);
    const minDigits = hsnRule?.minHsnDigits ?? 4;
    if (tx.taxClassification === 'TAXABLE' && tx.hsnCode.trim().length < minDigits) {
      issues.push({
        id: `hsn-${tx.id}`,
        severity: 'WARNING',
        docNumber: tx.docNumber,
        message: `HSN/SAC "${tx.hsnCode}" has fewer than ${minDigits} digits required by rule ${hsnRule?.ruleCode || 'HSN'}.`,
      });
    }

    if (tx.direction === 'OUTWARD' && tx.partyGstin && tx.irnStatus === 'PENDING') {
      issues.push({
        id: `irn-${tx.id}`,
        severity: 'WARNING',
        docNumber: tx.docNumber,
        message: 'B2B invoice IRN not yet generated.',
      });
    }
  }

  return issues;
}
