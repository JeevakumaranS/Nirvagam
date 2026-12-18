const fs = require('fs');
const cp = require('child_process');
const path = require('path');

for (const line of fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}

const { PrismaClient } = require(path.resolve(__dirname, '../../node_modules/@prisma/common-client'));

function buildDirectUrl(schemaName) {
  const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  const u = new URL(raw);
  u.searchParams.set('schema', schemaName);
  u.searchParams.delete('pgbouncer');
  return u.toString();
}

(async () => {
  const common = new PrismaClient({ datasources: { db: { url: buildDirectUrl('platform') } } });
  const tenants = await common.tenants.findMany({
    where: { status: { in: ['active', 'suspended'] } },
    select: { id: true, slug: true, schema_name: true },
    orderBy: { created_at: 'asc' },
  });

  const schemaPath = path.resolve(__dirname, '../prisma/tenant/schema.prisma');
  const backendDir = path.resolve(__dirname, '..');
  const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

  let ok = 0;
  let fail = 0;
  for (const t of tenants) {
    if (!/^[a-z][a-z0-9_]{2,62}$/.test(t.schema_name)) continue;
    try {
      cp.execFileSync(
        cmd,
        ['prisma', 'migrate', 'deploy', '--schema', schemaPath],
        {
          cwd: backendDir,
          env: { ...process.env, DATABASE_URL: buildDirectUrl(t.schema_name) },
          stdio: 'inherit',
          shell: process.platform === 'win32',
        },
      );
      ok++;
      console.log(`[SUCCESS] ${t.slug} (${t.schema_name})`);
    } catch (err) {
      fail++;
      console.error(`[FAILED] ${t.slug} (${t.schema_name}): ${err.message}`);
    }
  }
  console.log(`\nSummary: total=${tenants.length}, success=${ok}, failed=${fail}`);
  await common.$disconnect();
})();
