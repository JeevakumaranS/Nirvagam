-- Branch Isolation for Master Data (Products, Customers, Suppliers, Chart of Accounts)
-- Policy: Delete/archive orphaned rows without a branch_id

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "branch_id" UUID;

-- Backfill branch_id from existing branch-scoped relations or the business's head-office / earliest branch
WITH default_branch AS (
  SELECT DISTINCT ON (business_id) id, business_id
  FROM "branches"
  ORDER BY business_id, is_head_office DESC, created_at ASC, id ASC
)
UPDATE "products" p
SET "branch_id" = COALESCE(
  (SELECT sb."branch_id" FROM "stock_balances" sb JOIN "product_variants" pv ON pv."id" = sb."variant_id" WHERE pv."product_id" = p."id" LIMIT 1),
  db.id
)
FROM default_branch db
WHERE p."business_id" = db.business_id AND p."branch_id" IS NULL;

WITH default_branch AS (
  SELECT DISTINCT ON (business_id) id, business_id
  FROM "branches"
  ORDER BY business_id, is_head_office DESC, created_at ASC, id ASC
)
UPDATE "customers" c
SET "branch_id" = COALESCE(
  (SELECT si."branch_id" FROM "sales_invoices" si WHERE si."customer_id" = c."id" LIMIT 1),
  db.id
)
FROM default_branch db
WHERE c."business_id" = db.business_id AND c."branch_id" IS NULL;

WITH default_branch AS (
  SELECT DISTINCT ON (business_id) id, business_id
  FROM "branches"
  ORDER BY business_id, is_head_office DESC, created_at ASC, id ASC
)
UPDATE "suppliers" s
SET "branch_id" = COALESCE(
  (SELECT pi."branch_id" FROM "purchase_invoices" pi WHERE pi."supplier_id" = s."id" LIMIT 1),
  db.id
)
FROM default_branch db
WHERE s."business_id" = db.business_id AND s."branch_id" IS NULL;

WITH default_branch AS (
  SELECT DISTINCT ON (business_id) id, business_id
  FROM "branches"
  ORDER BY business_id, is_head_office DESC, created_at ASC, id ASC
)
UPDATE "chart_of_accounts" coa
SET "branch_id" = COALESCE(
  (SELECT je."branch_id" FROM "journal_lines" jl JOIN "journal_entries" je ON je."id" = jl."journal_entry_id" WHERE jl."account_id" = coa."id" AND je."branch_id" IS NOT NULL LIMIT 1),
  db.id
)
FROM default_branch db
WHERE coa."business_id" = db.business_id AND coa."branch_id" IS NULL;

WITH default_branch AS (
  SELECT DISTINCT ON (business_id) id, business_id
  FROM "branches"
  ORDER BY business_id, is_head_office DESC, created_at ASC, id ASC
)
UPDATE "journal_entries" je
SET "branch_id" = db.id
FROM default_branch db
WHERE je."business_id" = db.business_id AND je."branch_id" IS NULL;

-- Delete any truly orphaned rows without branch_id (no matching business branch)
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
