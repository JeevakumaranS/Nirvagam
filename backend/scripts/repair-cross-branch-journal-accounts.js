const fs = require('fs');
const path = require('path');

for (const line of fs
  .readFileSync(path.resolve(__dirname, '../.env'), 'utf8')
  .split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) {
    process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const { PrismaClient } = require(path.resolve(__dirname, '../../node_modules/@prisma/client'));
const prisma = new PrismaClient();

const apply = process.argv.includes('--apply');

(async () => {
  console.log(`Mode: ${apply ? 'APPLY (transactional)' : 'DRY RUN'}`);
  const schemas = await prisma.$queryRawUnsafe(
    `SELECT schema_name FROM information_schema.schemata WHERE schema_name LIKE 't_%' ORDER BY schema_name`,
  );

  for (const { schema_name } of schemas) {
    await prisma.$executeRawUnsafe(`SET search_path TO "${schema_name}", public`);
    const rows = await prisma.$queryRawUnsafe(`
      SELECT jl.id AS line_id,
             jl.account_id AS old_account_id,
             je.id AS journal_entry_id,
             je.business_id,
             je.entry_number,
             je.branch_id AS je_branch_id,
             jb.name AS je_branch_name,
             c.code,
             c.name AS account_name,
             c.system_key,
             c.branch_id AS old_coa_branch_id,
             cb.name AS old_coa_branch_name,
             jl.debit::float8 AS debit,
             jl.credit::float8 AS credit,
             target.id AS new_account_id
      FROM journal_lines jl
      JOIN journal_entries je ON je.id = jl.journal_entry_id
      JOIN chart_of_accounts c ON c.id = jl.account_id
      LEFT JOIN branches jb ON jb.id = je.branch_id
      LEFT JOIN branches cb ON cb.id = c.branch_id
      LEFT JOIN LATERAL (
        SELECT t.id
        FROM chart_of_accounts t
        WHERE t.business_id = je.business_id
          AND t.branch_id = je.branch_id
          AND t.is_active = true
          AND (
            (c.system_key IS NOT NULL AND t.system_key = c.system_key)
            OR t.code = c.code
          )
        ORDER BY CASE WHEN c.system_key IS NOT NULL AND t.system_key = c.system_key THEN 0 ELSE 1 END
        LIMIT 1
      ) target ON true
      WHERE je.branch_id IS NOT NULL
        AND c.branch_id IS NOT NULL
        AND je.branch_id <> c.branch_id
      ORDER BY je.date, je.entry_number
    `);

    console.log(`\nSchema ${schema_name}: ${rows.length} cross-branch journal line(s)`);
    for (const r of rows) {
      console.log(
        `  ${r.entry_number} | ${r.code} ${r.account_name} | ${r.old_coa_branch_name} -> ${r.je_branch_name} | Dr=${r.debit} Cr=${r.credit} | newAccountId=${r.new_account_id || 'NONE'}`,
      );
    }

    const fixable = rows.filter((r) => r.new_account_id && r.new_account_id !== r.old_account_id);
    if (apply && fixable.length > 0) {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema_name}", public`);
        for (const r of fixable) {
          await tx.$executeRawUnsafe(
            `UPDATE journal_lines SET account_id = $1::uuid WHERE id = $2::uuid`,
            r.new_account_id,
            r.line_id,
          );
        }
        const tenantRow = await tx.$queryRawUnsafe(
          `SELECT tenant_id FROM businesses WHERE id = $1::uuid LIMIT 1`,
          fixable[0].business_id,
        );
        if (tenantRow.length > 0) {
          await tx.$executeRawUnsafe(
            `INSERT INTO audit_logs (id, tenant_id, business_id, action, entity_type, entity_id, diff, created_at)
             VALUES (uuidv7(), $1::uuid, $2::uuid, 'REPAIR_CROSS_BRANCH_ACCOUNTS', 'JournalLine', $3::uuid, $4::jsonb, NOW())`,
            tenantRow[0].tenant_id,
            fixable[0].business_id,
            fixable[0].journal_entry_id,
            JSON.stringify({
              repairedCount: fixable.length,
              lines: fixable.map((f) => ({
                lineId: f.line_id,
                entryNumber: f.entry_number,
                oldAccountId: f.old_account_id,
                newAccountId: f.new_account_id,
              })),
            }),
          );
        }
      });
      console.log(`  Applied ${fixable.length} repair(s) in ${schema_name} with audit log.`);
    }
  }

  await prisma.$disconnect();
})();
