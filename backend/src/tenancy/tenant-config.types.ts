export type TenantLifecycleStatus = 'active' | 'suspended' | 'disabled';

export interface TenantFeatureToggles {
  pos: boolean;
  sales: boolean;
  purchases: boolean;
  inventory: boolean;
  accounting: boolean;
  gst: boolean;
  reports: boolean;
}

export interface TenantConfig {
  planTier: 'STARTER' | 'BUSINESS' | 'PROFESSIONAL' | 'ENTERPRISE';
  limits: {
    maxUsers: number;
    maxStorageMb: number;
    maxRecords: number;
    apiRateLimitPerMin: number;
  };
  featureToggles: TenantFeatureToggles;
  accessValidity: {
    startDate: string | null;
    expiryDate: string | null;
  };
  ipAllowlist: string[];
  sessionTimeoutMinutes: number;
}

export const DEFAULT_TENANT_CONFIG: TenantConfig = {
  planTier: 'BUSINESS',
  limits: {
    maxUsers: 25,
    maxStorageMb: 5120,
    maxRecords: 100000,
    apiRateLimitPerMin: 120,
  },
  featureToggles: {
    pos: true,
    sales: true,
    purchases: true,
    inventory: true,
    accounting: true,
    gst: true,
    reports: true,
  },
  accessValidity: {
    startDate: null,
    expiryDate: null,
  },
  ipAllowlist: [],
  sessionTimeoutMinutes: 480,
};

export function mergeTenantConfig(raw?: Partial<TenantConfig> | null): TenantConfig {
  const src = raw || {};
  return {
    planTier: src.planTier || DEFAULT_TENANT_CONFIG.planTier,
    limits: {
      maxUsers: Number(src.limits?.maxUsers ?? DEFAULT_TENANT_CONFIG.limits.maxUsers),
      maxStorageMb: Number(src.limits?.maxStorageMb ?? DEFAULT_TENANT_CONFIG.limits.maxStorageMb),
      maxRecords: Number(src.limits?.maxRecords ?? DEFAULT_TENANT_CONFIG.limits.maxRecords),
      apiRateLimitPerMin: Number(
        src.limits?.apiRateLimitPerMin ?? DEFAULT_TENANT_CONFIG.limits.apiRateLimitPerMin,
      ),
    },
    featureToggles: {
      pos: src.featureToggles?.pos ?? true,
      sales: src.featureToggles?.sales ?? true,
      purchases: src.featureToggles?.purchases ?? true,
      inventory: src.featureToggles?.inventory ?? true,
      accounting: src.featureToggles?.accounting ?? true,
      gst: src.featureToggles?.gst ?? true,
      reports: src.featureToggles?.reports ?? true,
    },
    accessValidity: {
      startDate: src.accessValidity?.startDate || null,
      expiryDate: src.accessValidity?.expiryDate || null,
    },
    ipAllowlist: Array.isArray(src.ipAllowlist) ? src.ipAllowlist : [],
    sessionTimeoutMinutes: Number(
      src.sessionTimeoutMinutes ?? DEFAULT_TENANT_CONFIG.sessionTimeoutMinutes,
    ),
  };
}
