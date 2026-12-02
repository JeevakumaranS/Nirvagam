export type GstRegistrationType =
  | 'REGULAR'
  | 'COMPOSITION'
  | 'SEZ'
  | 'CASUAL'
  | 'NON_RESIDENT'
  | 'ISD'
  | 'TDS_TCS'
  | 'UNREGISTERED';

export interface GstinRegistration {
  id: string;
  gstin: string;
  legalName: string;
  tradeName: string;
  stateCode: string;
  stateName: string;
  registrationType: GstRegistrationType;
  effectiveFrom: string;
  cancelledOn?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
  branchNames: string[];
  annualTurnover: number;
  eInvoiceEnabled: boolean;
  eWayBillEnabled: boolean;
  lutNumber?: string;
}

export interface HsnSacMaster {
  id: string;
  code: string;
  kind: 'HSN' | 'SAC';
  description: string;
  uom: string;
  effectiveFrom: string;
  effectiveTo?: string;
}

export type RuleType =
  | 'TAX_RATE'
  | 'EXEMPTION'
  | 'RCM'
  | 'COMPOSITION'
  | 'E_INVOICE_ELIGIBILITY'
  | 'E_WAY_BILL_ELIGIBILITY'
  | 'ITC_UTILIZATION'
  | 'HSN_LENGTH';

export type RuleStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'ACTIVE' | 'SUPERSEDED';

export interface VersionedRule {
  id: string;
  ruleCode: string;
  ruleType: RuleType;
  title: string;
  jurisdiction: string; // e.g. 'IN-ALL' or 'IN-33'
  hsnOrSacPattern?: string;
  conditionsSummary: string;
  taxRatePercent?: number;
  cessPercent?: number;
  thresholdAmount?: number;
  minHsnDigits?: number;
  isRcmApplicable?: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  version: number;
  status: RuleStatus;
  notificationRef: string;
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
}

export type SupplyType = 'INTRA_STATE' | 'INTER_STATE' | 'SEZ' | 'EXPORT_WPAY' | 'EXPORT_WOPAY' | 'IMPORT';
export type TaxClassification = 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST' | 'ZERO_RATED';
export type ItcClassification = 'ELIGIBLE' | 'INELIGIBLE' | 'BLOCKED' | 'REVERSED' | 'PENDING';
export type Gstr2bMatchStatus = 'MATCHED' | 'MISMATCH_VALUE' | 'MISSING_IN_2B' | 'EXTRA_IN_2B';

export interface GstTransactionRecord {
  id: string;
  docNumber: string;
  docType: 'SALES_INVOICE' | 'PURCHASE_BILL' | 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'RCM_SELF_INVOICE' | 'ADVANCE_RECEIPT';
  direction: 'OUTWARD' | 'INWARD';
  supplyDate: string;
  financialYear: string;
  gstinId: string;
  branchName: string;
  partyName: string;
  partyGstin?: string;
  placeOfSupplyCode: string;
  supplyType: SupplyType;
  taxClassification: TaxClassification;
  hsnCode: string;
  isRcm: boolean;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  totalValue: number;
  ruleVersionUsed: string;
  itcStatus?: ItcClassification;
  gstr2bStatus?: Gstr2bMatchStatus;
  linkedDocNumber?: string;
  reasonCode?: string;
  shippingBillNo?: string;
  portCode?: string;
  irn?: string;
  irnStatus?: 'NOT_APPLICABLE' | 'PENDING' | 'GENERATED' | 'CANCELLED';
  ewayBillNo?: string;
  status: 'POSTED' | 'LOCKED';
}

export interface GstReturnPeriod {
  id: string;
  gstinId: string;
  period: string; // YYYY-MM
  gstr1Status: 'DRAFT' | 'VALIDATED' | 'FILED';
  gstr3bStatus: 'DRAFT' | 'FINALIZED' | 'FILED';
  isLocked: boolean;
  filedAt?: string;
}

export interface IntegrationLog {
  id: string;
  provider: string;
  mode: 'SANDBOX' | 'PRODUCTION';
  requestType: 'IRN_GENERATE' | 'IRN_CANCEL' | 'EWB_GENERATE' | 'GSTR2B_FETCH' | 'GSTR1_UPLOAD';
  documentNumber: string;
  status: 'SUCCESS' | 'FAILED' | 'RETRY_QUEUED';
  responseCode: string;
  message: string;
  timestamp: string;
}

export interface GstAuditEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actor: string;
  timestamp: string;
  oldValue?: string;
  newValue?: string;
}

export interface GstIntegrationConfig {
  gspProvider: 'ClearTax GSP' | 'NIC Direct IRP' | 'Masters India GSP';
  mode: 'SANDBOX' | 'PRODUCTION';
  clientIdMasked: string;
  credentialsEncrypted: boolean;
}
