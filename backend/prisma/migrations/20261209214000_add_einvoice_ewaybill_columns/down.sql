-- Rollback E-Invoice and E-Way Bill columns from sales_invoices
DROP INDEX IF EXISTS "sales_invoices_eway_bill_no_idx";
DROP INDEX IF EXISTS "sales_invoices_irn_idx";

ALTER TABLE "sales_invoices"
  DROP COLUMN IF EXISTS "eway_bill_status",
  DROP COLUMN IF EXISTS "eway_bill_valid_upto",
  DROP COLUMN IF EXISTS "eway_bill_date",
  DROP COLUMN IF EXISTS "eway_bill_no",
  DROP COLUMN IF EXISTS "irn_status",
  DROP COLUMN IF EXISTS "signed_qr_code",
  DROP COLUMN IF EXISTS "ack_date",
  DROP COLUMN IF EXISTS "ack_no",
  DROP COLUMN IF EXISTS "irn";
