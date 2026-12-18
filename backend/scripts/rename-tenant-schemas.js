const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');

for (const line of fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}

const { Client } = require(path.resolve(__dirname, '../../node_modules/pg'));

const VALID_SCHEMA_REGEX = /^t_[a-z0-9_]{6,60}$/;
const READABLE_SCHEMA_REGEX = /^t_[a-z0-9]+(?:_[a-z0-9]+)*_[0-9a-f]{4}$/;

function buildSchemaName(businessName) {
  const normalized = (businessName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/g, '');
  const slug = normalized || 'tenant';
  const suffix = randomBytes(2).toString('hex');
  return `t_${slug}_${suffix}`;
}

function quoteIdent(identifier) {
  if (!VALID_SCHEMA_REGEX.test(identifier)) {
    throw new Error(`Refusing unsafe schema identifier: ${identifier}`);
  }
  return `"${identifier.replace(/"/g, '""')}"`;
}

function buildDirectUrl() {
  const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL or DIRECT_DATABASE_URL is required');
  const u = new URL(raw);
  u.searchParams.set('schema', 'platform');
  u.searchParams.delete('pgbouncer');
  return u.toString();
}

(async () => {
  const dryRun = process.argv.includes('--dry-run') || !process.argv.includes('--apply');
  console.log(`Mode: ${dryRun ? 'DRY RUN (no changes; pass --apply to execute)' : 'APPLY'}`);

  const client = new Client({ connectionString: buildDirectUrl() });
  await client.connect();

  try {
    const { rows: tenants } = await client.query(
      `SELECT id, slug, display_name, schema_name FROM platform.tenants ORDER BY created_at ASC`
    );

    const report = [];
    for (const t of tenants) {
      if (READABLE_SCHEMA_REGEX.test(t.schema_name) && !/^t_[0-9a-f]{12}$/.test(t.schema_name)) {
        report.push({
          businessName: t.display_name,
          oldSchema: t.schema_name,
          newSchema: t.schema_name,
          status: 'ALREADY_MIGRATED',
        });
        continue;
      }

      if (!VALID_SCHEMA_REGEX.test(t.schema_name)) {
        report.push({
          businessName: t.display_name,
          oldSchema: t.schema_name,
          newSchema: '-',
          status: 'SKIPPED_INVALID_OLD_SCHEMA',
        });
        continue;
      }

      let newSchema = null;
      for (let attempt = 1; attempt <= 5; attempt++) {
        const candidate = buildSchemaName(t.display_name || t.slug);
        const [inReg, inPg] = await Promise.all([
          client.query(`SELECT 1 FROM platform.tenants WHERE schema_name = $1 LIMIT 1`, [candidate]),
          client.query(`SELECT 1 FROM information_schema.schemata WHERE schema_name = $1 LIMIT 1`, [candidate]),
        ]);
        if (inReg.rows.length === 0 && inPg.rows.length === 0) {
          newSchema = candidate;
          break;
        }
      }
      if (!newSchema) {
        throw new Error(`Could not allocate unique schema name for ${t.display_name} (${t.schema_name})`);
      }

      if (dryRun) {
        report.push({
          businessName: t.display_name,
          oldSchema: t.schema_name,
          newSchema,
          status: 'WOULD_RENAME',
        });
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(`ALTER SCHEMA ${quoteIdent(t.schema_name)} RENAME TO ${quoteIdent(newSchema)}`);
        await client.query(
          `UPDATE platform.tenants SET schema_name = $1, updated_at = NOW() WHERE id = $2::uuid`,
          [newSchema, t.id]
        );
        await client.query('COMMIT');
        report.push({
          businessName: t.display_name,
          oldSchema: t.schema_name,
          newSchema,
          status: 'RENAMED',
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    console.log('\n=== Tenant Schema Rename Report ===');
    for (const r of report) {
      console.log(`  ${r.businessName} | ${r.oldSchema} -> ${r.newSchema} [${r.status}]`);
    }
  } finally {
    await client.end();
  }
})().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
