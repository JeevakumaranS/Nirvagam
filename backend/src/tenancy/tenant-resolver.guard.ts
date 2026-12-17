import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { TenantDatabaseService } from './tenant-database.service';
import { TenantCacheService } from './tenant-cache.service';
import { TenantContextStorage } from './tenant-context.storage';
import { TenantSchemaCompatibilityService } from './tenant-schema-compatibility.service';
import { TenantContext, TenantRecord } from './tenancy.types';
import { mergeTenantConfig } from './tenant-config.types';

const tenantRateBuckets = new Map<string, { windowStart: number; count: number }>();

@Injectable()
export class TenantResolverGuard implements CanActivate {
  private readonly logger = new Logger(TenantResolverGuard.name);

  constructor(
    private readonly tenantDb: TenantDatabaseService,
    private readonly cache: TenantCacheService,
    private readonly schemaCompatibility?: TenantSchemaCompatibilityService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();

    // Skip tenancy resolution for public/platform endpoints
    const path = req.path.replace(/^\/api\/v\d+(?=\/)/, '');
    if (
      path.startsWith('/platform') ||
      path.startsWith('/tenants') ||
      path.startsWith('/auth/login') ||
      path.startsWith('/auth/register') ||
      path.startsWith('/health') ||
      path.startsWith('/api/docs') ||
      path.startsWith('/docs')
    ) {
      return true;
    }

    const user = (req as any).user;
    if (user?.platformAdmin) {
      if (path.startsWith('/auth/')) {
        return true;
      }
      throw new HttpException(
        'Platform administrators cannot access tenant business data.',
        HttpStatus.FORBIDDEN
      );
    }
    if (!user?.id || !user?.tenantId) {
      throw new HttpException('Authenticated tenant identity is required.', HttpStatus.UNAUTHORIZED);
    }

    const requestTenantIds = await this.resolveRequestTenantIdentifiers(req);
    const resolvedTenantId = requestTenantIds[0] || user.tenantId;

    if (!resolvedTenantId) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'TENANT_IDENTIFIER_MISSING',
          message:
            'Unable to resolve tenant context. Provide a valid subdomain, JWT tenant claim, or X-Tenant-Id header.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // 2. Fetch Tenant Record (from Cache or Platform DB)
    const tenant = await this.getTenantRecord(resolvedTenantId);
    if (!tenant) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          error: 'TENANT_NOT_FOUND',
          message: `Tenant [${resolvedTenantId}] does not exist in platform registry.`,
        },
        HttpStatus.NOT_FOUND
      );
    }

    for (const requestTenantId of requestTenantIds) {
      const requestedTenant = await this.getTenantRecord(requestTenantId);
      if (!requestedTenant || requestedTenant.id !== tenant.id) {
        throw new HttpException(
          'The requested tenant does not match the authenticated tenant.',
          HttpStatus.FORBIDDEN
        );
      }
    }
    if (tenant.id !== user.tenantId) {
      throw new HttpException(
        'The authenticated user does not belong to the requested tenant.',
        HttpStatus.FORBIDDEN
      );
    }

    // 3. Status checks (active, suspended, disabled, provisioning, etc.)
    const tenantStatus = tenant.status as string;
    if (tenantStatus === 'suspended') {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          error: 'TENANT_SUSPENDED',
          message: 'Your account is suspended. Contact support.',
        },
        HttpStatus.FORBIDDEN
      );
    }

    if (tenantStatus === 'disabled') {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          error: 'TENANT_DISABLED',
          message: 'Your account is disabled. Contact support.',
        },
        HttpStatus.FORBIDDEN
      );
    }

    if (tenant.status === 'provisioning') {
      throw new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          error: 'TENANT_PROVISIONING',
          message: 'Tenant workspace is currently provisioning. Please retry in a few seconds.',
        },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    if (tenant.status !== 'active') {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          error: 'TENANT_INACTIVE',
          message: `Tenant is currently in state [${tenant.status}]. Access denied.`,
        },
        HttpStatus.FORBIDDEN
      );
    }

    // Repair additive runtime columns once per schema before Prisma-backed
    // dashboard/module queries execute. This self-heals tenants provisioned
    // before the latest sales invoice migration was introduced.
    if (this.schemaCompatibility) {
      await this.schemaCompatibility.ensure(tenant.schemaName);
    }

    // Subscription access is a server-side entitlement, not a UI preference.
    // This check intentionally has no environment-controlled bypass: every
    // tenant request must have an active trial or paid subscription.
    const entitlement = await this.tenantDb.withPlatform(async (tx) => {
        const current = await tx.queryOne<{
          id: string; status: string; subscription_type: string; current_period_start: string; current_period_end: string; paused_at: string | null; paused_until: string | null;
        }>(`SELECT id, status, subscription_type, current_period_start, current_period_end, paused_at, paused_until
          FROM platform.subscriptions
          WHERE tenant_id = $1::uuid
          ORDER BY CASE WHEN status IN ('ACTIVE','TRIALING') THEN 0
                        WHEN status = 'SUSPENDED' THEN 1
                        WHEN status = 'SCHEDULED' THEN 2
                        ELSE 3 END,
                   current_period_end DESC LIMIT 1`, [tenant.id]);
        if (current?.status === 'SUSPENDED' && current.paused_until && new Date(current.paused_until).getTime() <= Date.now()) {
          const pausedDurationMs = Math.max(0, new Date(current.paused_until).getTime() - new Date(current.paused_at || current.paused_until).getTime());
          const extendedEnd = new Date(new Date(current.current_period_end).getTime() + pausedDurationMs);
          await tx.execute(`UPDATE platform.subscriptions SET current_period_end = current_period_end + (paused_until - COALESCE(paused_at, paused_until)), status = CASE WHEN current_period_end + (paused_until - COALESCE(paused_at, paused_until)) > NOW() THEN CASE WHEN subscription_type = 'TRIAL' THEN 'TRIALING' ELSE 'ACTIVE' END ELSE status END, paused_at = NULL, paused_until = NULL, updated_at = NOW() WHERE id = $1::uuid`, [current.id]);
          return { ...current, current_period_end: extendedEnd.toISOString(), status: extendedEnd.getTime() > Date.now() ? (current.subscription_type === 'TRIAL' ? 'TRIALING' : 'ACTIVE') : current.status } as any;
        }
        return current;
    });
    const now = Date.now();
    if (!entitlement) {
      throw new HttpException({ statusCode: 403, error: 'SUBSCRIPTION_UNASSIGNED', message: 'No active subscription is assigned. Contact platform support.' }, 403);
    }
    if (entitlement.status === 'SUSPENDED') {
      throw new HttpException({ statusCode: 403, error: 'SUBSCRIPTION_SUSPENDED', message: 'Subscription access is suspended. Contact platform support.' }, 403);
    }
    if (new Date(entitlement.current_period_start).getTime() > now) {
      throw new HttpException({ statusCode: 403, error: 'SUBSCRIPTION_INACTIVE', message: 'Subscription access has not started yet.' }, 403);
    }
    if (new Date(entitlement.current_period_end).getTime() <= now || !['ACTIVE', 'TRIALING'].includes(entitlement.status)) {
      throw new HttpException({ statusCode: 403, error: 'SUBSCRIPTION_EXPIRED', message: 'Subscription validity has expired. Contact platform support.' }, 403);
    }

    // 3b. Enforce Super Admin Tenant Config (Access Validity, Feature Toggles, IP Allowlist, Rate Limit)
    const tenantConfig = mergeTenantConfig((tenant.metadata as any)?.config);
    const todayIso = new Date().toISOString().slice(0, 10);
    if (
      (tenantConfig.accessValidity.startDate && todayIso < tenantConfig.accessValidity.startDate) ||
      (tenantConfig.accessValidity.expiryDate && todayIso > tenantConfig.accessValidity.expiryDate)
    ) {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          error: 'TENANT_ACCESS_EXPIRED',
          message: 'Your organization access window has expired or is not yet active. Contact support.',
        },
        HttpStatus.FORBIDDEN
      );
    }

    if (tenantConfig.ipAllowlist.length > 0) {
      const clientIp = (req.ip || req.socket?.remoteAddress || '').replace('::ffff:', '');
      if (clientIp && !tenantConfig.ipAllowlist.includes(clientIp)) {
        throw new HttpException(
          'Access denied from this IP address. Contact your administrator.',
          HttpStatus.FORBIDDEN
        );
      }
    }

    const moduleRouteMap: Array<{ prefix: string; flag: keyof typeof tenantConfig.featureToggles }> = [
      { prefix: '/pos', flag: 'pos' },
      { prefix: '/sales', flag: 'sales' },
      { prefix: '/purchases', flag: 'purchases' },
      { prefix: '/inventory', flag: 'inventory' },
      { prefix: '/accounting', flag: 'accounting' },
      { prefix: '/gst', flag: 'gst' },
      { prefix: '/reports', flag: 'reports' },
    ];
    const matchedModule = moduleRouteMap.find(
      (m) => path === m.prefix || path.startsWith(`${m.prefix}/`)
    );
    if (matchedModule && !tenantConfig.featureToggles[matchedModule.flag]) {
      throw new HttpException(
        `The ${matchedModule.flag.toUpperCase()} module is disabled for your organization. Contact support.`,
        HttpStatus.FORBIDDEN
      );
    }

    const nowMs = Date.now();
    const bucket = tenantRateBuckets.get(tenant.id);
    if (!bucket || nowMs - bucket.windowStart > 60_000) {
      tenantRateBuckets.set(tenant.id, { windowStart: nowMs, count: 1 });
    } else {
      bucket.count += 1;
      if (bucket.count > tenantConfig.limits.apiRateLimitPerMin) {
        throw new HttpException(
          'API rate limit exceeded for your organization.',
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
    }

    const tenantUser = await this.tenantDb.withTenant({
      tenantId: tenant.id,
      schemaName: tenant.schemaName,
      slug: tenant.slug,
      displayName: tenant.displayName,
      status: tenant.status,
      roleKeys: [],
      branchIds: [],
      planLimits: tenant.planLimits || {
        maxBranches: 1,
        maxUsers: 5,
        maxInvoicesPerMonth: 500,
        featureFlags: {},
      },
    }, (tx) => tx.queryOne<{ id: string }>(
      `SELECT id FROM users WHERE id = $1::uuid AND tenant_id = $2::uuid AND is_active = TRUE LIMIT 1;`,
      [user.id, tenant.id]
    ));
    if (!tenantUser) {
      throw new HttpException(
        'The authenticated user is not present in this tenant schema.',
        HttpStatus.FORBIDDEN
      );
    }

    const rawHeaderBranch = req.headers['x-branch-id'];
    const headerBranchId = Array.isArray(rawHeaderBranch) ? rawHeaderBranch[0] : rawHeaderBranch;
    const queryBranchId = typeof req.query?.branchId === 'string' ? req.query.branchId : undefined;
    const requestedBranchId = (headerBranchId || queryBranchId || '').trim();

    if (requestedBranchId && requestedBranchId.toUpperCase() !== 'ALL') {
      if (user.isHeadOffice) {
        const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRe.test(requestedBranchId)) {
          throw new HttpException('Invalid branch identifier.', HttpStatus.BAD_REQUEST);
        }
        const validBranch = await this.tenantDb.withTenant(
          {
            tenantId: tenant.id,
            schemaName: tenant.schemaName,
            slug: tenant.slug,
            displayName: tenant.displayName,
            status: tenant.status,
            roleKeys: [],
            branchIds: [],
            planLimits: tenant.planLimits || {
              maxBranches: 1,
              maxUsers: 5,
              maxInvoicesPerMonth: 500,
              featureFlags: {},
            },
          },
          (tx) =>
            tx.queryOne<{ id: string }>(
              `SELECT id FROM branches WHERE id = $1::uuid AND business_id = $2::uuid AND is_active = TRUE LIMIT 1;`,
              [requestedBranchId, user.businessId],
            ),
        );
        if (!validBranch) {
          throw new HttpException(
            'Requested branch does not exist or is inactive.',
            HttpStatus.FORBIDDEN,
          );
        }
        user.requestedBranchId = validBranch.id;
      } else {
        const allowed: string[] = Array.isArray(user.allowedBranchIds)
          ? user.allowedBranchIds
          : user.branchId
            ? [user.branchId]
            : [];
        if (!allowed.includes(requestedBranchId)) {
          throw new HttpException(
            'Access denied: you do not have permission to access this branch.',
            HttpStatus.FORBIDDEN,
          );
        }
      }
    }

    const tenantCtx: TenantContext = {
      tenantId: tenant.id,
      schemaName: tenant.schemaName,
      slug: tenant.slug,
      displayName: tenant.displayName,
      status: tenant.status,
      identityId: user.id,
      userId: user.id,
      email: user?.email,
      roleKeys: user.roles || [],
      branchIds:
        Array.isArray(user.allowedBranchIds) && user.allowedBranchIds.length > 0
          ? user.allowedBranchIds
          : user.branchId
            ? [user.branchId]
            : [],
      isHeadOffice: Boolean(user.isHeadOffice),
      planLimits: tenant.planLimits || {
        maxBranches: 1,
        maxUsers: 5,
        maxInvoicesPerMonth: 500,
        featureFlags: {},
      },
    };

    // Attach to Request object and AsyncLocalStorage
    (req as any).tenant = tenantCtx;
    TenantContextStorage.enterWith(tenantCtx);
    return true;
  }

  private async resolveRequestTenantIdentifiers(req: Request): Promise<string[]> {
    const identifiers: string[] = [];
    const host = req.headers['host'] || '';

    if (host) {
      const domainWithoutPort = host.split(':')[0];
      const cachedDomainTenant = await this.cache.get<string>(`domain:${domainWithoutPort}`);
      if (cachedDomainTenant) {
        identifiers.push(cachedDomainTenant);
      } else {
        const domainRecord = await this.tenantDb.withPlatform(async (tx) => {
          return tx.queryOne<{ tenant_id: string }>(
            `SELECT tenant_id FROM platform.tenant_domains WHERE domain = $1 AND verified = true LIMIT 1;`,
            [domainWithoutPort]
          );
        });

        if (domainRecord?.tenant_id) {
          await this.cache.set(`domain:${domainWithoutPort}`, domainRecord.tenant_id, 300);
          identifiers.push(domainRecord.tenant_id);
        }
      }
    }

    const headerTenantId = req.headers['x-tenant-id'] as string;
    if (headerTenantId) {
      identifiers.push(headerTenantId.trim());
    }

    return identifiers;
  }

  private async getTenantRecord(identifier: string): Promise<TenantRecord | null> {
    const cached = await this.cache.getTenant(identifier);
    if (cached) return cached;

    const row = await this.tenantDb.withPlatform(async (tx) => {
      return tx.queryOne<any>(
        `SELECT t.id, t.slug, t.display_name, t.schema_name, t.status, t.plan_id,
                t.region, t.db_cluster, t.schema_version, t.metadata, t.created_at, t.updated_at,
                pl.max_branches, pl.max_users, pl.max_invoices_per_month, pl.feature_flags
         FROM platform.tenants t
         LEFT JOIN platform.plan_limits pl ON pl.plan_id = t.plan_id
         WHERE t.id::text = $1 OR t.slug = $1 OR t.schema_name = $1
         LIMIT 1;`,
        [identifier]
      );
    });

    if (!row) return null;

    const record: TenantRecord = {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      schemaName: row.schema_name,
      status: row.status,
      planId: row.plan_id,
      region: row.region,
      dbCluster: row.db_cluster,
      schemaVersion: row.schema_version,
      metadata: row.metadata || {},
      planLimits: {
        maxBranches: row.max_branches || 1,
        maxUsers: row.max_users || 5,
        maxInvoicesPerMonth: row.max_invoices_per_month || 500,
        featureFlags: row.feature_flags || {},
      },
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };

    await this.cache.setTenant(identifier, record, 60);
    return record;
  }

}
