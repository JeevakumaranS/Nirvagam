ALTER TABLE "sales_invoices"
ADD COLUMN "income_account_id" UUID;

WITH "income_lines" AS (
  SELECT DISTINCT ON (line."journal_entry_id")
    line."journal_entry_id",
    line."account_id"
  FROM "journal_lines" AS line
  INNER JOIN "chart_of_accounts" AS account
    ON account."id" = line."account_id"
  WHERE account."group" = 'INCOME'
    AND (line."debit" > 0 OR line."credit" > 0)
  ORDER BY line."journal_entry_id", line."id"
)
UPDATE "sales_invoices" AS invoice
SET "income_account_id" = income_line."account_id"
FROM "income_lines" AS income_line
WHERE invoice."journal_entry_id" = income_line."journal_entry_id";

CREATE INDEX "sales_invoices_income_account_id_idx"
ON "sales_invoices"("income_account_id");

ALTER TABLE "sales_invoices"
ADD CONSTRAINT "sales_invoices_income_account_id_fkey"
FOREIGN KEY ("income_account_id") REFERENCES "chart_of_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
