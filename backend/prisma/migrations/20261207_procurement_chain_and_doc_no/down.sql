-- Rollback Migration: Remove chain_id, doc_no, doc_sequences, and added indexes.

DROP INDEX IF EXISTS "purchase_invoice_items_purchase_order_item_id_idx";
DROP INDEX IF EXISTS "purchase_invoice_items_grn_item_id_idx";
DROP INDEX IF EXISTS "purchase_invoices_grn_id_idx";
DROP INDEX IF EXISTS "purchase_invoices_purchase_order_id_idx";
DROP INDEX IF EXISTS "purchase_invoices_chain_id_idx";
DROP INDEX IF EXISTS "grn_items_purchase_order_item_id_idx";
DROP INDEX IF EXISTS "grn_purchase_order_id_idx";
DROP INDEX IF EXISTS "grn_chain_id_idx";
DROP INDEX IF EXISTS "purchase_order_items_source_pr_item_id_idx";
DROP INDEX IF EXISTS "purchase_orders_purchase_request_id_idx";
DROP INDEX IF EXISTS "purchase_orders_chain_id_idx";
DROP INDEX IF EXISTS "purchase_requests_chain_id_idx";

DROP INDEX IF EXISTS "purchase_invoices_doc_no_key";
DROP INDEX IF EXISTS "grn_doc_no_key";
DROP INDEX IF EXISTS "purchase_orders_doc_no_key";
DROP INDEX IF EXISTS "purchase_requests_doc_no_key";

ALTER TABLE "purchase_invoices"
  DROP COLUMN IF EXISTS "grn_id",
  DROP COLUMN IF EXISTS "doc_no",
  DROP COLUMN IF EXISTS "chain_id";

ALTER TABLE "grn"
  DROP COLUMN IF EXISTS "doc_no",
  DROP COLUMN IF EXISTS "chain_id";

ALTER TABLE "purchase_order_items"
  DROP COLUMN IF EXISTS "source_pr_item_id";

ALTER TABLE "purchase_orders"
  DROP COLUMN IF EXISTS "doc_no",
  DROP COLUMN IF EXISTS "chain_id";

ALTER TABLE "purchase_requests"
  DROP COLUMN IF EXISTS "doc_no",
  DROP COLUMN IF EXISTS "chain_id";

DROP TABLE IF EXISTS "doc_sequences";
