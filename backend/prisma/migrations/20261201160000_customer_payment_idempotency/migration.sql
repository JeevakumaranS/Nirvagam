ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "payments_branch_id_idempotency_key_key"
  ON "payments" ("branch_id", "idempotency_key");
