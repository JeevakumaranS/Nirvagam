import { Injectable, Logger } from '@nestjs/common';
import { execFileSync } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { TenantDatabaseService, quoteIdent, validateSchemaName } from './tenant-database.service';
import { buildDirectTenantDatabaseUrl } from './tenant-provisioning.service';

export interface MigrationFile {
  version: number;
  name: string;
  filePath: string;
  checksum: string;
  sql: string;
}

export interface TenantMigrationResult {
  tenantId: string;
  slug: string;
  schemaName: string;
  appliedVersions: number[];
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  durationMs: number;
  error?: string;
}

export interface MigrationSummaryReport {
  totalTenants: number;
  migratedCount: number;
  skippedCount: number;
  failedCount: number;
  results: TenantMigrationResult[];
}

@Injectable()
export class TenantMigrationService {
  private readonly logger = new Logger(TenantMigrationService.name);

  constructor(private readonly tenantDb: TenantDatabaseService) {}

  getTenantMigrationFiles(): MigrationFile[] {
    const migrationsDir = path.resolve(__dirname, '../../prisma/tenant/migrations');
    if (!fs.existsSync(migrationsDir)) return [];
    const names = fs
      .readdirSync(migrationsDir)
      .filter((name) => /^\d+_.+$/.test(name) && fs.statSync(path.join(migrationsDir, name)).isDirectory())
      .sort();

    return names.map((name, idx) => {
      const filePath = path.join(migrationsDir, name, 'migration.sql');
      const sql = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
      return {
        version: idx + 1,
        name,
        filePath,
        checksum: crypto.createHash('sha256').update(sql).digest('hex'),
        sql,
      };
    });
  }

  async runTenantMigrations(
    options: {
      tenantId?: string;
      concurrency?: number;
      dryRun?: boolean;
    } = {},
  ): Promise<MigrationSummaryReport> {
    const { tenantId, concurrency = 1, dryRun = false } = options;
    const migrations = this.getTenantMigrationFiles();
    const tenants = await this.tenantDb.withPlatform((tx) =>
      tx.query<any>(
        tenantId
          ? `SELECT id, slug, schema_name, status, schema_version
             FROM platform.tenants
             WHERE (id::text = $1 OR slug = $1) AND status IN ('active', 'suspended');`
          : `SELECT id, slug, schema_name, status, schema_version
             FROM platform.tenants
             WHERE status IN ('active', 'suspended')
             ORDER BY created_at ASC;`,
        tenantId ? [tenantId] : undefined,
      ),
    );

    const results: TenantMigrationResult[] = [];
    let index = 0;
    const workerCount = Math.min(Math.max(1, concurrency), tenants.length || 1);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (index < tenants.length) {
          const tenant = tenants[index++];
          results.push(await this.migrateSingleTenant(tenant, migrations, dryRun));
        }
      }),
    );

    return {
      totalTenants: tenants.length,
      migratedCount: results.filter(
        (result) => result.status === 'SUCCESS' && result.appliedVersions.length > 0,
      ).length,
      skippedCount: results.filter(
        (result) =>
          result.status === 'SKIPPED' ||
          (result.status === 'SUCCESS' && result.appliedVersions.length === 0),
      ).length,
      failedCount: results.filter((result) => result.status === 'FAILED').length,
      results,
    };
  }

  private async migrateSingleTenant(
    tenant: any,
    migrations: MigrationFile[],
    dryRun: boolean,
  ): Promise<TenantMigrationResult> {
    const startTime = Date.now();
    const client = await this.tenantDb.getPool().connect();

    try {
      validateSchemaName(tenant.schema_name);
      const trackerExists = (
        await client.query<{ exists: boolean }>(
          `SELECT to_regclass($1) IS NOT NULL AS exists;`,
          [`${tenant.schema_name}._prisma_migrations`],
        )
      ).rows[0]?.exists;

      const appliedRows = trackerExists
        ? (
            await client.query<{ migration_name: string }>(
              `SELECT migration_name FROM ${quoteIdent(tenant.schema_name)}."_prisma_migrations" WHERE finished_at IS NOT NULL;`,
            )
          ).rows
        : [];
      const applied = new Set(appliedRows.map((r) => r.migration_name));
      const pending = migrations.filter((m) => !applied.has(m.name));

      if (pending.length === 0) {
        return {
          tenantId: tenant.id,
          slug: tenant.slug,
          schemaName: tenant.schema_name,
          appliedVersions: [],
          status: 'SKIPPED',
          durationMs: Date.now() - startTime,
        };
      }

      if (!dryRun) {
        const directUrl = buildDirectTenantDatabaseUrl(tenant.schema_name);
        const schemaPath = path.resolve(__dirname, '../../prisma/tenant/schema.prisma');
        const backendDir = path.resolve(__dirname, '../..');
        const prismaCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
        execFileSync(prismaCmd, ['prisma', 'migrate', 'deploy', '--schema', schemaPath], {
          cwd: backendDir,
          env: { ...process.env, DATABASE_URL: directUrl },
          stdio: 'pipe',
          shell: process.platform === 'win32',
        });

        await this.tenantDb.withPlatform((tx) =>
          tx.execute(
            `UPDATE platform.tenants SET schema_version = $1, updated_at = NOW() WHERE id = $2::uuid;`,
            [migrations.length, tenant.id],
          ),
        );
      }

      return {
        tenantId: tenant.id,
        slug: tenant.slug,
        schemaName: tenant.schema_name,
        appliedVersions: pending.map((m) => m.version),
        status: 'SUCCESS',
        durationMs: Date.now() - startTime,
      };
    } catch (error: any) {
      return {
        tenantId: tenant.id,
        slug: tenant.slug,
        schemaName: tenant.schema_name,
        appliedVersions: [],
        status: 'FAILED',
        durationMs: Date.now() - startTime,
        error: error.message,
      };
    } finally {
      client.release();
    }
  }

  async getMigrationHealth(): Promise<any> {
    return this.tenantDb.withPlatform(async (tx) => {
      const versionStats = await tx.query<any>(
        `SELECT schema_version, COUNT(*)::int AS tenant_count
         FROM platform.tenants
         WHERE status IN ('active', 'suspended')
         GROUP BY schema_version
         ORDER BY schema_version DESC;`,
      );
      const recentFailures = await tx.query<any>(
        `SELECT r.tenant_id, t.slug, t.schema_name, r.version, r.error, r.finished_at
         FROM platform.tenant_migrations_registry r
         JOIN platform.tenants t ON t.id = r.tenant_id
         WHERE r.status = 'FAILED'
         ORDER BY r.finished_at DESC
         LIMIT 20;`,
      );
      return { versionDistribution: versionStats, recentFailures };
    });
  }
}
