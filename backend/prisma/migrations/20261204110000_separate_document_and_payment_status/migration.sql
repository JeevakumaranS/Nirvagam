-- CreateEnum (idempotent in current schema)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'DocumentStatus' AND n.nspname = current_schema()
  ) THEN
    CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'PaymentStatus' AND n.nspname = current_schema()
  ) THEN
    CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');
  END IF;
END $$;

-- AlterTable: add new status & lifecycle columns
ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "document_status" "DocumentStatus" NOT NULL DEFAULT 'POSTED',
  ADD COLUMN IF NOT EXISTS "payment_status" "PaymentStatus",
  ADD COLUMN IF NOT EXISTS "is_recurring_active" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancellation_reason" TEXT;

-- Backfill from legacy status column if present, then drop legacy column
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'sales_invoices' AND column_name = 'status'
  ) THEN
    UPDATE "sales_invoices"
    SET "document_status" = CASE
      WHEN "status"::text = 'DRAFT' THEN 'DRAFT'::"DocumentStatus"
      WHEN "status"::text = 'CANCELLED' THEN 'CANCELLED'::"DocumentStatus"
      ELSE 'POSTED'::"DocumentStatus"
    END;

    UPDATE "sales_invoices"
    SET "payment_status" = CASE
      WHEN "status"::text = 'PAID' OR "paid_amount" >= "grand_total" THEN 'PAID'::"PaymentStatus"
      WHEN "status"::text = 'PARTIALLY_PAID' OR "paid_amount" > 0 THEN 'PARTIALLY_PAID'::"PaymentStatus"
      ELSE 'UNPAID'::"PaymentStatus"
    END
    WHERE "invoice_type"::text IN ('TAX_INVOICE', 'BILL_OF_SUPPLY', 'NON_GST', 'POS_RECEIPT', 'DEBIT_NOTE')
      AND "document_status" = 'POSTED'::"DocumentStatus";

    UPDATE "sales_invoices"
    SET "is_recurring_active" = ("status"::text <> 'CANCELLED')
    WHERE "invoice_type"::text = 'RECURRING_INVOICE';

    ALTER TABLE "sales_invoices" DROP COLUMN "status";
  END IF;
END $$;

-- Drop legacy InvoiceStatus enum in current schema only if nothing else depends on it
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'InvoiceStatus' AND n.nspname = current_schema()
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace cn ON cn.oid = c.relnamespace
    JOIN pg_type t ON a.atttypid = t.oid
    WHERE t.typname = 'InvoiceStatus'
      AND cn.nspname = current_schema()
      AND a.attnum > 0
      AND NOT a.attisdropped
  ) THEN
    DROP TYPE "InvoiceStatus";
  END IF;
END $$;
