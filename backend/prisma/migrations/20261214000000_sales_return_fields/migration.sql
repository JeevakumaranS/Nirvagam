-- Add Sales Return tracking & per-line condition fields
ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "return_status" TEXT;

ALTER TABLE "sales_invoice_items"
  ADD COLUMN IF NOT EXISTS "returned_quantity" DECIMAL(14, 3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "item_condition" TEXT;
