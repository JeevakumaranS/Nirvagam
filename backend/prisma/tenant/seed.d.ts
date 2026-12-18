import { AccountGroup, BusinessType, IndustryType, PrismaClient as TenantPrismaClient } from '@prisma/tenant-client';
export declare const PERMISSION_RESOURCES: string[];
export declare const PERMISSION_ACTIONS: string[];
export declare const MODULE_FEATURE_PERMISSIONS: Record<string, {
    label: string;
    features: string[];
}>;
export declare const DEFAULT_SYSTEM_COA: Array<{
    code: string;
    name: string;
    group: AccountGroup;
    subGroup: string;
    systemKey: string;
    isCash: boolean;
    isBank: boolean;
}>;
export declare const DEFAULT_TAX_RATES: {
    name: string;
    rate: number;
    cgst: number;
    sgst: number;
    igst: number;
    isDefault: boolean;
}[];
export declare const DEFAULT_UNITS: {
    name: string;
    symbol: string;
    quantityType: string;
    decimalPlaces: number;
    isDefault: boolean;
    showInQuickSelect: boolean;
}[];
export declare const DEFAULT_DOCUMENT_SERIES: {
    documentType: string;
    prefix: string;
}[];
export declare const DEFAULT_ADDITIONAL_CHARGES: string[];
export interface TenantSeedBranchInput {
    code: string;
    name: string;
    isHeadOffice: boolean;
    gstin?: string | null;
    pan?: string | null;
    email?: string | null;
    addressLine1: string;
    addressLine2?: string | null;
    city: string;
    district?: string | null;
    state: string;
    stateCode: string;
    pincode: string;
}
export interface TenantSeedInput {
    tenantId: string;
    legalName: string;
    tradeName: string;
    businessType: BusinessType;
    industry: IndustryType;
    cin?: string | null;
    pan?: string | null;
    gstin?: string | null;
    logoUrl?: string | null;
    digitalSignatureUrl?: string | null;
    currency?: string;
    addressLine1: string;
    addressLine2?: string | null;
    city: string;
    district?: string | null;
    state: string;
    stateCode: string;
    jurisdiction?: string | null;
    pincode: string;
    invoicePrefix?: string;
    enabledModules?: unknown[];
    taxSettings?: Record<string, unknown>;
    branches: TenantSeedBranchInput[];
    ownerEmail: string;
    ownerPasswordHash: string;
    ownerFirstName: string;
    ownerLastName: string;
    requirePasswordChange?: boolean;
}
export interface TenantSeedResult {
    businessId: string;
    defaultBranchId: string;
    ownerUserId: string;
    rolesSeeded: number;
    permissionsSeeded: number;
    coaAccountsSeeded: number;
}
export declare function seedTenantData(prisma: TenantPrismaClient, input: TenantSeedInput): Promise<TenantSeedResult>;
