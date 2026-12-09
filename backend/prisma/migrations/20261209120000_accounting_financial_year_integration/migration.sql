-- Accounting-only Financial Year foundation.
-- Existing fiscal periods and journals remain valid while references are backfilled.

CREATE TABLE "financial_years" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "closed_at" TIMESTAMP(3),
    "closed_by" UUID,
    "close_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "financial_years_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "financial_years_business_id_name_key" ON "financial_years"("business_id", "name");
CREATE INDEX "financial_years_business_id_start_date_end_date_idx" ON "financial_years"("business_id", "start_date", "end_date");

ALTER TABLE "fiscal_periods" ADD COLUMN "financial_year_id" UUID;
ALTER TABLE "journal_entries" ADD COLUMN "financial_year_id" UUID;
ALTER TABLE "opening_balance_batches" ADD COLUMN "financial_year_id" UUID;

INSERT INTO "financial_years" ("business_id", "name", "start_date", "end_date", "is_closed", "is_active", "updated_at")
SELECT "business_id", split_part("name", ' · ', 1), min("start_date"), max("end_date"), bool_and("is_locked"), bool_or("is_active"), CURRENT_TIMESTAMP
FROM "fiscal_periods"
GROUP BY "business_id", split_part("name", ' · ', 1)
ON CONFLICT ("business_id", "name") DO UPDATE SET
  "start_date" = LEAST("financial_years"."start_date", EXCLUDED."start_date"),
  "end_date" = GREATEST("financial_years"."end_date", EXCLUDED."end_date"),
  "is_closed" = ("financial_years"."is_closed" OR EXCLUDED."is_closed"),
  "is_active" = ("financial_years"."is_active" OR EXCLUDED."is_active"),
  "updated_at" = CURRENT_TIMESTAMP;

UPDATE "fiscal_periods" p
SET "financial_year_id" = fy."id"
FROM "financial_years" fy
WHERE fy."business_id" = p."business_id"
  AND fy."name" = split_part(p."name", ' · ', 1);

UPDATE "journal_entries" j
SET "financial_year_id" = fy."id"
FROM "financial_years" fy
WHERE fy."business_id" = j."business_id"
  AND j."date" >= fy."start_date"
  AND j."date" <= fy."end_date";

UPDATE "opening_balance_batches" b
SET "financial_year_id" = fy."id"
FROM "financial_years" fy
WHERE fy."business_id" = b."business_id"
  AND b."opening_date" >= fy."start_date"
  AND b."opening_date" <= fy."end_date";

CREATE INDEX "fiscal_periods_business_id_financial_year_id_start_date_idx" ON "fiscal_periods"("business_id", "financial_year_id", "start_date");
CREATE INDEX "journal_entries_business_id_financial_year_id_date_idx" ON "journal_entries"("business_id", "financial_year_id", "date");
CREATE INDEX "opening_balance_batches_business_id_financial_year_id_idx" ON "opening_balance_batches"("business_id", "financial_year_id");

ALTER TABLE "financial_years" ADD CONSTRAINT "financial_years_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fiscal_periods" ADD CONSTRAINT "fiscal_periods_financial_year_id_fkey" FOREIGN KEY ("financial_year_id") REFERENCES "financial_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_financial_year_id_fkey" FOREIGN KEY ("financial_year_id") REFERENCES "financial_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "opening_balance_batches" ADD CONSTRAINT "opening_balance_batches_financial_year_id_fkey" FOREIGN KEY ("financial_year_id") REFERENCES "financial_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
