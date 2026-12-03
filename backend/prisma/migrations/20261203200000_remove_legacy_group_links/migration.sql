ALTER TABLE "chart_of_accounts"
DROP CONSTRAINT IF EXISTS "chart_of_accounts_custom_group_id_fkey";

DROP INDEX IF EXISTS "chart_of_accounts_custom_group_id_idx";

ALTER TABLE "chart_of_accounts"
DROP COLUMN IF EXISTS "custom_group_id";

DROP TABLE IF EXISTS "custom_account_groups";
