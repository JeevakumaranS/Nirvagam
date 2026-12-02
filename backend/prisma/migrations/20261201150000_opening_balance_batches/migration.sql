DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OpeningBalanceBatchStatus') THEN
    CREATE TYPE "OpeningBalanceBatchStatus" AS ENUM ('DRAFT', 'FINALIZED', 'REVERSED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "opening_balance_batches" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "business_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "opening_date" TIMESTAMP(3) NOT NULL,
  "status" "OpeningBalanceBatchStatus" NOT NULL DEFAULT 'DRAFT',
  "journal_entry_id" UUID,
  "created_by" UUID,
  "finalized_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "opening_balance_batches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opening_balance_batches_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "opening_balance_batches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "opening_balance_batches_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "opening_balance_lines" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "batch_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "party_type" TEXT,
  "party_id" UUID,
  CONSTRAINT "opening_balance_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opening_balance_lines_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "opening_balance_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "opening_balance_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "opening_balance_lines_amounts_check" CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0) AND ("debit" > 0 OR "credit" > 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS "opening_balance_batches_journal_entry_id_key" ON "opening_balance_batches" ("journal_entry_id");
CREATE UNIQUE INDEX IF NOT EXISTS "opening_balance_batches_business_branch_date_key" ON "opening_balance_batches" ("business_id", "branch_id", "opening_date");
CREATE INDEX IF NOT EXISTS "opening_balance_batches_business_status_idx" ON "opening_balance_batches" ("business_id", "status");
CREATE INDEX IF NOT EXISTS "opening_balance_lines_account_idx" ON "opening_balance_lines" ("account_id");
