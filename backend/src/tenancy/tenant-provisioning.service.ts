import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { execFileSync } from 'child_process';
import { randomBytes, randomUUID } from 'crypto';
import * as path from 'path';
import { PrismaClient as TenantPrismaClient } from '@prisma/tenant-client';
import { BusinessType, IndustryType, AuthUser } from '@nirvagam/shared';
import { SaveBusinessProfileDto } from './dto/save-business-profile.dto';
import { TenantDatabaseService, quoteIdent, validateSchemaName } from './tenant-database.service';
import { buildSchemaName } from './tenant-schema-name.util';
import { ProvisionTenantInput, TenantProvisionResult } from './tenancy.types';
import { seedTenantData } from './tenant-seed';

export function buildDirectTenantDatabaseUrl(schemaName: string): string {
  validateSchemaName(schemaName);
  const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) {
    throw new Error('DATABASE_URL or DIRECT_DATABASE_URL is required for tenant provisioning');
  }
  const url = new URL(raw);
  url.searchParams.set('schema', schemaName);
  url.searchParams.delete('pgbouncer');
  return url.toString();
}

@Injectable()
export class TenantProvisioningService {
  private readonly logger = new Logger(TenantProvisioningService.name);

  constructor(private readonly tenantDb: TenantDatabaseService) {}

  async provision(input: ProvisionTenantInput): Promise<TenantProvisionResult> {
    const ownerName = `${input.ownerFirstName} ${input.ownerLastName}`.trim();
    return this.provisionBusiness(
      {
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
        branches: [
          {
            code: 'HQ',
            name: 'Head Office',
            isHeadOffice: true,
            addressLine1: input.addressLine1,
            city: input.city,
            state: input.state,
            stateCode: input.stateCode,
            pincode: input.pincode,
          },
        ],
        ownerName,
        username: input.ownerEmail,
        temporaryPassword: input.ownerPassword,
        requirePasswordChange: true,
        gstin: input.gstin,
        pan: input.pan,
      },
      undefined,
      {
        slug: input.slug,
        planCode: input.planCode,
        region: input.region,
        metadata: input.metadata,
      },
    );
  }

  /**
   * Single unified tenant provisioning entry point:
   * 1. Validate schema name & acquire PostgreSQL advisory lock
   * 2. CREATE SCHEMA
   * 3. Run `prisma migrate deploy` against ?schema=<tenant> (direct connection)
   * 4. Run idempotent `seedTenantData` using TenantPrismaClient
   * 5. Register tenant in `platform.tenants` (+ subscription & audit log)
   * 6. On any failure, DROP SCHEMA <new> CASCADE so no half-created tenant remains
   */
  async provisionBusiness(
    dto: SaveBusinessProfileDto,
    actor?: AuthUser,
    options: { slug?: string; planCode?: string; region?: string; metadata?: Record<string, unknown> } = {},
  ): Promise<TenantProvisionResult & { businessId: string; ownerEmail: string }> {
    if (!dto.ownerName?.trim() || !dto.username?.trim() || !dto.temporaryPassword) {
      throw new BadRequestException('Business owner name, username, and temporary password are required');
    }

    const requiredFields = [
      dto.legalName,
      dto.tradeName,
      dto.addressLine1,
      dto.city,
      dto.state,
      dto.stateCode,
      dto.pincode,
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
    let schemaName = buildSchemaName(dto.tradeName || dto.legalName);
    validateSchemaName(schemaName);

    const tenantId = randomUUID();
    const branches = this.normalizeBranches(dto);
    const businessPanSource =
      branches.find((branch) => branch.isHeadOffice && branch.pan?.trim()) ||
      branches.find((branch) => branch.pan?.trim());
    const businessGstinSource =
      branches.find((branch) => branch.isHeadOffice && branch.gstin?.trim()) ||
      branches.find((branch) => branch.gstin?.trim());
    const businessPan =
      businessPanSource?.pan?.trim().toUpperCase() || dto.pan?.trim().toUpperCase() || null;
    const businessGstin = businessGstinSource?.gstin?.trim() || dto.gstin?.trim() || null;

    const pool = this.tenantDb.getPool();
    const lockClient = await pool.connect();
    let schemaCreated = false;
    let lockTxOpen = false;
    let tenantPrisma: TenantPrismaClient | null = null;

    try {
      // Transaction-scoped advisory lock prevents concurrent provisioning of the same slug/schema
      // and is automatically released by PostgreSQL on COMMIT or ROLLBACK (never leaks on pooled clients).
      await lockClient.query('BEGIN;');
      lockTxOpen = true;
      await lockClient.query(`SELECT pg_advisory_xact_lock(hashtext($1));`, [`provision:${slug}`]);

      // Check slug collision in platform.tenants before creating schema
      const existingSlug = await lockClient.query<{ id: string }>(
        `SELECT id FROM platform.tenants WHERE slug = $1 LIMIT 1;`,
        [slug],
      );
      if (existingSlug.rows[0]) {
        throw new ConflictException('A tenant with this workspace slug already exists');
      }

      schemaName = await this.allocateUniqueSchemaName(
        lockClient,
        dto.tradeName || dto.legalName,
        schemaName,
      );

      const selectedPlan = await this.findPlan(lockClient, dto.planId, options.planCode);

      // Validate subscription inputs before creating schema
      let subscriptionWindow: {
        status: string;
        type: string;
        start: string;
        end: string;
        days: number;
      } | null = null;
      if (selectedPlan && dto.subscriptionType !== 'NONE') {
        const durationDays = Number(dto.durationDays || (dto.subscriptionType === 'TRIAL' ? 14 : 30));
        if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
          throw new BadRequestException('Subscription duration must be between 1 and 3650 days');
        }
        const start = dto.subscriptionStartDate ? new Date(dto.subscriptionStartDate) : new Date();
        if (Number.isNaN(start.getTime())) {
          throw new BadRequestException('Invalid subscription start date');
        }
        const end = new Date(start.getTime() + durationDays * 86400000);
        subscriptionWindow = {
          status: dto.subscriptionType === 'TRIAL' ? 'TRIALING' : 'ACTIVE',
          type: dto.subscriptionType || 'PAID',
          start: start.toISOString(),
          end: end.toISOString(),
          days: durationDays,
        };
      }

      // 1. Create isolated tenant schema outside the lock transaction so `prisma migrate deploy` sees it
      await pool.query(`CREATE SCHEMA ${quoteIdent(schemaName)};`);
      schemaCreated = true;

      // 2. Apply Prisma tenant migrations via `prisma migrate deploy` (direct URL, env override)
      const directTenantUrl = buildDirectTenantDatabaseUrl(schemaName);
      this.runTenantMigrateDeploy(directTenantUrl);

      // 3. Seed tenant defaults via TenantPrismaClient
      tenantPrisma = new TenantPrismaClient({
        datasources: { db: { url: directTenantUrl } },
      });
      await tenantPrisma.$connect();
      const seedResult = await seedTenantData(tenantPrisma, {
        tenantId,
        legalName: dto.legalName,
        tradeName: dto.tradeName,
        businessType: dto.businessType,
        industry: dto.industry,
        cin: dto.cin,
        pan: businessPan,
        gstin: businessGstin,
        logoUrl: dto.logoUrl,
        digitalSignatureUrl: dto.digitalSignatureUrl,
        currency: dto.currency,
        addressLine1: dto.addressLine1,
        addressLine2: dto.addressLine2,
        city: dto.city,
        district: dto.district,
        state: dto.state,
        stateCode: dto.stateCode,
        jurisdiction: dto.jurisdiction,
        pincode: dto.pincode,
        invoicePrefix: dto.invoicePrefix,
        enabledModules: dto.enabledModules,
        taxSettings: dto.taxSettings,
        branches,
        ownerEmail: normalizedEmail,
        ownerPasswordHash: passwordHash,
        ownerFirstName: firstName,
        ownerLastName: lastName,
        requirePasswordChange: dto.requirePasswordChange ?? true,
      });

      await tenantPrisma.$disconnect();
      tenantPrisma = null;

      // Count applied Prisma migrations inside the new tenant schema
      const appliedCountRes = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM ${quoteIdent(schemaName)}."_prisma_migrations" WHERE finished_at IS NOT NULL;`,
      );
      const appliedVersion = appliedCountRes.rows[0]?.cnt || 1;

      // 4. Register tenant in platform schema ONLY after migrations & seed succeeded (same lock transaction)
      await lockClient.query(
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
          appliedVersion,
          JSON.stringify({
            source: 'platform_business_registration',
            ...options.metadata,
            requires_reprovisioning: false,
          }),
        ],
      );

      if (selectedPlan && subscriptionWindow) {
        await lockClient.query(
          `INSERT INTO platform.subscriptions (tenant_id, plan_id, status, subscription_type, current_period_start, current_period_end, amount, renewal_period_days, created_by, reason)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::uuid, 'Assigned during business registration');`,
          [
            tenantId,
            selectedPlan.id,
            subscriptionWindow.status,
            subscriptionWindow.type,
            subscriptionWindow.start,
            subscriptionWindow.end,
            dto.amount ?? null,
            subscriptionWindow.days,
            actor?.id || null,
          ],
        );
      }

      await lockClient.query(
        `INSERT INTO platform.platform_audit_log (
          actor_id, action, target_type, target_id, metadata
        ) VALUES ($1::uuid, 'TENANT_PROVISIONED', 'TENANT', $2, $3::jsonb);`,
        [
          actor?.id || null,
          tenantId,
          JSON.stringify({ slug, schemaName, businessId: seedResult.businessId, appliedVersion }),
        ],
      );
      await lockClient.query('COMMIT;');
      lockTxOpen = false;

      return {
        tenantId,
        slug,
        schemaName,
        status: 'active',
        ownerIdentityId: seedResult.ownerUserId,
        defaultBranchId: seedResult.defaultBranchId,
        rolesSeeded: seedResult.rolesSeeded,
        permissionsSeeded: seedResult.permissionsSeeded,
        coaAccountsSeeded: seedResult.coaAccountsSeeded,
        businessId: seedResult.businessId,
        ownerEmail: normalizedEmail,
      };
    } catch (error: any) {
      if (tenantPrisma) {
        await tenantPrisma.$disconnect().catch(() => undefined);
      }
      if (schemaCreated) {
        await pool
          .query(`DROP SCHEMA IF EXISTS ${quoteIdent(schemaName)} CASCADE;`)
          .catch((dropErr) => {
            this.logger.error(`Failed cleaning up schema ${schemaName}: ${dropErr.message}`);
          });
      }
      if (error?.code === '23505') {
        throw new ConflictException('A tenant with this workspace slug or owner username already exists');
      }
      this.logger.error(`Tenant provisioning failed for [${slug}]: ${error.message}`, error.stack);
      throw error;
    } finally {
      if (lockTxOpen) {
        await lockClient.query('ROLLBACK;').catch(() => undefined);
      }
      lockClient.release();
    }
  }

  private async allocateUniqueSchemaName(
    client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> },
    businessName: string,
    initialCandidate: string,
  ): Promise<string> {
    let candidate = initialCandidate;
    for (let attempt = 1; attempt <= 5; attempt++) {
      validateSchemaName(candidate);
      const [inRegistry, inPg] = await Promise.all([
        client.query(`SELECT 1 FROM platform.tenants WHERE schema_name = $1 LIMIT 1;`, [candidate]),
        client.query(
          `SELECT 1 FROM information_schema.schemata WHERE schema_name = $1 LIMIT 1;`,
          [candidate],
        ),
      ]);
      if (inRegistry.rows.length === 0 && inPg.rows.length === 0) {
        return candidate;
      }
      candidate = buildSchemaName(businessName);
    }
    throw new ConflictException('Failed to allocate a unique tenant schema name after 5 attempts');
  }

  private runTenantMigrateDeploy(directTenantUrl: string): void {
    const schemaPath = path.resolve(__dirname, '../../prisma/tenant/schema.prisma');
    const backendDir = path.resolve(__dirname, '../..');
    const prismaCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    execFileSync(
      prismaCmd,
      ['prisma', 'migrate', 'deploy', '--schema', schemaPath],
      {
        cwd: backendDir,
        env: {
          ...process.env,
          DATABASE_URL: directTenantUrl,
        },
        stdio: 'pipe',
        shell: process.platform === 'win32',
      },
    );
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
    return [
      {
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
      },
    ];
  }

  private async findPlan(client: import('pg').PoolClient, planId?: string | null, planCode?: string) {
    if (planId) {
      const result = await client.query<{ id: string }>(
        `SELECT id FROM platform.plans WHERE id = $1::uuid AND is_active = TRUE LIMIT 1;`,
        [planId],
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
      [planCode],
    );
    if (!result.rows[0]) {
      throw new BadRequestException('Selected subscription plan does not exist or is inactive');
    }
    return result.rows[0];
  }
}
