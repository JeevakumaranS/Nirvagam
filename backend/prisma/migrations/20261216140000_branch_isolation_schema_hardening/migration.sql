-- Phase 5: Branch Isolation Schema Hardening (Safe, Idempotent, Reversible)

-- 1. Add branch_id to eway_bills (backfilled from sales_invoices)
ALTER TABLE "eway_bills" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
UPDATE "eway_bills" ew
SET "branch_id" = COALESCE(
  (SELECT si."branch_id" FROM "sales_invoices" si WHERE si."id" = ew."source_document_id" LIMIT 1),
  (SELECT b."id" FROM "branches" b WHERE b."business_id" = ew."organization_id" ORDER BY b."is_head_office" DESC, b."created_at" ASC LIMIT 1)
)
WHERE ew."branch_id" IS NULL;
ALTER TABLE "eway_bills" ALTER COLUMN "branch_id" SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "eway_bills_branch_id_idx" ON "eway_bills"("branch_id");

-- 2. Add branch_id to recurring_incomes (backfilled from category_account)
ALTER TABLE "recurring_incomes" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
UPDATE "recurring_incomes" ri
SET "branch_id" = COALESCE(
  (SELECT coa."branch_id" FROM "chart_of_accounts" coa WHERE coa."id" = ri."category_account_id" LIMIT 1),
  (SELECT b."id" FROM "branches" b WHERE b."business_id" = ri."business_id" ORDER BY b."is_head_office" DESC, b."created_at" ASC LIMIT 1)
)
WHERE ri."branch_id" IS NULL;
ALTER TABLE "recurring_incomes" ALTER COLUMN "branch_id" SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE "recurring_incomes" ADD CONSTRAINT "recurring_incomes_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "recurring_incomes_branch_id_idx" ON "recurring_incomes"("branch_id");

-- 3. Add nullable branch_id to audit_logs & import_export_jobs
ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
DO $$ BEGIN
  ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "audit_logs_branch_id_idx" ON "audit_logs"("branch_id");

ALTER TABLE "import_export_jobs" ADD COLUMN IF NOT EXISTS "branch_id" UUID;
DO $$ BEGIN
  ALTER TABLE "import_export_jobs" ADD CONSTRAINT "import_export_jobs_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "import_export_jobs_branch_id_idx" ON "import_export_jobs"("branch_id");

-- 4. journal_entries: backfill any NULL branch_id -> NOT NULL, scope unique constraints by branch_id
UPDATE "journal_entries" je
SET "branch_id" = (
  SELECT b."id" FROM "branches" b WHERE b."business_id" = je."business_id" ORDER BY b."is_head_office" DESC, b."created_at" ASC LIMIT 1
)
WHERE je."branch_id" IS NULL;
ALTER TABLE "journal_entries" ALTER COLUMN "branch_id" SET NOT NULL;
DROP INDEX IF EXISTS "journal_entries_business_id_entry_number_key";
DROP INDEX IF EXISTS "journal_entries_business_id_idempotency_key_key";
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_branch_id_entry_number_key" ON "journal_entries"("branch_id", "entry_number");
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_branch_id_idempotency_key_key" ON "journal_entries"("branch_id", "idempotency_key");

-- 5. Scope unique constraints by branch_id
DROP INDEX IF EXISTS "stock_movements_idempotency_key_key";
CREATE UNIQUE INDEX IF NOT EXISTS "stock_movements_branch_id_idempotency_key_key" ON "stock_movements"("branch_id", "idempotency_key");

DROP INDEX IF EXISTS "purchase_requests_doc_no_key";
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_requests_branch_id_doc_no_key" ON "purchase_requests"("branch_id", "doc_no");

DROP INDEX IF EXISTS "purchase_orders_doc_no_key";
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_orders_branch_id_doc_no_key" ON "purchase_orders"("branch_id", "doc_no");

DROP INDEX IF EXISTS "grn_doc_no_key";
CREATE UNIQUE INDEX IF NOT EXISTS "grn_branch_id_doc_no_key" ON "grn"("branch_id", "doc_no");

DROP INDEX IF EXISTS "purchase_invoices_doc_no_key";
DROP INDEX IF EXISTS "purchase_invoices_idempotency_key_key";
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoices_branch_id_doc_no_key" ON "purchase_invoices"("branch_id", "doc_no");
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoices_branch_id_idempotency_key_key" ON "purchase_invoices"("branch_id", "idempotency_key");

DROP INDEX IF EXISTS "purchase_payments_idempotency_key_key";
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_payments_branch_id_idempotency_key_key" ON "purchase_payments"("branch_id", "idempotency_key");

DROP INDEX IF EXISTS "bank_statements_business_id_bank_account_id_statement_start_key";
DROP INDEX IF EXISTS "bank_statements_business_id_bank_account_id_statement_sta_key";
CREATE UNIQUE INDEX IF NOT EXISTS "bank_statements_business_id_branch_id_bank_account_id_start_end_hash_key"
  ON "bank_statements"("business_id", "branch_id", "bank_account_id", "statement_start", "statement_end", "import_hash");

-- 6. Add missing FKs and indexes (deduplicate NULL-branch document_number_series rows before backfill)
DELETE FROM "document_number_series" dns
WHERE dns."branch_id" IS NULL
  AND EXISTS (
    SELECT 1 FROM "document_number_series" existing
    JOIN "branches" b ON b."id" = existing."branch_id"
    WHERE existing."business_id" = dns."business_id"
      AND existing."document_type" = dns."document_type"
      AND existing."branch_id" IS NOT NULL
  );

UPDATE "document_number_series" dns
SET "branch_id" = (
  SELECT b."id" FROM "branches" b WHERE b."business_id" = dns."business_id" ORDER BY b."is_head_office" DESC, b."created_at" ASC LIMIT 1
)
WHERE dns."branch_id" IS NULL;
ALTER TABLE "document_number_series" ALTER COLUMN "branch_id" SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "document_number_series" ADD CONSTRAINT "document_number_series_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "doc_sequences" ADD CONSTRAINT "doc_sequences_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "approval_rules" ADD CONSTRAINT "approval_rules_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "purchase_attachments" ADD CONSTRAINT "purchase_attachments_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "bank_statements_branch_id_idx" ON "bank_statements"("branch_id");
CREATE INDEX IF NOT EXISTS "expenses_branch_id_idx" ON "expenses"("branch_id");
CREATE INDEX IF NOT EXISTS "in_app_notifications_branch_id_idx" ON "in_app_notifications"("branch_id");
