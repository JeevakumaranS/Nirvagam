import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';
export const ANY_PERMISSIONS_KEY = 'any_permissions';
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
export const RequireAnyPermissions = (...permissions: string[]) =>
  SetMetadata(ANY_PERMISSIONS_KEY, permissions);

export const POS_PERMISSIONS_KEY = 'pos_permissions';
export const RequirePosPermissions = (...permissions: string[]) =>
  SetMetadata(POS_PERMISSIONS_KEY, permissions);

export const ACCOUNTING_PERMISSIONS_KEY = 'accounting_permissions';
export const RequireAccountingPermissions = (...permissions: string[]) =>
  SetMetadata(ACCOUNTING_PERMISSIONS_KEY, permissions);

export const INVENTORY_PERMISSIONS_KEY = 'inventory_permissions';
export const RequireInventoryPermissions = (...permissions: string[]) =>
  SetMetadata(INVENTORY_PERMISSIONS_KEY, permissions);

export const SALES_PERMISSIONS_KEY = 'sales_permissions';
export const RequireSalesPermissions = (...permissions: string[]) =>
  SetMetadata(SALES_PERMISSIONS_KEY, permissions);

export const PARTNERS_PERMISSIONS_KEY = 'partners_permissions';
export const RequirePartnersPermissions = (...permissions: string[]) =>
  SetMetadata(PARTNERS_PERMISSIONS_KEY, permissions);

export const PURCHASES_PERMISSIONS_KEY = 'purchases_permissions';
export const RequirePurchasesPermissions = (...permissions: string[]) =>
  SetMetadata(PURCHASES_PERMISSIONS_KEY, permissions);

export const SETTINGS_PERMISSIONS_KEY = 'settings_permissions';
export const RequireSettingsPermissions = (...permissions: string[]) =>
  SetMetadata(SETTINGS_PERMISSIONS_KEY, permissions);

export const TEAM_PERMISSIONS_KEY = 'team_permissions';
export const RequireTeamPermissions = (...permissions: string[]) =>
  SetMetadata(TEAM_PERMISSIONS_KEY, permissions);

export const BUSINESS_PROFILE_PERMISSIONS_KEY = 'business_profile_permissions';
export const RequireBusinessProfilePermissions = (...permissions: string[]) =>
  SetMetadata(BUSINESS_PROFILE_PERMISSIONS_KEY, permissions);

export const ROLE_ACCESS_PERMISSIONS_KEY = 'role_access_permissions';
export const RequireRoleAccessPermissions = (...permissions: string[]) =>
  SetMetadata(ROLE_ACCESS_PERMISSIONS_KEY, permissions);
