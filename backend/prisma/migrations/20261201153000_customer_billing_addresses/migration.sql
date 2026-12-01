ALTER TABLE "customers"
ADD COLUMN "billing_addresses" JSONB NOT NULL DEFAULT '[]'::jsonb;
