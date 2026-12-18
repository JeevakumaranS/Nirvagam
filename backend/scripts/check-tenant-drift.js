const fs = require('fs');
const cp = require('child_process');
const path = require('path');

for (const line of fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}

const { PrismaClient } = require(path.resolve(__dirname, '../../node_modules/@prisma/common-client'));

const KNOWN_LEGACY_TABLES = new Set([
  'tenants',
  'plans',
  'subscriptions',
  '_backup_20261208_journal_entries',
  '_backup_20261208_journal_lines',
  '_backup_20261208_purchase_invoices',
  '_backup_20261208_purchase_payments',
  'branch_isolation_migration_log',
  'procurement_accounting_unmatched_audit',
  'tenant_prisma_migrations',
  'ct_single',
  'purchase_invoice_grns',
]);

const KNOWN_LEGACY_ENUMS = new Set(['PlanTier', 'TenantStatus']);

function buildDirectUrl(schemaName) {
  const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  const u = new URL(raw);
  u.searchParams.set('schema', schemaName);
  u.searchParams.delete('pgbouncer');
  return u.toString();
}

function classifyDiff(sql) {
  const missingObjects = [];
  const knownLegacyExtras = [];
  const unknownExtras = [];

  for (const rawLine of sql.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('--')) continue;

    const dropTbl = line.match(/^DROP TABLE "([^"]+)";?$/i);
    if (dropTbl) {
      if (KNOWN_LEGACY_TABLES.has(dropTbl[1])) knownLegacyExtras.push(line);
      else unknownExtras.push(line);
      continue;
    }

    const dropFk = line.match(/^ALTER TABLE "([^"]+)" DROP CONSTRAINT/i);
    if (dropFk && KNOWN_LEGACY_TABLES.has(dropFk[1])) {
      knownLegacyExtras.push(line);
      continue;
    }
    if (line.includes('_tenant_id_fkey') || line.includes('_plan_id_fkey')) {
      knownLegacyExtras.push(line);
      continue;
    }
    const dropEnumMatch = line.match(/^DROP TYPE "([^"]+)"/i);
    if (dropEnumMatch && KNOWN_LEGACY_ENUMS.has(dropEnumMatch[1])) {
      knownLegacyExtras.push(line);
      continue;
    }

    if (/^(CREATE |ALTER TYPE |ALTER TABLE .* ADD |ALTER TABLE .* ALTER )/.test(line)) {
      missingObjects.push(line);
    } else if (/^(DROP |ALTER TABLE .* DROP )/.test(line)) {
      unknownExtras.push(line);
    }
  }
  return { missingObjects, knownLegacyExtras, unknownExtras };
}

(async () => {
  const common = new PrismaClient({ datasources: { db: { url: buildDirectUrl('platform') } } });
  const tenants = await common.tenants.findMany({
    select: { id: true, slug: true, display_name: true, schema_name: true, status: true },
    orderBy: { created_at: 'asc' },
  });

  const schemaPath = path.resolve(__dirname, '../prisma/tenant/schema.prisma');
  const backendDir = path.resolve(__dirname, '..');
  const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

  for (const t of tenants) {
    if (!/^[a-z][a-z0-9_]{2,62}$/.test(t.schema_name)) continue;
    const res = cp.spawnSync(
      cmd,
      ['prisma', 'migrate', 'diff', '--from-url', buildDirectUrl(t.schema_name), '--to-schema-datamodel', schemaPath, '--script'],
      { cwd: backendDir, encoding: 'utf8', shell: process.platform === 'win32' },
    );
    const sql = res.stdout || '';
    const { missingObjects, knownLegacyExtras, unknownExtras } = classifyDiff(sql);
    console.log(`\n=== Tenant: ${t.slug} (${t.schema_name}, status=${t.status}) ===`);
    console.log(`  missingObjects: ${missingObjects.length}`);
    missingObjects.slice(0, 10).forEach((l) => console.log(`    [MISSING] ${l}`));
    console.log(`  knownLegacyExtras: ${knownLegacyExtras.length}`);
    knownLegacyExtras.slice(0, 15).forEach((l) => console.log(`    [LEGACY] ${l}`));
    console.log(`  unknownExtras: ${unknownExtras.length}`);
    unknownExtras.slice(0, 10).forEach((l) => console.log(`    [UNKNOWN] ${l}`));
  }

  await common.$disconnect();
})();
