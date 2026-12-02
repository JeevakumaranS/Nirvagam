ALTER TABLE "sales_invoices"
ADD COLUMN IF NOT EXISTS "billing_address" TEXT;
