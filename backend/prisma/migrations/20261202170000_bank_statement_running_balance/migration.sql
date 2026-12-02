ALTER TABLE IF EXISTS "bank_statement_lines"
  ADD COLUMN IF NOT EXISTS "running_balance" DECIMAL(15, 2);
