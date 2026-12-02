CREATE TABLE IF NOT EXISTS "recurring_incomes" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "business_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "category_account_id" UUID NOT NULL,
  "payment_account_id" UUID NOT NULL,
  "payment_mode" TEXT NOT NULL DEFAULT 'BANK',
  "amount" DECIMAL(15, 2) NOT NULL,
  "frequency" TEXT NOT NULL DEFAULT 'MONTHLY',
  "start_date" TIMESTAMP(3) NOT NULL,
  "next_run_date" TIMESTAMP(3) NOT NULL,
  "last_generated_at" TIMESTAMP(3),
  "reference" TEXT,
  "notes" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recurring_incomes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recurring_incomes_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recurring_incomes_category_account_id_fkey" FOREIGN KEY ("category_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "recurring_incomes_payment_account_id_fkey" FOREIGN KEY ("payment_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "recurring_incomes_business_id_is_active_idx"
  ON "recurring_incomes"("business_id", "is_active");
