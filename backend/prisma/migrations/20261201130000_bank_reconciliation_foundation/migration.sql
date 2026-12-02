-- Persistent bank statement import and reconciliation foundation.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BankStatementStatus') THEN
    CREATE TYPE "BankStatementStatus" AS ENUM ('IMPORTED', 'FINALIZED', 'REOPENED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "bank_statements" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "business_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "bank_account_id" UUID NOT NULL,
  "statement_start" TIMESTAMP(3) NOT NULL,
  "statement_end" TIMESTAMP(3) NOT NULL,
  "opening_balance" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "closing_balance" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "import_hash" TEXT NOT NULL,
  "status" "BankStatementStatus" NOT NULL DEFAULT 'IMPORTED',
  "created_by" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bank_statements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bank_statements_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "bank_statements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bank_statements_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "bank_statement_lines" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "statement_id" UUID NOT NULL,
  "transaction_date" TIMESTAMP(3) NOT NULL,
  "description" TEXT NOT NULL,
  "reference" TEXT,
  "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "line_hash" TEXT NOT NULL,
  "matched_journal_entry_id" UUID,
  "is_matched" BOOLEAN NOT NULL DEFAULT FALSE,
  "is_locked" BOOLEAN NOT NULL DEFAULT FALSE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bank_statement_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bank_statement_lines_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "bank_statements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "bank_statement_lines_amounts_check" CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS "bank_statements_import_key" ON "bank_statements" ("business_id", "bank_account_id", "statement_start", "statement_end", "import_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "bank_statement_lines_statement_id_line_hash_key" ON "bank_statement_lines" ("statement_id", "line_hash");
CREATE INDEX IF NOT EXISTS "bank_statements_account_period_idx" ON "bank_statements" ("business_id", "bank_account_id", "statement_start", "statement_end");
CREATE INDEX IF NOT EXISTS "bank_statement_lines_statement_date_idx" ON "bank_statement_lines" ("statement_id", "transaction_date");
CREATE INDEX IF NOT EXISTS "bank_statement_lines_matched_journal_idx" ON "bank_statement_lines" ("matched_journal_entry_id");
