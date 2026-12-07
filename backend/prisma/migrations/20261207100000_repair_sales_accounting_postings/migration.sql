-- Repair Sales & POS accounting links created before branch/source metadata
-- was added to the posting flow. This is intentionally idempotent.

UPDATE "journal_entries" AS je
SET
  "branch_id" = si."branch_id",
  "source_type" = COALESCE(je."source_type", 'SALES_INVOICE'),
  "source_id" = COALESCE(je."source_id", si."id")
FROM "sales_invoices" AS si
WHERE si."journal_entry_id" = je."id"
  AND (je."branch_id" IS NULL OR je."source_type" IS NULL OR je."source_id" IS NULL);

UPDATE "journal_lines" AS jl
SET
  "party_type" = 'CUSTOMER',
  "party_id" = si."customer_id"
FROM "journal_entries" AS je
     , "sales_invoices" AS si
     , "chart_of_accounts" AS coa
WHERE jl."journal_entry_id" = je."id"
  AND si."journal_entry_id" = je."id"
  AND coa."id" = jl."account_id"
  AND coa."system_key" = 'AR_CONTROL'
  AND (jl."party_type" IS NULL OR jl."party_id" IS NULL);
