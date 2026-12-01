import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '@nirvagam/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';
import { PlatformSuperAdminGuard } from '../common/guards/platform-super-admin.guard';
import { TenantCacheService } from './tenant-cache.service';
import { TenantDatabaseService } from './tenant-database.service';
import { TenantConfig, TenantLifecycleStatus, mergeTenantConfig } from './tenant-config.types';

interface UpdateTenantConfigBody {
  status?: TenantLifecycleStatus;
  config?: Partial<TenantConfig>;
}

@ApiTags('Super Admin Tenant Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard, PlatformSuperAdminGuard)
@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly tenantDb: TenantDatabaseService,
    private readonly cache: TenantCacheService,
  ) {}

  private async ensureConfigColumn() {
    await this.tenantDb.withPlatform(async (tx) => {
      await tx.query(
        `ALTER TABLE platform.tenants ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}'::jsonb;`,
      );
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get tenant profile, usage stats, configuration, and audit log' })
  async getTenantDetail(@Param('id') id: string) {
    await this.ensureConfigColumn();

    const tenant = await this.tenantDb.withPlatform(async (tx) => {
      return tx.queryOne<{
        id: string;
        slug: string;
        display_name: string;
        schema_name: string;
        status: string;
        plan_id: string | null;
        region: string | null;
        metadata: Record<string, any> | null;
        config: Partial<TenantConfig> | null;
        created_at: string;
        updated_at: string;
        suspended_at: string | null;
      }>(
        `SELECT id, slug, display_name, schema_name, status, plan_id, region, metadata, config, created_at, updated_at, suspended_at
         FROM platform.tenants
         WHERE id::text = $1 OR slug = $1
         LIMIT 1;`,
        [id],
      );
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    const config = mergeTenantConfig(tenant.config || tenant.metadata?.config);

    // Fetch contact profile if present
    let contactEmail: string | null = null;
    let contactPhone: string | null = null;
    let usage = { users: 0, branches: 0, invoices: 0, products: 0, estimatedStorageMb: 1 };

    try {
      const profile = await this.tenantDb.withPlatform(async (tx) =>
        tx.queryOne<{ contact_email: string | null; contact_phone: string | null }>(
          `SELECT contact_email, contact_phone
           FROM platform.tenant_registration_profiles
           WHERE tenant_id = $1::uuid
           LIMIT 1;`,
          [tenant.id],
        ),
      );
      contactEmail = profile?.contact_email || null;
      contactPhone = profile?.contact_phone || null;
    } catch {
      // Optional table
    }

    try {
      const stats = await this.tenantDb.withTenant<{
        users: number;
        branches: number;
        invoices: number;
        products: number;
        ownerEmail: string | null;
        ownerPhone: string | null;
      }>(
        {
          tenantId: tenant.id,
          schemaName: tenant.schema_name,
          slug: tenant.slug,
          displayName: tenant.display_name,
          status: tenant.status as any,
          roleKeys: [],
          branchIds: [],
          planLimits: { maxBranches: 1, maxUsers: 5, maxInvoicesPerMonth: 500, featureFlags: {} },
        },
        async (tx) => {
          const [u, b, inv, prod, owner] = await Promise.all([
            tx.queryOne<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM users WHERE is_active = TRUE;`),
            tx.queryOne<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM branches;`),
            tx.queryOne<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM sales_invoices;`),
            tx.queryOne<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM products;`),
            tx.queryOne<{ email: string; phone: string | null }>(
              `SELECT email, phone FROM users ORDER BY created_at ASC LIMIT 1;`,
            ),
          ]);
          return {
            users: Number(u?.cnt || 0),
            branches: Number(b?.cnt || 0),
            invoices: Number(inv?.cnt || 0),
            products: Number(prod?.cnt || 0),
            ownerEmail: owner?.email || null,
            ownerPhone: owner?.phone || null,
          };
        },
      );
      usage = {
        users: stats.users,
        branches: stats.branches,
        invoices: stats.invoices,
        products: stats.products,
        estimatedStorageMb: Math.max(1, Math.round((stats.invoices * 0.05 + stats.products * 0.02 + 1) * 10) / 10),
      };
      if (!contactEmail) contactEmail = stats.ownerEmail;
      if (!contactPhone) contactPhone = stats.ownerPhone;
    } catch {
      // Tenant schema may still be provisioning
    }

    let auditLogs: Array<{
      id: string;
      action: string;
      actor_id: string | null;
      metadata: any;
      created_at: string;
    }> = [];
    try {
      auditLogs = await this.tenantDb.withPlatform(async (tx) =>
        tx.query(
          `SELECT id, action, actor_id, metadata, created_at
           FROM platform.audit_logs
           WHERE entity_id = $1::uuid OR entity_id::text = $1
           ORDER BY created_at DESC
           LIMIT 25;`,
          [tenant.id],
        ),
      );
    } catch {
      // Optional audit log table
    }

    return {
      id: tenant.id,
      slug: tenant.slug,
      displayName: tenant.display_name,
      schemaName: tenant.schema_name,
      status: tenant.status,
      planId: tenant.plan_id,
      region: tenant.region,
      createdAt: tenant.created_at,
      updatedAt: tenant.updated_at,
      suspendedAt: tenant.suspended_at,
      contactEmail,
      contactPhone,
      usage,
      config,
      auditLogs,
    };
  }

  @Put(':id/config')
  @ApiOperation({ summary: 'Update tenant status, limits, feature toggles, and access validity' })
  async updateTenantConfig(
    @Param('id') id: string,
    @Body() body: UpdateTenantConfigBody,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.ensureConfigColumn();

    const existing = await this.tenantDb.withPlatform(async (tx) =>
      tx.queryOne<{
        id: string;
        slug: string;
        status: string;
        metadata: Record<string, any> | null;
        config: Partial<TenantConfig> | null;
      }>(
        `SELECT id, slug, status, metadata, config
         FROM platform.tenants
         WHERE id::text = $1 OR slug = $1
         LIMIT 1;`,
        [id],
      ),
    );

    if (!existing) {
      throw new NotFoundException('Tenant not found');
    }

    const nextStatus = body.status || (existing.status as TenantLifecycleStatus);
    if (!['active', 'suspended', 'disabled'].includes(nextStatus)) {
      throw new BadRequestException('Status must be active, suspended, or disabled.');
    }

    const previousConfig = mergeTenantConfig(existing.config || existing.metadata?.config);
    const nextConfig = mergeTenantConfig({
      ...previousConfig,
      ...(body.config || {}),
      limits: {
        ...previousConfig.limits,
        ...(body.config?.limits || {}),
      },
      featureToggles: {
        ...previousConfig.featureToggles,
        ...(body.config?.featureToggles || {}),
      },
      accessValidity: {
        ...previousConfig.accessValidity,
        ...(body.config?.accessValidity || {}),
      },
    });

    if (nextConfig.limits.maxUsers < 1) throw new BadRequestException('Max users must be at least 1.');
    if (nextConfig.limits.maxStorageMb < 10) throw new BadRequestException('Max storage must be at least 10 MB.');
    if (nextConfig.limits.maxRecords < 10) throw new BadRequestException('Max records must be at least 10.');
    if (nextConfig.limits.apiRateLimitPerMin < 10) {
      throw new BadRequestException('API rate limit must be at least 10 req/min.');
    }
    if (
      nextConfig.accessValidity.startDate &&
      nextConfig.accessValidity.expiryDate &&
      nextConfig.accessValidity.expiryDate < nextConfig.accessValidity.startDate
    ) {
      throw new BadRequestException('Access expiry date cannot be earlier than start date.');
    }

    await this.tenantDb.withPlatform(async (tx) => {
      await tx.query(
        `UPDATE platform.tenants
         SET status = $2,
             config = $3::jsonb,
             metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{config}', $3::jsonb, true),
             suspended_at = CASE WHEN $2 IN ('suspended', 'disabled') THEN COALESCE(suspended_at, NOW()) ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1::uuid;`,
        [existing.id, nextStatus, JSON.stringify(nextConfig)],
      );

      await tx.query(
        `INSERT INTO platform.audit_logs (actor_id, action, entity_type, entity_id, metadata)
         VALUES ($1::uuid, 'TENANT_CONFIG_UPDATED', 'platform.tenants', $2::uuid, $3::jsonb);`,
        [
          actor.id,
          existing.id,
          JSON.stringify({
            actorEmail: actor.email,
            previousStatus: existing.status,
            nextStatus,
            previousConfig,
            nextConfig,
          }),
        ],
      );
    });

    await this.cache.invalidateTenant(existing.id);
    await this.cache.invalidateTenant(existing.slug);

    return this.getTenantDetail(existing.id);
  }
}
