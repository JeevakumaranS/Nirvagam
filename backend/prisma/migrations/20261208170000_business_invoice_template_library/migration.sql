CREATE TABLE "business_invoice_templates" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "file_format" TEXT NOT NULL,
    "css" TEXT NOT NULL,
    "configuration" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "business_invoice_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "business_invoice_templates_business_id_fkey"
        FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "business_invoice_templates_business_id_created_at_idx"
    ON "business_invoice_templates"("business_id", "created_at");

WITH migrated AS (
    INSERT INTO "business_invoice_templates" (
        "business_id",
        "name",
        "description",
        "file_format",
        "css"
    )
    SELECT
        "id",
        COALESCE(NULLIF("custom_invoice_template_name", ''), 'Imported Template'),
        'Migrated from the previous custom invoice template',
        'HTML_CSS',
        "custom_invoice_template_css"
    FROM "businesses"
    WHERE "custom_invoice_template_css" IS NOT NULL
      AND "custom_invoice_template_css" <> ''
    RETURNING "business_id", "id"
)
UPDATE "businesses" AS business
SET "invoice_template" = 'CUSTOM:' || migrated."id"::TEXT
FROM migrated
WHERE business."id" = migrated."business_id"
  AND business."invoice_template" = 'CUSTOM';

UPDATE "businesses"
SET "invoice_template" = 'MODERN_CLASSIC'
WHERE "invoice_template" = 'CUSTOM';

ALTER TABLE "businesses"
    DROP COLUMN IF EXISTS "custom_invoice_template_name",
    DROP COLUMN IF EXISTS "custom_invoice_template_css";
