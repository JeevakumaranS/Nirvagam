-- Rollback script for 20261216140000_branch_isolation_schema_hardening
DROP INDEX IF EXISTS "in_app_notifications_branch_id_idx";
DROP INDEX IF EXISTS "expenses_branch_id_idx";
DROP INDEX IF EXISTS "bank_statements_branch_id_idx";

ALTER TABLE "purchase_attachments" DROP CONSTRAINT IF EXISTS "purchase_attachments_branch_id_fkey";
ALTER TABLE "approval_requests" DROP CONSTRAINT IF EXISTS "approval_requests_branch_id_fkey";
ALTER TABLE "approval_rules" DROP CONSTRAINT IF EXISTS "approval_rules_branch_id_fkey";
ALTER TABLE "in_app_notifications" DROP CONSTRAINT IF EXISTS "in_app_notifications_branch_id_fkey";
ALTER TABLE "doc_sequences" DROP CONSTRAINT IF EXISTS "doc_sequences_branch_id_fkey";
ALTER TABLE "document_number_series" DROP CONSTRAINT IF EXISTS "document_number_series_branch_id_fkey";
ALTER TABLE "document_number_series" ALTER COLUMN "branch_id" DROP NOT NULL;
ALTER TABLE "document_sequences" DROP CONSTRAINT IF EXISTS "document_sequences_branch_id_fkey";

DROP INDEX IF EXISTS "bank_statements_business_id_branch_id_bank_account_id_start_end_hash_key";
DROP INDEX IF EXISTS "purchase_payments_branch_id_idempotency_key_key";
DROP INDEX IF EXISTS "purchase_invoices_branch_id_idempotency_key_key";
DROP INDEX IF EXISTS "purchase_invoices_branch_id_doc_no_key";
DROP INDEX IF EXISTS "grn_branch_id_doc_no_key";
DROP INDEX IF EXISTS "purchase_orders_branch_id_doc_no_key";
DROP INDEX IF EXISTS "purchase_requests_branch_id_doc_no_key";
DROP INDEX IF EXISTS "stock_movements_branch_id_idempotency_key_key";
DROP INDEX IF EXISTS "journal_entries_branch_id_idempotency_key_key";
DROP INDEX IF EXISTS "journal_entries_branch_id_entry_number_key";

ALTER TABLE "journal_entries" ALTER COLUMN "branch_id" DROP NOT NULL;
ALTER TABLE "import_export_jobs" DROP CONSTRAINT IF EXISTS "import_export_jobs_branch_id_fkey";
ALTER TABLE "import_export_jobs" DROP COLUMN IF EXISTS "branch_id";
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_branch_id_fkey";
ALTER TABLE "audit_logs" DROP COLUMN IF EXISTS "branch_id";
ALTER TABLE "recurring_incomes" DROP CONSTRAINT IF EXISTS "recurring_incomes_branch_id_fkey";
ALTER TABLE "recurring_incomes" DROP COLUMN IF EXISTS "branch_id";
ALTER TABLE "eway_bills" DROP CONSTRAINT IF EXISTS "eway_bills_branch_id_fkey";
ALTER TABLE "eway_bills" DROP COLUMN IF EXISTS "branch_id";
