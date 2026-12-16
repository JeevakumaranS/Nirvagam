-- Branch Isolation for Master Data (Products, Customers, Suppliers, Chart of Accounts)
-- Policy: Delete/archive orphaned rows without a branch_id

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "branch_id" UUID;

-- Delete orphaned rows without branch_id in branch-scoped tables
DELETE FROM "products" WHERE "branch_id" IS NULL;
DELETE FROM "customers" WHERE "branch_id" IS NULL;
DELETE FROM "suppliers" WHERE "branch_id" IS NULL;
DELETE FROM "chart_of_accounts" WHERE "branch_id" IS NULL;
DELETE FROM "journal_entries" WHERE "branch_id" IS NULL;

-- Enforce NOT NULL & Foreign Keys
ALTER TABLE "products" ALTER COLUMN "branch_id" SET NOT NULL;
ALTER TABLE "customers" ALTER COLUMN "branch_id" SET NOT NULL;
ALTER TABLE "suppliers" ALTER COLUMN "branch_id" SET NOT NULL;
ALTER TABLE "chart_of_accounts" ALTER COLUMN "branch_id" SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE "products" ADD CONSTRAINT "products_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "customers" ADD CONSTRAINT "customers_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Update unique constraints to be branch-scoped
DROP INDEX IF EXISTS "products_business_id_sku_key";
CREATE UNIQUE INDEX IF NOT EXISTS "products_branch_id_sku_key" ON "products"("branch_id", "sku");

DROP INDEX IF EXISTS "chart_of_accounts_business_id_code_key";
CREATE UNIQUE INDEX IF NOT EXISTS "chart_of_accounts_branch_id_code_key" ON "chart_of_accounts"("branch_id", "code");

DROP INDEX IF EXISTS "chart_of_accounts_business_id_system_key_key";
CREATE UNIQUE INDEX IF NOT EXISTS "chart_of_accounts_branch_id_system_key_key" ON "chart_of_accounts"("branch_id", "system_key");

CREATE INDEX IF NOT EXISTS "customers_business_id_branch_id_idx" ON "customers"("business_id", "branch_id");
CREATE INDEX IF NOT EXISTS "suppliers_business_id_branch_id_idx" ON "suppliers"("business_id", "branch_id");
