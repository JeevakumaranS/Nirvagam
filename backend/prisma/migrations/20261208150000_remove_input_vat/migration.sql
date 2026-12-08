-- Remove the obsolete VAT regime and Input VAT configuration.
-- Existing posted journal lines are preserved; the account is deleted only
-- when it has no journal history, so historical accounting remains balanced.

ALTER TABLE IF EXISTS "purchase_settings"
  DROP COLUMN IF EXISTS "input_vat_account_id",
  DROP COLUMN IF EXISTS "tax_regime";

ALTER TABLE IF EXISTS "purchase_orders" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "purchase_order_items" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "grns" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "grn_items" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "purchase_invoices" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "purchase_invoice_items" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "purchase_returns" DROP COLUMN IF EXISTS "vat_amount";
ALTER TABLE IF EXISTS "purchase_return_items" DROP COLUMN IF EXISTS "vat_amount";

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PurchaseTaxRegime') THEN
    DROP TYPE "PurchaseTaxRegime";
  END IF;
END $$;

DELETE FROM "chart_of_accounts" account
WHERE account."system_key" = 'INPUT_VAT'
  AND NOT EXISTS (
    SELECT 1
    FROM "journal_lines" line
    WHERE line."account_id" = account."id"
  );
