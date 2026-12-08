-- Forward Migration: Add chain_id, doc_no, doc_sequences, line links, and indexes.
-- Safe to run on populated databases (backfills existing PR -> PO -> GRN -> Invoice chains).

CREATE TABLE IF NOT EXISTS "doc_sequences" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "business_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "doc_type" TEXT NOT NULL,
  "fy" TEXT NOT NULL,
  "last_no" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "doc_sequences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "doc_sequences_business_branch_type_fy_key" UNIQUE ("business_id", "branch_id", "doc_type", "fy")
);

ALTER TABLE "purchase_requests"
  ADD COLUMN IF NOT EXISTS "chain_id" UUID,
  ADD COLUMN IF NOT EXISTS "doc_no" TEXT;

ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "chain_id" UUID,
  ADD COLUMN IF NOT EXISTS "doc_no" TEXT;

ALTER TABLE "purchase_order_items"
  ADD COLUMN IF NOT EXISTS "source_pr_item_id" UUID;

ALTER TABLE "grn"
  ADD COLUMN IF NOT EXISTS "chain_id" UUID,
  ADD COLUMN IF NOT EXISTS "doc_no" TEXT;

ALTER TABLE "purchase_invoices"
  ADD COLUMN IF NOT EXISTS "chain_id" UUID,
  ADD COLUMN IF NOT EXISTS "doc_no" TEXT,
  ADD COLUMN IF NOT EXISTS "grn_id" UUID;

-- 1. Backfill chain_id from root PRs
UPDATE "purchase_requests"
SET "chain_id" = COALESCE("chain_id", "id");

-- 2. Propagate chain_id to POs (from PR if linked, otherwise PO's own id)
UPDATE "purchase_orders" po
SET "chain_id" = COALESCE(
  po."chain_id",
  (SELECT pr."chain_id" FROM "purchase_requests" pr WHERE pr."id" = po."purchase_request_id"),
  po."id"
);

-- 3. Propagate chain_id to GRNs (from PO if linked, otherwise GRN's own id)
UPDATE "grn" g
SET "chain_id" = COALESCE(
  g."chain_id",
  (SELECT po."chain_id" FROM "purchase_orders" po WHERE po."id" = g."purchase_order_id"),
  g."id"
);

-- 4. Backfill purchase_invoices.grn_id from purchase_invoice_grn link table and propagate chain_id
UPDATE "purchase_invoices" pi
SET "grn_id" = COALESCE(
  pi."grn_id",
  (SELECT pig."grn_id" FROM "purchase_invoice_grn" pig WHERE pig."purchase_invoice_id" = pi."id" LIMIT 1)
);

UPDATE "purchase_invoices" pi
SET "chain_id" = COALESCE(
  pi."chain_id",
  (SELECT g."chain_id" FROM "grn" g WHERE g."id" = pi."grn_id"),
  (SELECT po."chain_id" FROM "purchase_orders" po WHERE po."id" = pi."purchase_order_id"),
  pi."id"
);

-- 5. Keep existing posted doc_no values without renumbering; leave DRAFTs NULL
UPDATE "purchase_requests"
SET "doc_no" = "request_number"
WHERE "doc_no" IS NULL AND "status" <> 'DRAFT';

UPDATE "purchase_orders"
SET "doc_no" = "order_number"
WHERE "doc_no" IS NULL AND "status" <> 'DRAFT';

UPDATE "grn"
SET "doc_no" = "grn_number"
WHERE "doc_no" IS NULL AND "status" <> 'DRAFT';

UPDATE "purchase_invoices"
SET "doc_no" = "invoice_number"
WHERE "doc_no" IS NULL AND "status" <> 'DRAFT';

-- 6. Enforce NOT NULL and default on chain_id
ALTER TABLE "purchase_requests"
  ALTER COLUMN "chain_id" SET DEFAULT uuidv7(),
  ALTER COLUMN "chain_id" SET NOT NULL;

ALTER TABLE "purchase_orders"
  ALTER COLUMN "chain_id" SET DEFAULT uuidv7(),
  ALTER COLUMN "chain_id" SET NOT NULL;

ALTER TABLE "grn"
  ALTER COLUMN "chain_id" SET DEFAULT uuidv7(),
  ALTER COLUMN "chain_id" SET NOT NULL;

ALTER TABLE "purchase_invoices"
  ALTER COLUMN "chain_id" SET DEFAULT uuidv7(),
  ALTER COLUMN "chain_id" SET NOT NULL;

-- 7. Unique constraints on doc_no and indexes on chain_id + FK columns
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_requests_doc_no_key" ON "purchase_requests" ("doc_no");
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_orders_doc_no_key" ON "purchase_orders" ("doc_no");
CREATE UNIQUE INDEX IF NOT EXISTS "grn_doc_no_key" ON "grn" ("doc_no");
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoices_doc_no_key" ON "purchase_invoices" ("doc_no");

CREATE INDEX IF NOT EXISTS "purchase_requests_chain_id_idx" ON "purchase_requests" ("chain_id");
CREATE INDEX IF NOT EXISTS "purchase_orders_chain_id_idx" ON "purchase_orders" ("chain_id");
CREATE INDEX IF NOT EXISTS "purchase_orders_purchase_request_id_idx" ON "purchase_orders" ("purchase_request_id");
CREATE INDEX IF NOT EXISTS "purchase_order_items_source_pr_item_id_idx" ON "purchase_order_items" ("source_pr_item_id");
CREATE INDEX IF NOT EXISTS "grn_chain_id_idx" ON "grn" ("chain_id");
CREATE INDEX IF NOT EXISTS "grn_purchase_order_id_idx" ON "grn" ("purchase_order_id");
CREATE INDEX IF NOT EXISTS "grn_items_purchase_order_item_id_idx" ON "grn_items" ("purchase_order_item_id");
CREATE INDEX IF NOT EXISTS "purchase_invoices_chain_id_idx" ON "purchase_invoices" ("chain_id");
CREATE INDEX IF NOT EXISTS "purchase_invoices_purchase_order_id_idx" ON "purchase_invoices" ("purchase_order_id");
CREATE INDEX IF NOT EXISTS "purchase_invoices_grn_id_idx" ON "purchase_invoices" ("grn_id");
CREATE INDEX IF NOT EXISTS "purchase_invoice_items_grn_item_id_idx" ON "purchase_invoice_items" ("grn_item_id");
CREATE INDEX IF NOT EXISTS "purchase_invoice_items_purchase_order_item_id_idx" ON "purchase_invoice_items" ("purchase_order_item_id");
