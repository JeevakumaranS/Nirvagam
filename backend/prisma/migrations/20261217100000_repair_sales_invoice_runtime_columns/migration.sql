-- Runtime compatibility repair for tenant schemas provisioned before the
-- latest sales invoice fields were included in the tenant migration chain.
-- Both columns are read by the dashboard, sales, reports, GST and POS flows.

ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "requested_advance" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "delivery_metadata" JSONB;
