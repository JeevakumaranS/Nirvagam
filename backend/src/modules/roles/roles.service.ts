import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/tenant-client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantDatabaseService } from '../../tenancy/tenant-database.service';
import { TenantContextStorage } from '../../tenancy/tenant-context.storage';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { AccessChangeService } from '../../common/access/access-change.service';

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantDb: TenantDatabaseService,
    @Optional() private readonly accessChangeService?: AccessChangeService,
  ) {}

  async findAll(businessId?: string) {
    const tenantCtx = TenantContextStorage.tryGet();

    // 1. If running inside TenantContext: execute strictly inside the tenant schema
    if (tenantCtx) {
      return await this.tenantDb.withTenant(tenantCtx, async (tx) => {
        // Query tenant roles (SUPER_ADMIN lives exclusively in platform schema and is never listed)
        const roles = await tx.query<any>(
          `SELECT id, business_id as "businessId", name, description, is_system as "isSystem", created_at as "createdAt"
           FROM roles
           WHERE name != 'SUPER_ADMIN'
           ORDER BY is_system DESC, name ASC;`
        );

        // Fetch mapped permissions for each role
        for (const r of roles) {
          const perms = await tx.query<any>(
            `SELECT p.id, p.resource, p.action, p.description
             FROM role_permissions rp
             JOIN permissions p ON p.id = rp.permission_id
             WHERE rp.role_id = $1
             ORDER BY p.resource ASC, p.action ASC;`,
            [r.id]
          );

          r.rolePermissions = perms.map((p) => ({
            roleId: r.id,
            permissionId: p.id,
            permission: {
              id: p.id,
              resource: p.resource,
              action: p.action,
              description: p.description,
            },
          }));
        }

        return roles;
      });
    }

    // 2. Fallback for platform / public fallback (excluding SUPER_ADMIN from tenant listing)
    return this.prisma.role.findMany({
      where: {
        name: { not: 'SUPER_ADMIN' },
        OR: [
          { isSystem: true, businessId: null },
          ...(businessId ? [{ businessId }] : []),
        ],
      },
      include: {
        rolePermissions: {
          include: {
            permission: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async getAllPermissions() {
    const tenantCtx = TenantContextStorage.tryGet();

    if (tenantCtx) {
      return await this.tenantDb.withTenant(tenantCtx, async (tx) => {
        const permissions = await tx.query<any>(
          `WITH pos_features(resource, action, description) AS (
             VALUES
               ('pos', 'access_terminal', 'POS: access terminal'),
               ('pos', 'checkout', 'POS: complete checkout'),
               ('pos', 'hold_bill', 'POS: hold and recall bills'),
               ('pos', 'customer_create', 'POS: add customers'),
               ('pos', 'barcode_scan', 'POS: scan barcodes'),
               ('pos', 'print_receipt', 'POS: print receipts'),
               ('pos', 'sales_history', 'POS: view sales history'),
               ('pos', 'process_return', 'POS: process sales returns'),
               ('pos', 'manage_shift', 'POS: open and close shifts'),
               ('pos', 'manage_settings', 'POS: manage terminal settings')
           ), accounting_features(resource, action, description) AS (
             VALUES
                   ('accounting', 'access_accounting', 'Accounting: access accounting'),
               ('accounting', 'export_print', 'Accounting: export and print'),
               ('accounting', 'account_create', 'Accounting: create accounts'),
               ('accounting', 'financial_year_create', 'Accounting: create financial years'),
               ('accounting', 'opening_balance_manage', 'Accounting: manage opening balances'),
               ('accounting', 'entry_create', 'Accounting: create entries'),
               ('accounting', 'payables_pay', 'Accounting: pay supplier payables'),
               ('accounting', 'entry_edit', 'Accounting: edit entries'),
               ('accounting', 'entry_delete', 'Accounting: delete entries'),
               ('accounting', 'entry_reverse', 'Accounting: reverse entries'),
               ('accounting', 'entry_approve', 'Accounting: approve entries')
           ), inventory_features(resource, action, description) AS (
             VALUES
               ('inventory', 'access_inventory', 'Inventory: access inventory'),
               ('inventory', 'product_create', 'Inventory: create products'),
               ('inventory', 'product_edit', 'Inventory: edit products'),
               ('inventory', 'product_delete', 'Inventory: delete products'),
               ('inventory', 'stock_adjust', 'Inventory: stock movements'),
               ('inventory', 'stock_transfer', 'Inventory: transfer stock'),
               ('inventory', 'stock_import_export', 'Inventory: import and export stock')
           ), sales_features(resource, action, description) AS (
             VALUES
               ('sales', 'access_sales_billing', 'Sales & Billing: access sales'),
               ('sales', 'document_create', 'Sales & Billing: create documents'),
               ('sales', 'document_edit', 'Sales & Billing: edit documents'),
               ('sales', 'document_cancel', 'Sales & Billing: cancel documents'),
               ('sales', 'payment_record', 'Sales & Billing: record payments'),
               ('sales', 'adjustment_process', 'Sales & Billing: process returns and adjustments'),
               ('sales', 'print_export', 'Sales & Billing: print and export')
           ), partners_features(resource, action, description) AS (
             VALUES
               ('partners', 'access_customers_vendors', 'Customers & Vendors: access customers and vendors'),
               ('partners', 'customers', 'Customers & Vendors: customer creation'),
               ('partners', 'vendors', 'Customers & Vendors: supplier creation'),
               ('partners', 'edit', 'Customers & Vendors: edit'),
               ('partners', 'delete', 'Customers & Vendors: delete')
           ), purchases_features(resource, action, description) AS (
             VALUES
               ('purchases', 'access_purchases', 'Purchases & GRN: access purchases'),
               ('purchases', 'direct_purchase_invoice', 'Purchases & GRN: direct purchase invoice'),
               ('purchases', 'purchase_request', 'Purchases & GRN: purchase request'),
               ('purchases', 'purchase_order', 'Purchases & GRN: purchase orders'),
               ('purchases', 'goods_received', 'Purchases & GRN: goods received'),
               ('purchases', 'purchase_invoice', 'Purchases & GRN: purchase invoice'),
               ('purchases', 'print_export', 'Purchases & GRN: print and export'),
               ('purchases', 'edit', 'Purchases & GRN: edit'),
               ('purchases', 'cancel', 'Purchases & GRN: cancel'),
               ('purchases', 'reverse', 'Purchases & GRN: reverse')
           ), settings_features(resource, action, description) AS (
             VALUES
               ('settings', 'access_settings', 'Settings: access settings'),
               ('settings', 'measurement_units', 'Settings: manage measurement units'),
               ('settings', 'additional_charges', 'Settings: manage additional charges'),
               ('settings', 'invoice_templates', 'Settings: manage invoice templates')
           ), team_features(resource, action, description) AS (
             VALUES
               ('team', 'access_team_members', 'Team Members: access team members'),
               ('team', 'member_create', 'Team Members: add team members'),
               ('team', 'member_edit', 'Team Members: edit team members'),
               ('team', 'member_delete', 'Team Members: remove team members')
           ), business_profile_features(resource, action, description) AS (
             VALUES
               ('business_profile', 'access_business_profile', 'Business Profile: access business profile'),
               ('business_profile', 'profile_edit', 'Business Profile: edit business profile'),
               ('business_profile', 'branch_create', 'Business Profile: create branches'),
               ('business_profile', 'branch_edit', 'Business Profile: edit branches')
           ), role_access_features(resource, action, description) AS (
             VALUES
               ('roles_access', 'access_roles', 'Roles & Access: access roles and permissions'),
               ('roles_access', 'role_create', 'Roles & Access: create roles'),
               ('roles_access', 'role_edit', 'Roles & Access: edit roles'),
               ('roles_access', 'permission_manage', 'Roles & Access: manage role permissions'),
               ('roles_access', 'role_delete', 'Roles & Access: delete roles')
           ), inserted AS (
             INSERT INTO permissions (resource, action, description)
             SELECT resource, action, description FROM pos_features
             UNION ALL
             SELECT resource, action, description FROM accounting_features
             UNION ALL
             SELECT resource, action, description FROM inventory_features
             UNION ALL
             SELECT resource, action, description FROM sales_features
             UNION ALL
             SELECT resource, action, description FROM partners_features
             UNION ALL
             SELECT resource, action, description FROM purchases_features
             UNION ALL
             SELECT resource, action, description FROM settings_features
             UNION ALL
             SELECT resource, action, description FROM team_features
             UNION ALL
             SELECT resource, action, description FROM business_profile_features
             UNION ALL
             SELECT resource, action, description FROM role_access_features
             ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description
             RETURNING id
           )
           SELECT id, resource, action, description
           FROM permissions
           ORDER BY resource ASC, action ASC;`
        );

        const grouped: Record<string, any[]> = {};
        for (const p of permissions) {
          if (!grouped[p.resource]) {
            grouped[p.resource] = [];
          }
          grouped[p.resource].push(p);
        }
        return grouped;
      });
    }

    await this.prisma.permission.createMany({
      data: [
        ['access_roles', 'Roles & Access: access roles and permissions'],
        ['role_create', 'Roles & Access: create roles'],
        ['role_edit', 'Roles & Access: edit roles'],
        ['permission_manage', 'Roles & Access: manage role permissions'],
        ['role_delete', 'Roles & Access: delete roles'],
      ].map(([action, description]) => ({ resource: 'roles_access', action, description })),
      skipDuplicates: true,
    });
    const permissions = await this.prisma.permission.findMany({
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
    });

    const grouped: Record<string, any[]> = {};
    for (const p of permissions) {
      if (!grouped[p.resource]) {
        grouped[p.resource] = [];
      }
      grouped[p.resource].push(p);
    }

    return grouped;
  }

  async createBusinessRole(businessId: string, dto: CreateRoleDto) {
    if (!businessId) {
      throw new BadRequestException('An active business is required to create a role');
    }

    const name = dto.name.trim();
    return this.prisma.$transaction(async (tx) => {
      await this.assertRoleNameAvailable(tx, businessId, name);
      const role = await tx.role.create({
        data: {
          businessId,
          name,
          description: dto.description?.trim() || null,
          isSystem: false,
        },
      });

      return tx.role.findUniqueOrThrow({
        where: { id: role.id },
        include: { rolePermissions: { include: { permission: true } } },
      });
    });
  }

  async updateRole(roleId: string, businessId: string, dto: UpdateRoleDto) {
    const updatedRole = await this.prisma.$transaction(async (tx) => {
      const role = await this.findEditableRole(tx, roleId, businessId);
      if (!role) {
        throw new NotFoundException('Role not found');
      }

      const data: Prisma.RoleUpdateInput = {};
      if (dto.name !== undefined) {
        const name = dto.name.trim();
        if (role.isSystem && name !== role.name) {
          throw new BadRequestException('Predefined role names cannot be changed');
        }
        if (!role.isSystem && name !== role.name) {
          await this.assertRoleNameAvailable(tx, businessId, name, roleId);
          data.name = name;
        }
      }
      if (dto.description !== undefined) {
        data.description = dto.description?.trim() || null;
      }

      return tx.role.update({
        where: { id: roleId },
        data,
        include: { rolePermissions: { include: { permission: true } } },
      });
    });

    await this.notifyRoleUsers(roleId);
    return updatedRole;
  }

  private async notifyRoleUsers(roleId: string) {
    if (!this.accessChangeService) return;
    const affectedUsers = await this.prisma.userRole.findMany({
      where: { roleId },
      select: { userId: true },
    });
    affectedUsers.forEach(({ userId }) => this.accessChangeService?.notifyUser(userId));
  }

  async updateRolePermissions(roleId: string, businessId: string, permissionIds: string[]) {
    if (new Set(permissionIds).size !== permissionIds.length) {
      throw new BadRequestException('Duplicate permission IDs are not allowed');
    }

    return this.prisma.$transaction(async (tx) => {
      const role = await this.findEditableRole(tx, roleId, businessId);
      if (!role) {
        throw new NotFoundException('Role not found');
      }

      const permissions = await tx.permission.findMany({
        where: { id: { in: permissionIds } },
        select: { id: true, resource: true, action: true },
      });
      if (permissions.length !== permissionIds.length) {
        throw new BadRequestException('One or more permissions do not exist');
      }

      const permissionIdsToAssign = [...permissionIds];
      const hasPosFeature = permissions.some(
        (permission) => permission.resource === 'pos' && permission.action !== 'access_terminal',
      );
      if (hasPosFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_terminal')
      )) {
        const terminalPermission = await tx.permission.findFirst({
          where: { resource: 'pos', action: 'access_terminal' },
          select: { id: true },
        });
        if (terminalPermission) permissionIdsToAssign.push(terminalPermission.id);
      }
      const hasAccountingFeature = permissions.some(
        (permission) => permission.resource === 'accounting' && permission.action !== 'access_accounting' && permission.action !== 'view',
      );
      if (hasAccountingFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && (permission.action === 'access_accounting' || permission.action === 'view') && permission.resource === 'accounting')
      )) {
        const accountingAccessPermission = await tx.permission.findFirst({
          where: { resource: 'accounting', action: 'access_accounting' },
          select: { id: true },
        });
        if (accountingAccessPermission) permissionIdsToAssign.push(accountingAccessPermission.id);
      }
      const hasInventoryFeature = permissions.some(
        (permission) => permission.resource === 'inventory' && permission.action !== 'access_inventory',
      );
      if (hasInventoryFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_inventory' && permission.resource === 'inventory')
      )) {
        const inventoryAccessPermission = await tx.permission.findFirst({
          where: { resource: 'inventory', action: 'access_inventory' },
          select: { id: true },
        });
        if (inventoryAccessPermission) permissionIdsToAssign.push(inventoryAccessPermission.id);
      }
      const hasSalesFeature = permissions.some(
        (permission) => permission.resource === 'sales' && permission.action !== 'access_sales_billing',
      );
      if (hasSalesFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_sales_billing' && permission.resource === 'sales')
      )) {
        const salesAccessPermission = await tx.permission.findFirst({
          where: { resource: 'sales', action: 'access_sales_billing' },
          select: { id: true },
        });
        if (salesAccessPermission) permissionIdsToAssign.push(salesAccessPermission.id);
      }
      const hasPartnersFeature = permissions.some(
        (permission) => permission.resource === 'partners' && permission.action !== 'access_customers_vendors',
      );
      if (hasPartnersFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_customers_vendors' && permission.resource === 'partners')
      )) {
        const partnersAccessPermission = await tx.permission.findFirst({
          where: { resource: 'partners', action: 'access_customers_vendors' },
          select: { id: true },
        });
        if (partnersAccessPermission) permissionIdsToAssign.push(partnersAccessPermission.id);
      }
      const hasSettingsFeature = permissions.some(
        (permission) => permission.resource === 'settings' && permission.action !== 'access_settings',
      );
      if (hasSettingsFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_settings' && permission.resource === 'settings')
      )) {
        const settingsAccessPermission = await tx.permission.findFirst({
          where: { resource: 'settings', action: 'access_settings' },
          select: { id: true },
        });
        if (settingsAccessPermission) permissionIdsToAssign.push(settingsAccessPermission.id);
      }
      const hasTeamFeature = permissions.some(
        (permission) => permission.resource === 'team' && permission.action !== 'access_team_members',
      );
      if (hasTeamFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_team_members' && permission.resource === 'team')
      )) {
        const teamAccessPermission = await tx.permission.findFirst({
          where: { resource: 'team', action: 'access_team_members' },
          select: { id: true },
        });
        if (teamAccessPermission) permissionIdsToAssign.push(teamAccessPermission.id);
      }
      const hasBusinessProfileFeature = permissions.some(
        (permission) => permission.resource === 'business_profile' && permission.action !== 'access_business_profile',
      );
      if (hasBusinessProfileFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_business_profile' && permission.resource === 'business_profile')
      )) {
        const businessProfileAccessPermission = await tx.permission.findFirst({
          where: { resource: 'business_profile', action: 'access_business_profile' },
          select: { id: true },
        });
        if (businessProfileAccessPermission) permissionIdsToAssign.push(businessProfileAccessPermission.id);
      }
      const hasRoleAccessFeature = permissions.some(
        (permission) => permission.resource === 'roles_access' && permission.action !== 'access_roles',
      );
      if (hasRoleAccessFeature && !permissionIdsToAssign.some((permissionId) =>
        permissions.some((permission) => permission.id === permissionId && permission.action === 'access_roles' && permission.resource === 'roles_access')
      )) {
        const roleAccessPermission = await tx.permission.findFirst({
          where: { resource: 'roles_access', action: 'access_roles' },
          select: { id: true },
        });
        if (roleAccessPermission) permissionIdsToAssign.push(roleAccessPermission.id);
      }

      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissionIdsToAssign.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionIdsToAssign.map((permissionId) => ({ roleId, permissionId })),
        });
      }

      const userRoleModel = (tx as any).userRole;
      if (userRoleModel?.findMany && this.accessChangeService) {
        const affectedUsers = await userRoleModel.findMany({
          where: { roleId },
          select: { userId: true },
        });
        affectedUsers.forEach(({ userId }: { userId: string }) => {
          setTimeout(() => this.accessChangeService?.notifyUser(userId), 0);
        });
      }

      return tx.role.findUniqueOrThrow({
        where: { id: roleId },
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      });
    });
  }

  async deleteRole(roleId: string, businessId: string) {
    return this.prisma.$transaction(async (tx) => {
      const role = await this.findEditableRole(tx, roleId, businessId);
      if (!role) {
        throw new NotFoundException('Role not found');
      }

      const assignmentCount = await tx.userRole.count({ where: { roleId } });
      if (assignmentCount > 0) {
        throw new ConflictException('Role cannot be deleted while it is assigned to users');
      }

      await tx.role.delete({ where: { id: roleId } });
      return { id: roleId };
    });
  }

  private async findEditableRole(
    tx: Prisma.TransactionClient,
    roleId: string,
    businessId: string
  ) {
    return tx.role.findFirst({
      where: {
        id: roleId,
        name: { not: 'SUPER_ADMIN' },
        OR: [
          { isSystem: true, businessId: null },
          ...(businessId ? [{ businessId }] : []),
        ],
      },
    });
  }

  private async assertRoleNameAvailable(
    tx: Prisma.TransactionClient,
    businessId: string,
    name: string,
    exceptRoleId?: string
  ) {
    if (!name) {
      throw new BadRequestException('Role name is required');
    }

    const normalizedName = this.normalizeRoleName(name);
    const systemRoles = await tx.role.findMany({
      where: { isSystem: true, businessId: null },
      select: { name: true },
    });
    if (systemRoles.some((role) => this.normalizeRoleName(role.name) === normalizedName)) {
      throw new ConflictException('Role name is reserved for a predefined role');
    }

    const existingRole = await tx.role.findFirst({
      where: {
        businessId,
        ...(exceptRoleId ? { id: { not: exceptRoleId } } : {}),
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existingRole) {
      throw new ConflictException(`A role named "${name}" already exists`);
    }
  }

  private normalizeRoleName(name: string) {
    return name.trim().replace(/[\s-]+/g, '_').toUpperCase();
  }
}
