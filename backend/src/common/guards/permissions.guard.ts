import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ANY_PERMISSIONS_KEY,
  PERMISSIONS_KEY,
  POS_PERMISSIONS_KEY,
  ACCOUNTING_PERMISSIONS_KEY,
  INVENTORY_PERMISSIONS_KEY,
  SALES_PERMISSIONS_KEY,
  PARTNERS_PERMISSIONS_KEY,
  PURCHASES_PERMISSIONS_KEY,
  SETTINGS_PERMISSIONS_KEY,
  TEAM_PERMISSIONS_KEY,
  BUSINESS_PROFILE_PERMISSIONS_KEY,
  ROLE_ACCESS_PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import { AuthUser, UserRoleName } from '@nirvagam/shared';

const POS_FEATURE_ACTIONS = new Set([
  'access_terminal', 'checkout', 'hold_bill', 'customer_create', 'barcode_scan',
  'print_receipt', 'sales_history', 'process_return', 'manage_shift', 'manage_settings',
]);
const ACCOUNTING_FEATURE_ACTIONS = new Set([
  'access_accounting', 'export_print', 'account_create', 'financial_year_create',
  'opening_balance_manage',
  'entry_create', 'payables_pay', 'entry_edit', 'entry_delete', 'entry_reverse',
  'entry_approve',
]);
const INVENTORY_FEATURE_ACTIONS = new Set([
  'access_inventory', 'product_create', 'product_edit', 'product_delete',
  'stock_adjust', 'stock_transfer', 'stock_import_export',
]);
const SALES_FEATURE_ACTIONS = new Set([
  'access_sales_billing', 'document_create', 'document_edit', 'document_cancel',
  'payment_record', 'adjustment_process', 'print_export',
]);
const PARTNERS_FEATURE_ACTIONS = new Set([
  'access_customers_vendors', 'customers', 'vendors', 'edit', 'delete',
]);
const PURCHASES_FEATURE_ACTIONS = new Set([
  'access_purchases', 'direct_purchase_invoice', 'purchase_request', 'purchase_order',
  'goods_received', 'purchase_invoice', 'print_export', 'edit', 'cancel', 'reverse',
]);
const SETTINGS_FEATURE_ACTIONS = new Set([
  'access_settings', 'measurement_units',
  'additional_charges', 'invoice_templates',
]);
const TEAM_FEATURE_ACTIONS = new Set([
  'access_team_members', 'member_create', 'member_edit', 'member_delete',
]);
const BUSINESS_PROFILE_FEATURE_ACTIONS = new Set([
  'access_business_profile', 'profile_edit', 'branch_create', 'branch_edit',
]);
const ROLE_ACCESS_FEATURE_ACTIONS = new Set([
  'access_roles', 'role_create', 'role_edit', 'permission_manage', 'role_delete',
]);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyRequiredPermissions = this.reflector.getAllAndOverride<string[]>(
      ANY_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const declaredPosPermissions = this.reflector.getAllAndOverride<string[]>(POS_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const posPermissions = declaredPosPermissions?.filter((permission) => POS_FEATURE_ACTIONS.has(permission));
    const accountingPermissions = (this.reflector.getAllAndOverride<string[]>(ACCOUNTING_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => ACCOUNTING_FEATURE_ACTIONS.has(permission));
    const inventoryPermissions = (this.reflector.getAllAndOverride<string[]>(INVENTORY_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => INVENTORY_FEATURE_ACTIONS.has(permission));
    const salesPermissions = (this.reflector.getAllAndOverride<string[]>(SALES_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => SALES_FEATURE_ACTIONS.has(permission));
    const partnersPermissions = (this.reflector.getAllAndOverride<string[]>(PARTNERS_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => PARTNERS_FEATURE_ACTIONS.has(permission));
    const purchasesPermissions = (this.reflector.getAllAndOverride<string[]>(PURCHASES_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => PURCHASES_FEATURE_ACTIONS.has(permission));
    const settingsPermissions = (this.reflector.getAllAndOverride<string[]>(SETTINGS_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => SETTINGS_FEATURE_ACTIONS.has(permission));
    const teamPermissions = (this.reflector.getAllAndOverride<string[]>(TEAM_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => TEAM_FEATURE_ACTIONS.has(permission));
    const businessProfilePermissions = (this.reflector.getAllAndOverride<string[]>(BUSINESS_PROFILE_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => BUSINESS_PROFILE_FEATURE_ACTIONS.has(permission));
    const roleAccessPermissions = (this.reflector.getAllAndOverride<string[]>(ROLE_ACCESS_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) || []).filter((permission) => ROLE_ACCESS_FEATURE_ACTIONS.has(permission));

    if (
      (!requiredPermissions || requiredPermissions.length === 0) &&
      (!anyRequiredPermissions || anyRequiredPermissions.length === 0) &&
      (!posPermissions || posPermissions.length === 0) &&
      accountingPermissions.length === 0 &&
      inventoryPermissions.length === 0 &&
      salesPermissions.length === 0
      && partnersPermissions.length === 0
      && purchasesPermissions.length === 0
      && settingsPermissions.length === 0
      && teamPermissions.length === 0
      && businessProfilePermissions.length === 0
      && roleAccessPermissions.length === 0
    ) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<{ user: AuthUser }>();

    if (!user) {
      throw new ForbiddenException('User context missing');
    }

    if (user.roles.includes(UserRoleName.SUPER_ADMIN) ||
      ((Boolean(posPermissions?.length) || Boolean(accountingPermissions.length) || Boolean(inventoryPermissions.length) || Boolean(salesPermissions.length) || Boolean(partnersPermissions.length) || Boolean(purchasesPermissions.length) || Boolean(settingsPermissions.length) || Boolean(teamPermissions.length) || Boolean(businessProfilePermissions.length) || Boolean(roleAccessPermissions.length)) && user.roles.includes(UserRoleName.BUSINESS_OWNER))) {
      return true;
    }

    const userPermissions = user.permissions || [];
    const hasSalesModuleAccess = userPermissions.includes('sales:access_sales_billing');
    const hasInventoryModuleAccess = userPermissions.includes('inventory:access_inventory');
    const hasPurchasesModuleAccess = userPermissions.includes('purchases:access_purchases');
    const settingsPermissionFallback: Record<string, string> = {
    };
    const accountingPermissionFallback: Record<string, string> = {
      'accounting:view': 'accounting:access_accounting',
      'accounting:create': 'accounting:entry_create',
      'accounting:edit': 'accounting:entry_edit',
      'accounting:approve': 'accounting:entry_approve',
      'accounting:delete': 'accounting:entry_delete',
      'accounting:cancel': 'accounting:entry_reverse',
      'accounting:export': 'accounting:export_print',
      'accounting:print': 'accounting:export_print',
    };
    const purchasesPermissionFallback: Record<string, string> = {
      'purchase_settings:view': 'purchases:access_purchases',
      'purchase_settings:edit': 'purchases:edit',
      'purchase_request:view': 'purchases:access_purchases',
      'purchase_request:create': 'purchases:purchase_request',
      'purchase_request:edit': 'purchases:edit',
      'purchase_request:cancel': 'purchases:cancel',
      'purchase_order:view': 'purchases:access_purchases',
      'purchase_order:create': 'purchases:purchase_order',
      'purchase_order:edit': 'purchases:edit',
      'purchase_order:cancel': 'purchases:cancel',
      'grn:view': 'purchases:access_purchases',
      'grn:create': 'purchases:goods_received',
      'grn:edit': 'purchases:edit',
      'grn:post': 'purchases:goods_received',
      'grn:cancel': 'purchases:cancel',
      'purchase_invoice:view': 'purchases:access_purchases',
      'purchase_invoice:create': 'purchases:purchase_invoice',
      'purchase_invoice:edit': 'purchases:edit',
      'purchase_invoice:post': 'purchases:purchase_invoice',
      'purchase_invoice:cancel': 'purchases:cancel',
      'purchase_invoice:print': 'purchases:print_export',
      'purchase_payment:create': 'purchases:purchase_invoice',
      'purchase_attachment:view': 'purchases:access_purchases',
      'purchase_attachment:create': 'purchases:edit',
      'purchase_attachment:delete': 'purchases:edit',
    };
    const hasPermission = (permission: string) =>
      userPermissions.includes(permission) ||
      (permission === 'customer:view' && (hasSalesModuleAccess || hasPurchasesModuleAccess)) ||
      (permission === 'product:view' && (hasSalesModuleAccess || hasInventoryModuleAccess || hasPurchasesModuleAccess)) ||
      (accountingPermissionFallback[permission] !== undefined &&
        userPermissions.includes(accountingPermissionFallback[permission])) ||
      (purchasesPermissionFallback[permission] !== undefined &&
        userPermissions.includes(purchasesPermissionFallback[permission])) ||
      (settingsPermissionFallback[permission] !== undefined &&
        userPermissions.includes(settingsPermissionFallback[permission])) ||
      (permission === 'business:view' && userPermissions.includes('settings:invoice_templates'));
    const hasAllPermissions =
      !requiredPermissions ||
      requiredPermissions.every((perm) => hasPermission(perm));
    const hasAnyPermission =
      !anyRequiredPermissions ||
      anyRequiredPermissions.length === 0 ||
      anyRequiredPermissions.some((perm) => hasPermission(perm));
    const hasPosPermissions =
      !posPermissions || posPermissions.length === 0 ||
      ['pos:access_terminal', ...posPermissions.map((permission) => `pos:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasAccountingPermissions =
      accountingPermissions.length === 0 ||
      ['accounting:access_accounting', ...accountingPermissions.map((permission) => `accounting:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasInventoryPermissions =
      inventoryPermissions.length === 0 ||
      (inventoryPermissions.length === 1 && inventoryPermissions[0] === 'access_inventory' && (hasSalesModuleAccess || hasPurchasesModuleAccess)) ||
      ['inventory:access_inventory', ...inventoryPermissions.map((permission) => `inventory:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasSalesPermissions =
      salesPermissions.length === 0 ||
      ['sales:access_sales_billing', ...salesPermissions.map((permission) => `sales:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasPartnersPermissions =
      partnersPermissions.length === 0 ||
      (partnersPermissions.length === 1 && partnersPermissions[0] === 'customers' && (hasSalesModuleAccess || hasPurchasesModuleAccess)) ||
      (partnersPermissions.length === 1 && partnersPermissions[0] === 'vendors' && hasPurchasesModuleAccess) ||
      (partnersPermissions.length === 1 && partnersPermissions[0] === 'access_customers_vendors' && (hasSalesModuleAccess || hasPurchasesModuleAccess)) ||
      ['partners:access_customers_vendors', ...partnersPermissions.map((permission) => `partners:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasPurchasesPermissions =
      purchasesPermissions.length === 0 ||
      ['purchases:access_purchases', ...purchasesPermissions.map((permission) => `purchases:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasSettingsPermissions =
      settingsPermissions.length === 0 ||
      ['settings:access_settings', ...settingsPermissions.map((permission) => `settings:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasTeamPermissions =
      teamPermissions.length === 0 ||
      ['team:access_team_members', ...teamPermissions.map((permission) => `team:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasBusinessProfilePermissions =
      businessProfilePermissions.length === 0 ||
      ['business_profile:access_business_profile', ...businessProfilePermissions.map((permission) => `business_profile:${permission}`)]
        .every((permission) => userPermissions.includes(permission));
    const hasRoleAccessPermissions =
      roleAccessPermissions.length === 0 ||
      ['roles_access:access_roles', ...roleAccessPermissions.map((permission) => `roles_access:${permission}`)]
        .every((permission) => userPermissions.includes(permission));

    if (!hasAllPermissions || !hasAnyPermission || !hasPosPermissions || !hasAccountingPermissions || !hasInventoryPermissions || !hasSalesPermissions || !hasPartnersPermissions || !hasPurchasesPermissions || !hasSettingsPermissions || !hasTeamPermissions || !hasBusinessProfilePermissions || !hasRoleAccessPermissions) {
      const missingPermissions = [
        ...(hasAllPermissions ? [] : requiredPermissions || []),
        ...(hasAnyPermission
          ? []
          : [`one of: ${anyRequiredPermissions?.join(', ') || ''}`]),
      ...(hasPosPermissions ? [] : ['POS terminal access and requested POS feature']),
      ...(hasAccountingPermissions ? [] : ['Accounting access and requested Accounting feature']),
      ...(hasInventoryPermissions ? [] : ['Inventory access and requested Inventory feature']),
      ...(hasSalesPermissions ? [] : ['Sales & Billing access and requested Sales feature']),
      ...(hasPartnersPermissions ? [] : ['Customers & Vendors access and requested feature']),
      ...(hasPurchasesPermissions ? [] : ['Purchases & GRN access and requested feature']),
      ...(hasSettingsPermissions ? [] : ['Settings access and requested feature']),
      ...(hasTeamPermissions ? [] : ['Team Members access and requested feature']),
      ...(hasBusinessProfilePermissions ? [] : ['Business Profile access and requested feature']),
      ...(hasRoleAccessPermissions ? [] : ['Roles & Access access and requested feature']),
      ];
      throw new ForbiddenException(
        `Missing required permissions: ${missingPermissions.join('; ')}`,
      );
    }

    return true;
  }
}
