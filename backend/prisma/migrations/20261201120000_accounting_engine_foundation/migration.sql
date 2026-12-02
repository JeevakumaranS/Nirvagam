-- Accounting engine foundation. All changes are additive and tenant-safe.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'JournalEntryStatus') THEN
    CREATE TYPE "JournalEntryStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'POSTED', 'REVERSED');
  END IF;
END $$;

ALTER TABLE "chart_of_accounts"
  ADD COLUMN IF NOT EXISTS "system_key" TEXT,
  ADD COLUMN IF NOT EXISTS "parent_id" UUID,
  ADD COLUMN IF NOT EXISTS "is_cash" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "is_bank" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "journal_entries"
  ADD COLUMN IF NOT EXISTS "branch_id" UUID,
  ADD COLUMN IF NOT EXISTS "source_type" TEXT,
  ADD COLUMN IF NOT EXISTS "source_id" UUID,
  ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT,
  ADD COLUMN IF NOT EXISTS "status" "JournalEntryStatus" NOT NULL DEFAULT 'POSTED',
  ADD COLUMN IF NOT EXISTS "reversal_of_id" UUID,
  ADD COLUMN IF NOT EXISTS "reversed_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "created_by" UUID,
  ADD COLUMN IF NOT EXISTS "approved_by" UUID,
  ADD COLUMN IF NOT EXISTS "posted_by" UUID;

ALTER TABLE "journal_lines"
  ADD COLUMN IF NOT EXISTS "party_type" TEXT,
  ADD COLUMN IF NOT EXISTS "party_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chart_of_accounts_parent_id_fkey') THEN
    ALTER TABLE "chart_of_accounts"
      ADD CONSTRAINT "chart_of_accounts_parent_id_fkey"
      FOREIGN KEY ("parent_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'journal_entries_branch_id_fkey') THEN
    ALTER TABLE "journal_entries"
      ADD CONSTRAINT "journal_entries_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'journal_entries_reversal_of_id_fkey') THEN
    ALTER TABLE "journal_entries"
      ADD CONSTRAINT "journal_entries_reversal_of_id_fkey"
      FOREIGN KEY ("reversal_of_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "chart_of_accounts_business_id_system_key_key"
  ON "chart_of_accounts" ("business_id", "system_key")
  WHERE "system_key" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_business_id_entry_number_key"
  ON "journal_entries" ("business_id", "entry_number");
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_business_id_idempotency_key_key"
  ON "journal_entries" ("business_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "chart_of_accounts_business_id_parent_id_idx"
  ON "chart_of_accounts" ("business_id", "parent_id");
CREATE INDEX IF NOT EXISTS "journal_entries_business_id_date_status_idx"
  ON "journal_entries" ("business_id", "date", "status");
CREATE INDEX IF NOT EXISTS "journal_entries_business_id_branch_id_date_idx"
  ON "journal_entries" ("business_id", "branch_id", "date");
CREATE INDEX IF NOT EXISTS "journal_entries_business_id_source_type_source_id_idx"
  ON "journal_entries" ("business_id", "source_type", "source_id");
CREATE INDEX IF NOT EXISTS "journal_lines_party_type_party_id_idx"
  ON "journal_lines" ("party_type", "party_id");

ALTER TABLE "journal_lines"
  DROP CONSTRAINT IF EXISTS "journal_lines_amounts_check";
ALTER TABLE "journal_lines"
  ADD CONSTRAINT "journal_lines_amounts_check"
  CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0) AND ("debit" > 0 OR "credit" > 0));

-- Idempotently attach stable mapping keys to existing system accounts.
WITH defaults (code, system_key, is_cash, is_bank) AS (
  VALUES
    ('1000', 'BANK_DEFAULT', FALSE, TRUE), ('1010', 'CASH_DEFAULT', TRUE, FALSE),
    ('1020', 'INVENTORY', FALSE, FALSE), ('1030', 'AR_CONTROL', FALSE, FALSE),
    ('1051', 'INPUT_CGST', FALSE, FALSE), ('1052', 'INPUT_SGST', FALSE, FALSE),
    ('1053', 'INPUT_IGST', FALSE, FALSE), ('1054', 'INPUT_VAT', FALSE, FALSE),
    ('2010', 'AP_CONTROL', FALSE, FALSE), ('2015', 'GRN_CLEARING', FALSE, FALSE),
    ('2020', 'SUPPLIER_ADVANCE', FALSE, FALSE), ('2021', 'OUTPUT_CGST', FALSE, FALSE),
    ('2022', 'OUTPUT_SGST', FALSE, FALSE), ('2023', 'OUTPUT_IGST', FALSE, FALSE),
    ('3010', 'CAPITAL', FALSE, FALSE), ('3020', 'RETAINED_EARNINGS', FALSE, FALSE),
    ('4010', 'SALES_REVENUE', FALSE, FALSE), ('4020', 'SERVICE_INCOME', FALSE, FALSE),
    ('5010', 'COGS', FALSE, FALSE), ('5020', 'PURCHASES', FALSE, FALSE),
    ('5025', 'PURCHASE_VARIANCE', FALSE, FALSE), ('5030', 'DISCOUNT_RECEIVED', FALSE, FALSE),
    ('5040', 'FREIGHT_INWARD', FALSE, FALSE), ('5045', 'PURCHASE_CHARGES', FALSE, FALSE),
    ('5050', 'ELECTRICITY', FALSE, FALSE), ('5090', 'ROUNDING', FALSE, FALSE)
)
UPDATE "chart_of_accounts" account
SET "system_key" = COALESCE(account."system_key", defaults.system_key),
    "is_cash" = account."is_cash" OR defaults.is_cash,
    "is_bank" = account."is_bank" OR defaults.is_bank,
    "updated_at" = CURRENT_TIMESTAMP
FROM defaults
WHERE account."code" = defaults.code AND account."is_system" = TRUE;

-- Provision any missing universal system accounts for existing businesses.
WITH defaults (code, name, account_group, sub_group, system_key, is_cash, is_bank) AS (
  VALUES
    ('1000', 'Business Bank', 'ASSET', 'Bank', 'BANK_DEFAULT', FALSE, TRUE),
    ('1010', 'Cash on Hand', 'ASSET', 'Cash', 'CASH_DEFAULT', TRUE, FALSE),
    ('1020', 'Inventory', 'ASSET', 'Inventory', 'INVENTORY', FALSE, FALSE),
    ('1030', 'Accounts Receivable', 'ASSET', 'AR', 'AR_CONTROL', FALSE, FALSE),
    ('1051', 'Input CGST', 'ASSET', 'Input GST', 'INPUT_CGST', FALSE, FALSE),
    ('1052', 'Input SGST', 'ASSET', 'Input GST', 'INPUT_SGST', FALSE, FALSE),
    ('1053', 'Input IGST', 'ASSET', 'Input GST', 'INPUT_IGST', FALSE, FALSE),
    ('1054', 'Input VAT', 'ASSET', 'Input GST', 'INPUT_VAT', FALSE, FALSE),
    ('2010', 'Accounts Payable', 'LIABILITY', 'AP', 'AP_CONTROL', FALSE, FALSE),
    ('2015', 'GRN Clearing / Accrual', 'LIABILITY', 'GRN Clearing', 'GRN_CLEARING', FALSE, FALSE),
    ('2020', 'Supplier Advances', 'ASSET', 'Advances', 'SUPPLIER_ADVANCE', FALSE, FALSE),
    ('2021', 'Output CGST', 'LIABILITY', 'GST Payable', 'OUTPUT_CGST', FALSE, FALSE),
    ('2022', 'Output SGST', 'LIABILITY', 'GST Payable', 'OUTPUT_SGST', FALSE, FALSE),
    ('2023', 'Output IGST', 'LIABILITY', 'GST Payable', 'OUTPUT_IGST', FALSE, FALSE),
    ('3010', 'Capital Account', 'EQUITY', 'Capital', 'CAPITAL', FALSE, FALSE),
    ('3020', 'Retained Earnings', 'EQUITY', 'Retained Earnings', 'RETAINED_EARNINGS', FALSE, FALSE),
    ('4010', 'Sales Revenue', 'INCOME', 'Sales', 'SALES_REVENUE', FALSE, FALSE),
    ('4020', 'Service Income', 'INCOME', 'Service Income', 'SERVICE_INCOME', FALSE, FALSE),
    ('5010', 'Cost of Goods Sold (COGS)', 'EXPENSE', 'COGS', 'COGS', FALSE, FALSE),
    ('5020', 'Purchase Expenses', 'EXPENSE', 'Purchases', 'PURCHASES', FALSE, FALSE),
    ('5025', 'Purchase Price Variance', 'EXPENSE', 'Purchases', 'PURCHASE_VARIANCE', FALSE, FALSE),
    ('5030', 'Purchase Discounts', 'INCOME', 'Other Income', 'DISCOUNT_RECEIVED', FALSE, FALSE),
    ('5040', 'Freight Inward', 'EXPENSE', 'Transport', 'FREIGHT_INWARD', FALSE, FALSE),
    ('5045', 'Purchase Additional Charges', 'EXPENSE', 'Purchases', 'PURCHASE_CHARGES', FALSE, FALSE),
    ('5050', 'Electricity Charges', 'EXPENSE', 'Electricity', 'ELECTRICITY', FALSE, FALSE),
    ('5090', 'Round-off Account', 'EXPENSE', 'Other Expenses', 'ROUNDING', FALSE, FALSE)
)
INSERT INTO "chart_of_accounts" (
  "id", "business_id", "code", "name", "group", "sub_group", "system_key", "is_cash", "is_bank",
  "is_system", "is_active", "created_at", "updated_at"
)
SELECT uuidv7(), b."id", d.code, d.name, d.account_group::"AccountGroup", d.sub_group, d.system_key,
       d.is_cash, d.is_bank, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "businesses" b CROSS JOIN defaults d
WHERE NOT EXISTS (
  SELECT 1 FROM "chart_of_accounts" existing
  WHERE existing."business_id" = b."id" AND existing."code" = d.code
);

