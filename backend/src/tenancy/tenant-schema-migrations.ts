import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface TenantSchemaMigration {
  version: number;
  name: string;
  checksum: string;
  sql: string;
}

// This enum is referenced by more than one migration. Keep this guard at the
// tenant migration boundary so a newly provisioned schema is safe even when a
// migration is replayed or an older schema is missing the foundation migration.
export const ENSURE_JOURNAL_ENTRY_STATUS_SQL = `
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'JournalEntryStatus'
      AND n.nspname = current_schema()
  ) THEN
    CREATE TYPE "JournalEntryStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'POSTED', 'REVERSED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'BankStatementStatus'
      AND n.nspname = current_schema()
  ) THEN
    CREATE TYPE "BankStatementStatus" AS ENUM ('IMPORTED', 'FINALIZED', 'REOPENED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'OpeningBalanceBatchStatus'
      AND n.nspname = current_schema()
  ) THEN
    CREATE TYPE "OpeningBalanceBatchStatus" AS ENUM ('DRAFT', 'FINALIZED', 'REVERSED');
  END IF;
END $$;
`;

export const ENSURE_SALES_INVOICE_RUNTIME_COLUMNS_SQL = `
ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "requested_advance" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "delivery_metadata" JSONB;
`;

// Some existing tenant schemas were created after the tracking cleanup
// migration, while the current product model still exposes this nullable
// catalog field. Keep the runtime schema compatible until every tenant has
// replayed the corrected migration chain.
export const ENSURE_PRODUCT_RUNTIME_COLUMNS_SQL = `
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "batch_number" TEXT;
`;

export function getTenantSchemaMigrations(): TenantSchemaMigration[] {
  const migrationsDir = path.resolve(__dirname, '../../prisma/migrations');
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Prisma migrations directory was not found: ${migrationsDir}`);
  }

  const names = fs.readdirSync(migrationsDir)
    .filter((name) =>
      /^\d+_.+$/.test(name) &&
      name !== '20261119160000_uuidv7_ids' &&
      fs.statSync(path.join(migrationsDir, name)).isDirectory()
    )
    .sort();

  if (!names.length) {
    throw new Error('No tenant schema migrations were found');
  }

  return names.map((name, index) => {
    const sourceSql = fs.readFileSync(path.join(migrationsDir, name, 'migration.sql'), 'utf8')
      .replace(/\r\n/g, '\n');
    const sql = sourceSql.replace(/^\s*(BEGIN|COMMIT)\s*;\s*$/gim, '');
    return {
      version: index + 1,
      name,
      checksum: crypto.createHash('sha256').update(sourceSql).digest('hex'),
      sql,
    };
  });
}
