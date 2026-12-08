-- Reversible Down Migration for 20261208_purchase_accounting_single_identity

BEGIN;

DROP TABLE IF EXISTS procurement_accounting_unmatched_audit;

ALTER TABLE purchase_payments
  DROP CONSTRAINT IF EXISTS fk_purchase_payments_journal_entry;

ALTER TABLE journal_lines
  DROP CONSTRAINT IF EXISTS fk_journal_lines_purchase_invoice,
  DROP CONSTRAINT IF EXISTS fk_journal_lines_grn;

ALTER TABLE journal_entries
  DROP CONSTRAINT IF EXISTS fk_journal_entries_purchase_invoice,
  DROP CONSTRAINT IF EXISTS fk_journal_entries_grn;

DROP INDEX IF EXISTS idx_purchase_payments_journal_entry_id;
DROP INDEX IF EXISTS idx_journal_lines_grn_id;
DROP INDEX IF EXISTS idx_journal_lines_purchase_invoice_id;
DROP INDEX IF EXISTS idx_journal_entries_grn_id;
DROP INDEX IF EXISTS idx_journal_entries_purchase_invoice_id;

ALTER TABLE journal_lines
  DROP COLUMN IF EXISTS grn_id,
  DROP COLUMN IF EXISTS purchase_invoice_id;

ALTER TABLE journal_entries
  DROP COLUMN IF EXISTS grn_id,
  DROP COLUMN IF EXISTS purchase_invoice_id;

DROP TABLE IF EXISTS _backup_20261208_purchase_payments;
DROP TABLE IF EXISTS _backup_20261208_purchase_invoices;
DROP TABLE IF EXISTS _backup_20261208_journal_lines;
DROP TABLE IF EXISTS _backup_20261208_journal_entries;

COMMIT;
