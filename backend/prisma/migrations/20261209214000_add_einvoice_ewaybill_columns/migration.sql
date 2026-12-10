-- Add E-Invoice (IRN) and E-Way Bill compliance columns to sales_invoices
ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "irn" TEXT,
  ADD COLUMN IF NOT EXISTS "ack_no" TEXT,
  ADD COLUMN IF NOT EXISTS "ack_date" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "signed_qr_code" TEXT,
  ADD COLUMN IF NOT EXISTS "irn_status" TEXT,
  ADD COLUMN IF NOT EXISTS "eway_bill_no" TEXT,
  ADD COLUMN IF NOT EXISTS "eway_bill_date" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "eway_bill_valid_upto" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "eway_bill_status" TEXT;

CREATE INDEX IF NOT EXISTS "sales_invoices_irn_idx" ON "sales_invoices" ("irn");
CREATE INDEX IF NOT EXISTS "sales_invoices_eway_bill_no_idx" ON "sales_invoices" ("eway_bill_no");
