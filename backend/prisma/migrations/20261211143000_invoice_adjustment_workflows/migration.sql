-- Add structured invoice adjustment & settlement columns for Sales Credit/Debit Notes,
-- Purchase Debit Notes, and Supplier Credit Notes Received

ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "reason_code" TEXT,
  ADD COLUMN IF NOT EXISTS "settlement_method" TEXT,
  ADD COLUMN IF NOT EXISTS "settlement_status" TEXT,
  ADD COLUMN IF NOT EXISTS "settled_amount" DECIMAL(15, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "gst_adjustment_eligible" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "physical_return" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "stock_disposition" TEXT,
  ADD COLUMN IF NOT EXISTS "return_branch_id" UUID,
  ADD COLUMN IF NOT EXISTS "return_date" TIMESTAMPTZ;

ALTER TABLE "purchase_returns"
  ADD COLUMN IF NOT EXISTS "note_type" TEXT NOT NULL DEFAULT 'PURCHASE_DEBIT_NOTE',
  ADD COLUMN IF NOT EXISTS "reason_code" TEXT,
  ADD COLUMN IF NOT EXISTS "reference_number" TEXT,
  ADD COLUMN IF NOT EXISTS "remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "supplier_note_number" TEXT,
  ADD COLUMN IF NOT EXISTS "supplier_note_date" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "attachment_url" TEXT,
  ADD COLUMN IF NOT EXISTS "physical_return" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "return_warehouse_id" UUID,
  ADD COLUMN IF NOT EXISTS "dispatch_date" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "transporter_details" TEXT,
  ADD COLUMN IF NOT EXISTS "settlement_method" TEXT,
  ADD COLUMN IF NOT EXISTS "settlement_status" TEXT NOT NULL DEFAULT 'UNSETTLED',
  ADD COLUMN IF NOT EXISTS "settled_amount" DECIMAL(15, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "gst_adjustment_eligible" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "round_off" DECIMAL(15, 2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "purchase_returns_purchase_invoice_id_idx" ON "purchase_returns" ("purchase_invoice_id");
CREATE INDEX IF NOT EXISTS "purchase_returns_note_type_idx" ON "purchase_returns" ("note_type");

ALTER TABLE "purchase_return_items"
  ADD COLUMN IF NOT EXISTS "hsn_code" TEXT,
  ADD COLUMN IF NOT EXISTS "discount_amount" DECIMAL(15, 2) NOT NULL DEFAULT 0;
