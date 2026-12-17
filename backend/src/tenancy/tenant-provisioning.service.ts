import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import { BusinessType, IndustryType, AuthUser } from '@nirvagam/shared';
import { SaveBusinessProfileDto } from './dto/save-business-profile.dto';
import { TenantDatabaseService, quoteIdent, validateSchemaName } from './tenant-database.service';
import { ENSURE_JOURNAL_ENTRY_STATUS_SQL, getTenantSchemaMigrations } from './tenant-schema-migrations';
import { ProvisionTenantInput, TenantProvisionResult } from './tenancy.types';

const PERMISSION_RESOURCES = [
  'business', 'branch', 'user', 'role', 'customer', 'supplier', 'product', 'inventory',
  'sales_invoice', 'quotation', 'sales_order', 'credit_note', 'purchase_invoice',
  'purchase_order', 'debit_note', 'payment', 'expense', 'accounting', 'journal_entry',
  'financial_period', 'stock_adjustment', 'pos', 'gst_report', 'report',
  'settings', 'subscription',
];
const PERMISSION_ACTIONS = [
  'view', 'create', 'edit', 'delete', 'approve', 'cancel', 'export', 'print', 'access_reports',
];
const POS_FEATURE_PERMISSIONS = [
  'access_terminal', 'checkout', 'hold_bill', 'customer_create', 'barcode_scan',
  'print_receipt', 'sales_history', 'process_return', 'manage_shift', 'manage_settings',
];
const ACCOUNTING_FEATURE_PERMISSIONS = [
  'access_accounting', 'export_print', 'account_create', 'financial_year_create',
  'opening_balance_manage',
  'entry_create', 'payables_pay', 'entry_edit', 'entry_delete', 'entry_reverse',
  'entry_approve',
];
const INVENTORY_FEATURE_PERMISSIONS = [
  'access_inventory', 'product_create', 'product_edit', 'product_delete',
  'stock_adjust', 'stock_transfer', 'stock_import_export',
];
const SALES_FEATURE_PERMISSIONS = [
  'access_sales_billing', 'document_create', 'document_edit', 'document_cancel',
  'payment_record', 'adjustment_process', 'print_export',
];
const PARTNERS_FEATURE_PERMISSIONS = [
  'access_customers_vendors', 'customers', 'vendors', 'edit', 'delete',
];
const PURCHASES_FEATURE_PERMISSIONS = [
  'access_purchases', 'direct_purchase_invoice', 'purchase_request', 'purchase_order',
  'goods_received', 'purchase_invoice', 'print_export', 'edit', 'cancel', 'reverse',
];
const SETTINGS_FEATURE_PERMISSIONS = [
  'access_settings', 'measurement_units',
  'additional_charges', 'invoice_templates',
];
const TEAM_FEATURE_PERMISSIONS = [
  'access_team_members', 'member_create', 'member_edit', 'member_delete',
];
const BUSINESS_PROFILE_FEATURE_PERMISSIONS = [
  'access_business_profile', 'profile_edit', 'branch_create', 'branch_edit',
];
const ROLE_ACCESS_FEATURE_PERMISSIONS = [
  'access_roles', 'role_create', 'role_edit', 'permission_manage', 'role_delete',
];

@Injectable()
export class TenantProvisioningService {
  private readonly logger = new Logger(TenantProvisioningService.name);

  constructor(private readonly tenantDb: TenantDatabaseService) {}

  async provision(input: ProvisionTenantInput): Promise<TenantProvisionResult> {
    const ownerName = `${input.ownerFirstName} ${input.ownerLastName}`.trim();
    return this.provisionBusiness({
      legalName: input.displayName,
      tradeName: input.displayName,
      businessType: BusinessType.PROPRIETORSHIP,
      industry: IndustryType.RETAIL,
      addressLine1: input.addressLine1,
      city: input.city,
      state: input.state,
      stateCode: input.stateCode,
      pincode: input.pincode,
      invoicePrefix: 'INV-',
      currency: 'INR',
      branches: [{
        code: 'HQ',
        name: 'Head Office',
        isHeadOffice: true,
        addressLine1: input.addressLine1,
        city: input.city,
        state: input.state,
        stateCode: input.stateCode,
        pincode: input.pincode,
      }],
      ownerName,
      username: input.ownerEmail,
      temporaryPassword: input.ownerPassword,
      requirePasswordChange: true,
      gstin: input.gstin,
      pan: input.pan,
    }, undefined, {
      slug: input.slug,
      planCode: input.planCode,
      region: input.region,
      metadata: input.metadata,
    });
  }

  private currentFinancialYear() {
    const now = new Date();
    const startYear = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    return {
      start: `${startYear}-04-01`,
      end: `${startYear + 1}-03-31`,
    };
  }

  async provisionBusiness(
    dto: SaveBusinessProfileDto,
    actor?: AuthUser,
    options: { slug?: string; planCode?: string; region?: string; metadata?: Record<string, unknown> } = {}
  ): Promise<TenantProvisionResult & { businessId: string; ownerEmail: string }> {
    if (!dto.ownerName?.trim() || !dto.username?.trim() || !dto.temporaryPassword) {
      throw new BadRequestException('Business owner name, username, and temporary password are required');
    }

    const requiredFields = [
      dto.legalName, dto.tradeName, dto.addressLine1, dto.city, dto.state,
      dto.stateCode, dto.pincode,
    ];
    if (requiredFields.some((value) => typeof value !== 'string' || !value.trim())) {
      throw new BadRequestException('Business identity and address details are required');
    }

    const normalizedEmail = dto.username.trim().toLowerCase();
    const ownerNameParts = dto.ownerName.trim().split(/\s+/);
    const firstName = ownerNameParts.shift()!;
    const lastName = ownerNameParts.join(' ');
    const passwordHash = await bcrypt.hash(dto.temporaryPassword, 12);
    const baseSlug = (options.slug || dto.tradeName)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 52);
    if (baseSlug.length < 3) {
      throw new BadRequestException('Business name cannot be used to create a tenant workspace slug');
    }
    const slug = options.slug ? baseSlug : `${baseSlug}-${randomBytes(3).toString('hex')}`;
    const schemaName = `t_${randomBytes(6).toString('hex')}`;
    validateSchemaName(schemaName);

    const tenantId = randomUUID();
    const financialYear = this.currentFinancialYear();
    const branches = this.normalizeBranches(dto);
    const businessPanSource =
      branches.find((branch) => branch.isHeadOffice && branch.pan?.trim()) ||
      branches.find((branch) => branch.pan?.trim());
    const businessGstinSource =
      branches.find((branch) => branch.isHeadOffice && branch.gstin?.trim()) ||
      branches.find((branch) => branch.gstin?.trim());
    const businessPan =
      businessPanSource?.pan?.trim().toUpperCase() || dto.pan?.trim().toUpperCase() || null;
    const businessGstin = businessGstinSource?.gstin?.trim() || dto.gstin?.trim();
    const migrations = getTenantSchemaMigrations();
    const pool = this.tenantDb.getPool();
    const client = await pool.connect();
    let transactionStarted = false;
    let businessId = '';
    let defaultBranchId = '';
    let ownerUserId = '';
    let permissionCount = 0;

    try {
      await client.query('BEGIN;');
      transactionStarted = true;
      await client.query(`CREATE SCHEMA ${quoteIdent(schemaName)};`);
      await client.query(`SET LOCAL search_path TO ${quoteIdent(schemaName)};`);
      // Must run before the migration batch: later accounting migrations cast
      // values to this enum and PostgreSQL aborts the whole registration if it
      // is absent.
      await client.query(ENSURE_JOURNAL_ENTRY_STATUS_SQL);

      for (const migration of migrations) {
        await client.query(migration.sql);
      }

      await client.query(`
        CREATE TABLE tenant_prisma_migrations (
          name TEXT PRIMARY KEY,
          checksum CHAR(64) NOT NULL,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      for (const migration of migrations) {
        await client.query(
          `INSERT INTO tenant_prisma_migrations (name, checksum) VALUES ($1, $2);`,
          [migration.name, migration.checksum]
        );
      }

      const selectedPlan = await this.findPlan(client, dto.planId, options.planCode);
      await client.query(
        `INSERT INTO platform.tenants (
          id, slug, display_name, schema_name, status, plan_id, region, schema_version, metadata
        ) VALUES ($1::uuid, $2, $3, $4, 'active', $5::uuid, $6, $7, $8::jsonb);`,
        [
          tenantId,
          slug,
          dto.tradeName.trim(),
          schemaName,
          selectedPlan?.id || null,
          options.region || 'ap-south-1',
          migrations.length,
          JSON.stringify({
            source: 'platform_business_registration',
            ...options.metadata,
            requires_reprovisioning: false,
          }),
        ]
      );

      await client.query(
        `INSERT INTO tenants (id, slug, name, status, created_at, updated_at)
         VALUES ($1::uuid, $2, $3, 'ACTIVE', NOW(), NOW());`,
        [tenantId, slug, dto.tradeName.trim()]
      );

      const business = await client.query<{ id: string }>(
        `INSERT INTO businesses (
          tenant_id, legal_name, trade_name, business_type, industry, cin, pan, logo_url,
          signature_url, currency, address_line1, address_line2, city, district, state,
          state_code, jurisdiction, pincode, enabled_modules, tax_settings, is_active,
          created_at, updated_at
        ) VALUES (
          $1::uuid, $2, $3, $4::"BusinessType", $5::"IndustryType", $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, $20::jsonb, TRUE, NOW(), NOW()
        ) RETURNING id;`,
        [
          tenantId,
          dto.legalName.trim(),
          dto.tradeName.trim(),
          dto.businessType,
          dto.industry,
          dto.cin?.trim().toUpperCase() || null,
          businessPan,
          dto.logoUrl || null,
          dto.digitalSignatureUrl || null,
          dto.currency?.trim().toUpperCase() || 'INR',
          dto.addressLine1.trim(),
          dto.addressLine2?.trim() || null,
          dto.city.trim(),
          dto.district?.trim() || null,
          dto.state.trim(),
          dto.stateCode.trim(),
          dto.jurisdiction?.trim() || null,
          dto.pincode.trim(),
          JSON.stringify(dto.enabledModules || []),
          JSON.stringify(dto.taxSettings || {}),
        ]
      );
      businessId = business.rows[0].id;

      // Branch-scoped accounting schemas require every chart account to belong
      // to a branch. Create the head office before seeding the chart of accounts.
      const primaryBranch = branches.find((branch) => branch.isHeadOffice) || branches[0];
      const primaryBranchResult = await client.query<{ id: string }>(
        `INSERT INTO branches (
          business_id, name, code, is_head_office, gstin, pan, email, address_line1, address_line2,
          city, district, state, state_code, pincode, created_at, updated_at
        ) VALUES ($1::uuid, $2, $3, TRUE, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
        ON CONFLICT (business_id, code) DO UPDATE SET updated_at = NOW()
        RETURNING id;`,
        [
          businessId,
          primaryBranch.name.trim(),
          primaryBranch.code.trim().toUpperCase(),
          primaryBranch.gstin?.trim().toUpperCase() || null,
          primaryBranch.pan?.trim().toUpperCase() || null,
          primaryBranch.email?.trim().toLowerCase() || null,
          primaryBranch.addressLine1.trim(),
          primaryBranch.addressLine2?.trim() || null,
          primaryBranch.city.trim(),
          primaryBranch.district?.trim() || null,
          primaryBranch.state.trim(),
          primaryBranch.stateCode.trim(),
          primaryBranch.pincode.trim(),
        ]
      );
      defaultBranchId = primaryBranchResult.rows[0].id;

      // The seed below relies on this conflict target. Keep the invariant at
      // the provisioning boundary because older tenant migration chains may
      // have created the table without successfully creating the index.
      await client.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "chart_of_accounts_business_id_code_key"
         ON "chart_of_accounts" ("business_id", "code");`
      );

      await client.query(
        `WITH defaults (code, name, account_group, sub_group, system_key, is_cash, is_bank) AS (
          VALUES
            ('1000', 'Business Bank', 'ASSET', 'Bank', 'BANK_DEFAULT', FALSE, TRUE),
            ('1010', 'Cash on Hand', 'ASSET', 'Cash', 'CASH_DEFAULT', TRUE, FALSE),
            ('1020', 'Inventory', 'ASSET', 'Inventory', 'INVENTORY', FALSE, FALSE),
            ('1030', 'Accounts Receivable', 'ASSET', 'AR', 'AR_CONTROL', FALSE, FALSE),
            ('1051', 'Input CGST', 'ASSET', 'Input GST', 'INPUT_CGST', FALSE, FALSE),
            ('1052', 'Input SGST', 'ASSET', 'Input GST', 'INPUT_SGST', FALSE, FALSE),
            ('1053', 'Input IGST', 'ASSET', 'Input GST', 'INPUT_IGST', FALSE, FALSE),
            ('2010', 'Accounts Payable', 'LIABILITY', 'AP', 'AP_CONTROL', FALSE, FALSE),
            ('2015', 'GRN Clearing / Accrual', 'LIABILITY', 'GRN Clearing', 'GRN_CLEARING', FALSE, FALSE),
            ('2020', 'Supplier Advances', 'ASSET', 'Advances', 'SUPPLIER_ADVANCE', FALSE, FALSE),
            ('2021', 'Output CGST', 'LIABILITY', 'GST Payable', 'OUTPUT_CGST', FALSE, FALSE),
            ('2022', 'Output SGST', 'LIABILITY', 'GST Payable', 'OUTPUT_SGST', FALSE, FALSE),
            ('2023', 'Output IGST', 'LIABILITY', 'GST Payable', 'OUTPUT_IGST', FALSE, FALSE),
            ('3010', 'Capital Account', 'EQUITY', 'Capital', 'CAPITAL', FALSE, FALSE),
            ('3020', 'Retained Earnings', 'EQUITY', 'Retained Earnings', 'RETAINED_EARNINGS', FALSE, FALSE),
            ('4010', 'Sales Revenue', 'INCOME', 'Sales', 'SALES_REVENUE', FALSE, FALSE),
            ('4020', 'Service Income', 'INCOME', 'Service Income', 'SERVICE_INCOME', FALSE, FALSE),
            ('5010', 'Cost of Goods Sold (COGS)', 'EXPENSE', 'COGS', 'COGS', FALSE, FALSE),
            ('5020', 'Purchase Expenses', 'EXPENSE', 'Purchases', 'PURCHASES', FALSE, FALSE),
            ('5025', 'Purchase Price Variance', 'EXPENSE', 'Purchases', 'PURCHASE_VARIANCE', FALSE, FALSE),
            ('5030', 'Purchase Discounts', 'INCOME', 'Other Income', 'DISCOUNT_RECEIVED', FALSE, FALSE),
            ('5040', 'Freight Inward', 'EXPENSE', 'Transport', 'FREIGHT_INWARD', FALSE, FALSE),
            ('5050', 'Electricity Charges', 'EXPENSE', 'Electricity', 'ELECTRICITY', FALSE, FALSE),
            ('5090', 'Round-off Account', 'EXPENSE', 'Other Expenses', 'ROUNDING', FALSE, FALSE)
        )
        INSERT INTO chart_of_accounts (
          business_id, branch_id, code, name, "group", sub_group, system_key, is_cash, is_bank,
          description, is_system, is_active, created_at, updated_at
        )
        SELECT $1::uuid, $2::uuid, d.code, d.name, d.account_group::"AccountGroup", d.sub_group, d.system_key,
               d.is_cash, d.is_bank, 'System account provisioned for accounting mappings', TRUE, TRUE, NOW(), NOW()
        FROM defaults d
        ON CONFLICT (business_id, code) DO UPDATE SET
          system_key = COALESCE(chart_of_accounts.system_key, EXCLUDED.system_key),
          is_cash = chart_of_accounts.is_cash OR EXCLUDED.is_cash,
          is_bank = chart_of_accounts.is_bank OR EXCLUDED.is_bank,
          branch_id = COALESCE(chart_of_accounts.branch_id, EXCLUDED.branch_id),
          is_system = TRUE,
          is_active = TRUE,
          updated_at = NOW();`,
        [businessId, defaultBranchId]
      );

      await client.query(
        `INSERT INTO accounting_settings (business_id, account_mappings, created_at, updated_at)
         SELECT $1::uuid,
                COALESCE(jsonb_object_agg(d.system_key, coa.id::text) FILTER (WHERE d.system_key IN (
                  'AR_CONTROL', 'AP_CONTROL', 'INVENTORY', 'SALES_REVENUE', 'SERVICE_INCOME',
                  'COGS', 'PURCHASES', 'INPUT_CGST', 'INPUT_SGST', 'INPUT_IGST',
                  'OUTPUT_CGST', 'OUTPUT_SGST', 'OUTPUT_IGST', 'RETAINED_EARNINGS'
                )), '{}'::jsonb),
                NOW(), NOW()
         FROM chart_of_accounts coa
         JOIN (VALUES
           ('AR_CONTROL'), ('AP_CONTROL'), ('INVENTORY'), ('SALES_REVENUE'), ('SERVICE_INCOME'),
           ('COGS'), ('PURCHASES'), ('INPUT_CGST'), ('INPUT_SGST'), ('INPUT_IGST'),
           ('OUTPUT_CGST'), ('OUTPUT_SGST'), ('OUTPUT_IGST'), ('RETAINED_EARNINGS')
         ) AS d(system_key) ON d.system_key = coa.system_key
         WHERE coa.business_id = $1::uuid AND coa.is_active = TRUE
         ON CONFLICT (business_id) DO NOTHING;`,
        [businessId]
      );

      await client.query(
        `INSERT INTO fiscal_periods (business_id, name, start_date, end_date, is_locked, is_active, created_at, updated_at)
         VALUES ($1::uuid, $2, $3::timestamp, $4::timestamp, FALSE, TRUE, NOW(), NOW())
         ON CONFLICT (business_id, name) DO NOTHING;`,
        [
          businessId,
          `FY ${financialYear.start.slice(0, 4)}-${financialYear.end.slice(0, 4)}`,
          financialYear.start,
          financialYear.end,
        ]
      );

      if (businessGstin) {
        await client.query(
          `INSERT INTO gst_registrations (
            business_id, gstin, legal_name, state, state_code, is_default, created_at, updated_at
          ) VALUES ($1::uuid, $2, $3, $4, $5, TRUE, NOW(), NOW());`,
          [
            businessId,
            businessGstin.toUpperCase(),
            dto.legalName.trim(),
            dto.state.trim(),
            dto.stateCode.trim(),
          ]
        );
      }

      for (const branch of branches) {
        const insertedBranch = await client.query<{ id: string }>(
          `INSERT INTO branches (
            business_id, name, code, is_head_office, gstin, pan, email, address_line1, address_line2,
            city, district, state, state_code, pincode, created_at, updated_at
          ) VALUES (
            $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), NOW()
          )
          ON CONFLICT (business_id, code) DO UPDATE SET updated_at = NOW()
          RETURNING id;`,
          [
            businessId,
            branch.name.trim(),
            branch.code.trim().toUpperCase(),
            branch.isHeadOffice,
            branch.gstin?.trim().toUpperCase() || null,
            branch.pan?.trim().toUpperCase() || null,
            branch.email?.trim().toLowerCase() || null,
            branch.addressLine1.trim(),
            branch.addressLine2?.trim() || null,
            branch.city.trim(),
            branch.district?.trim() || null,
            branch.state.trim(),
            branch.stateCode.trim(),
            branch.pincode.trim(),
          ]
        );
        if (!defaultBranchId || branch.isHeadOffice) {
          defaultBranchId = insertedBranch.rows[0].id;
        }

        await client.query(
          `INSERT INTO document_sequences (
            business_id, branch_id, document_type, prefix, next_number, padding, created_at, updated_at
          ) VALUES ($1::uuid, $2::uuid, 'TAX_INVOICE', $3, 1001, 4, NOW(), NOW())
          ON CONFLICT (business_id, branch_id, document_type) DO NOTHING;`,
          [businessId, insertedBranch.rows[0].id, dto.invoicePrefix.trim() || 'INV-']
        );
      }

      await client.query(
        `INSERT INTO fiscal_periods (
          business_id, name, start_date, end_date, is_active, created_at, updated_at
        ) VALUES ($1::uuid, $2, $3::date, $4::date, TRUE, NOW(), NOW())
        ON CONFLICT (business_id, name) DO NOTHING;`,
        [
          businessId,
          `FY ${financialYear.start.slice(0, 4)}-${financialYear.end.slice(0, 4)}`,
          financialYear.start,
          financialYear.end,
        ]
      );

      const owner = await client.query<{ id: string }>(
        `INSERT INTO users (
          tenant_id, email, password_hash, must_change_password, first_name, last_name,
          is_active, member_type, status, created_at, updated_at
        ) VALUES ($1::uuid, $2, $3, $4, $5, $6, TRUE, 'BUSINESS_OWNER', 'ACTIVE', NOW(), NOW())
        RETURNING id;`,
        [
          tenantId,
          normalizedEmail,
          passwordHash,
          dto.requirePasswordChange ?? true,
          firstName,
          lastName,
        ]
      );
      ownerUserId = owner.rows[0].id;

      await client.query(
        `UPDATE branches SET owner_id = $1::uuid WHERE id = $2::uuid;`,
        [ownerUserId, defaultBranchId]
      );
      await client.query(
        `INSERT INTO user_branch_assignments (user_id, branch_id, is_default)
         VALUES ($1::uuid, $2::uuid, TRUE);`,
        [ownerUserId, defaultBranchId]
      );

      const role = await client.query<{ id: string }>(
        `INSERT INTO roles (business_id, name, description, is_system, created_at, updated_at)
         VALUES (NULL, 'BUSINESS_OWNER', 'Tenant business owner', TRUE, NOW(), NOW())
         RETURNING id;`
      );
      const roleId = role.rows[0].id;

      const permissions = await client.query<{ id: string }>(
        `INSERT INTO permissions (resource, action, description)
         SELECT resource, action, 'Permission to ' || action || ' ' || resource
         FROM unnest($1::text[]) AS resources(resource)
         CROSS JOIN unnest($2::text[]) AS actions(action)
         ON CONFLICT (resource, action) DO UPDATE
           SET description = EXCLUDED.description
         RETURNING id;`,
        [PERMISSION_RESOURCES, PERMISSION_ACTIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'pos', feature, 'POS: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [POS_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'accounting', feature, 'Accounting: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [ACCOUNTING_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'inventory', feature, 'Inventory: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [INVENTORY_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'sales', feature, 'Sales & Billing: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [SALES_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'partners', feature, 'Customers & Vendors: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [PARTNERS_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'purchases', feature, 'Purchases & GRN: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [PURCHASES_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'settings', feature, 'Settings: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [SETTINGS_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'team', feature, 'Team Members: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [TEAM_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'business_profile', feature, 'Business Profile: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [BUSINESS_PROFILE_FEATURE_PERMISSIONS]
      );
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         SELECT 'roles_access', feature, 'Roles & Access: ' || replace(feature, '_', ' ')
         FROM unnest($1::text[]) AS features(feature)
         ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;`,
        [ROLE_ACCESS_FEATURE_PERMISSIONS]
      );
      permissionCount = permissions.rowCount || 0;
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT $1::uuid, id FROM permissions
         ON CONFLICT (role_id, permission_id) DO NOTHING;`,
        [roleId]
      );
      await client.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1::uuid, $2::uuid);`,
        [ownerUserId, roleId]
      );

      if (selectedPlan && dto.subscriptionType !== 'NONE') {
        const durationDays = Number(dto.durationDays || (dto.subscriptionType === 'TRIAL' ? 14 : 30));
        if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
          throw new BadRequestException('Subscription duration must be between 1 and 3650 days');
        }
        const start = dto.subscriptionStartDate ? new Date(dto.subscriptionStartDate) : new Date();
        if (Number.isNaN(start.getTime())) throw new BadRequestException('Invalid subscription start date');
        const end = new Date(start.getTime() + durationDays * 86400000);
        await client.query(
          `INSERT INTO platform.subscriptions (tenant_id, plan_id, status, subscription_type, current_period_start, current_period_end, amount, renewal_period_days, created_by, reason)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::uuid, 'Assigned during business registration');`,
          [tenantId, selectedPlan.id, dto.subscriptionType === 'TRIAL' ? 'TRIALING' : 'ACTIVE', dto.subscriptionType || 'PAID', start.toISOString(), end.toISOString(), dto.amount ?? null, durationDays, actor?.id || null]
        );
      }

      await client.query(
        `INSERT INTO platform.platform_audit_log (
          actor_id, action, target_type, target_id, metadata
        ) VALUES ($1::uuid, 'TENANT_PROVISIONED', 'TENANT', $2, $3::jsonb);`,
        [
          actor?.id || null,
          tenantId,
          JSON.stringify({ slug, schemaName, businessId }),
        ]
      );

      await client.query('COMMIT;');
      transactionStarted = false;
    } catch (error: any) {
      if (transactionStarted) {
        await client.query('ROLLBACK;');
      }
      if (error?.code === '23505') {
        throw new ConflictException('A tenant with this workspace slug or owner username already exists');
      }
      this.logger.error(`Tenant provisioning failed for [${slug}]: ${error.message}`, error.stack);
      throw error;
    } finally {
      client.release();
    }

    return {
      tenantId,
      slug,
      schemaName,
      status: 'active',
      ownerIdentityId: ownerUserId,
      defaultBranchId,
      rolesSeeded: 1,
      permissionsSeeded: permissionCount,
      coaAccountsSeeded: 0,
      businessId,
      ownerEmail: normalizedEmail,
    };
  }

  private normalizeBranches(dto: SaveBusinessProfileDto) {
    const branches = dto.branches || [];
    if (branches.filter((branch) => branch.isHeadOffice).length > 1) {
      throw new BadRequestException('A business can have only one head-office branch');
    }
    if (branches.length) {
      const headOfficeIndex = branches.findIndex((branch) => branch.isHeadOffice);
      return branches.map((branch, index) => ({
        ...branch,
        isHeadOffice: index === headOfficeIndex,
      }));
    }
    return [{
      code: 'HQ',
      name: 'Head Office',
      isHeadOffice: true,
      addressLine1: dto.addressLine1,
      addressLine2: dto.addressLine2,
      city: dto.city,
      state: dto.state,
      stateCode: dto.stateCode,
      pincode: dto.pincode,
      gstin: dto.gstin,
      pan: dto.pan,
    }];
  }

  private async findPlan(client: import('pg').PoolClient, planId?: string | null, planCode?: string) {
    if (planId) {
      const result = await client.query<{ id: string }>(
        `SELECT id FROM platform.plans WHERE id = $1::uuid AND is_active = TRUE LIMIT 1;`,
        [planId]
      );
      if (!result.rows[0]) {
        throw new BadRequestException('Selected subscription plan does not exist or is inactive');
      }
      return result.rows[0];
    }
    if (!planCode) {
      return null;
    }
    const result = await client.query<{ id: string }>(
      `SELECT id FROM platform.plans WHERE code = $1 AND is_active = TRUE LIMIT 1;`,
      [planCode]
    );
    if (!result.rows[0]) {
      throw new BadRequestException('Selected subscription plan does not exist or is inactive');
    }
    return result.rows[0];
  }
}
