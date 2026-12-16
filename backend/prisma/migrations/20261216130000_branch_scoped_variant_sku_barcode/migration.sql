-- Branch-scoped SKU & Barcode uniqueness on product_variants
-- Backfills product_variants.branch_id from products.branch_id and flags any unresolvable rows

ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "branch_id" UUID;

-- Backfill from parent product
UPDATE "product_variants" pv
SET "branch_id" = p."branch_id"
FROM "products" p
WHERE pv."product_id" = p."id"
  AND pv."branch_id" IS NULL
  AND p."branch_id" IS NOT NULL;

-- Flag any rows whose branch cannot be determined instead of guessing
DO $$
DECLARE
  orphan_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO orphan_count FROM "product_variants" WHERE "branch_id" IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Found % product_variants rows without a determinable branch_id. Resolve or remove orphaned rows before enforcing NOT NULL.', orphan_count;
  END IF;
END $$;

ALTER TABLE "product_variants" ALTER COLUMN "branch_id" SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Replace global unique(sku) and unique(barcode) with branch-scoped unique constraints
DROP INDEX IF EXISTS "product_variants_sku_key";
DROP INDEX IF EXISTS "product_variants_barcode_key";

CREATE UNIQUE INDEX IF NOT EXISTS "product_variants_branch_id_sku_key"
  ON "product_variants"("branch_id", "sku");

CREATE UNIQUE INDEX IF NOT EXISTS "product_variants_branch_id_barcode_key"
  ON "product_variants"("branch_id", "barcode")
  WHERE "barcode" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "product_variants_branch_id_is_active_idx"
  ON "product_variants"("branch_id", "is_active");
