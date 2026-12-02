ALTER TABLE IF EXISTS "payment_allocations"
  ADD COLUMN IF NOT EXISTS "purchase_invoice_id" UUID;

DO $$
DECLARE
  allocations_table REGCLASS := to_regclass('"payment_allocations"');
BEGIN
  IF allocations_table IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'payment_allocations_purchase_invoice_id_fkey'
      AND conrelid = allocations_table
  ) THEN
    ALTER TABLE "payment_allocations"
      ADD CONSTRAINT "payment_allocations_purchase_invoice_id_fkey"
      FOREIGN KEY ("purchase_invoice_id")
      REFERENCES "purchase_invoices"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
