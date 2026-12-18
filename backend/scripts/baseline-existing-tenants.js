const fs = require('fs');
const cp = require('child_process');
const path = require('path');

for (const line of fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}

const { PrismaClient } = require(path.resolve(__dirname, '../../node_modules/@prisma/common-client'));
const COMMON_BASELINE_MIGRATION = '0001_init_platform';
const BASELINE_MIGRATION = '0001_init_from_pothys';
const apply = process.argv.includes('--apply');

function buildDirectUrl(schemaName) {
  const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  const u = new URL(raw);
  u.searchParams.set('schema', schemaName);
  u.searchParams.delete('pgbouncer');
  return u.toString();
}

(async () => {
  console.log(`Mode: ${apply ? 'APPLY' : 'DRY RUN (report-only; pass --apply to execute)'}`);
  const common = new PrismaClient({ datasources: { db: { url: buildDirectUrl('platform') } } });
  const tenants = await common.tenants.findMany({
    select: { id: true, slug: true, display_name: true, schema_name: true, status: true },
    orderBy: { created_at: 'asc' },
  });

  const commonSchemaPath = path.resolve(__dirname, '../prisma/common/schema.prisma');
  const schemaPath = path.resolve(__dirname, '../prisma/tenant/schema.prisma');
  const backendDir = path.resolve(__dirname, '..');
  const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

  // Common DB (platform schema) baseline check
  const commonMigExists = await common.$queryRawUnsafe(
    `SELECT to_regclass('platform._prisma_migrations') IS NOT NULL AS exists`,
  );
  let commonAlreadyApplied = false;
  if (commonMigExists[0]?.exists) {
    const rows = await common.$queryRawUnsafe(
      `SELECT migration_name FROM "platform"."_prisma_migrations" WHERE migration_name = $1 AND finished_at IS NOT NULL`,
      COMMON_BASELINE_MIGRATION,
    );
    commonAlreadyApplied = rows.length > 0;
  }
  if (commonAlreadyApplied) {
    console.log(`  [ALREADY BASELINED] common (platform) -> ${COMMON_BASELINE_MIGRATION}`);
  } else if (!apply) {
    console.log(
      `  [WOULD RESOLVE] common (platform): prisma migrate resolve --applied ${COMMON_BASELINE_MIGRATION} --schema ${commonSchemaPath}`,
    );
  } else {
    cp.execFileSync(
      cmd,
      ['prisma', 'migrate', 'resolve', '--applied', COMMON_BASELINE_MIGRATION, '--schema', commonSchemaPath],
      {
        cwd: backendDir,
        env: { ...process.env, DATABASE_URL: buildDirectUrl('platform') },
        stdio: 'inherit',
        shell: process.platform === 'win32',
      },
    );
    console.log(`  [BASELINED] common (platform) -> ${COMMON_BASELINE_MIGRATION}`);
  }

  for (const t of tenants) {
    if (!/^[a-z][a-z0-9_]{2,62}$/.test(t.schema_name)) {
      console.log(`  [SKIP] ${t.slug} (${t.schema_name}): invalid schema name`);
      continue;
    }
    const existing = await common.$queryRawUnsafe(
      `SELECT to_regclass($1) IS NOT NULL AS exists`,
      `${t.schema_name}._prisma_migrations`,
    );
    let alreadyApplied = false;
    if (existing[0]?.exists) {
      const rows = await common.$queryRawUnsafe(
        `SELECT migration_name FROM "${t.schema_name}"."_prisma_migrations" WHERE migration_name = $1 AND finished_at IS NOT NULL`,
        BASELINE_MIGRATION,
      );
      alreadyApplied = rows.length > 0;
    }

    if (alreadyApplied) {
      console.log(`  [ALREADY BASELINED] ${t.slug} (${t.schema_name}) -> ${BASELINE_MIGRATION}`);
      continue;
    }

    if (!apply) {
      console.log(
        `  [WOULD RESOLVE] ${t.slug} (${t.schema_name}): prisma migrate resolve --applied ${BASELINE_MIGRATION} --schema ${schemaPath}`,
      );
      continue;
    }

    try {
      cp.execFileSync(
        cmd,
        ['prisma', 'migrate', 'resolve', '--applied', BASELINE_MIGRATION, '--schema', schemaPath],
        {
          cwd: backendDir,
          env: { ...process.env, DATABASE_URL: buildDirectUrl(t.schema_name) },
          stdio: 'inherit',
          shell: process.platform === 'win32',
        },
      );
      console.log(`  [APPLIED] ${t.slug} (${t.schema_name})`);
    } catch (err) {
      console.error(`  [FAILED] ${t.slug} (${t.schema_name}): ${err.message}`);
    }
  }

  await common.$disconnect();
})();
