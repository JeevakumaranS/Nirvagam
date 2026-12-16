CREATE TABLE IF NOT EXISTS "eway_bills" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "source_document_type" TEXT NOT NULL,
    "source_document_id" UUID NOT NULL,
    "sample_reference_number" TEXT NOT NULL,
    "generation_mode" TEXT NOT NULL DEFAULT 'MOCK',
    "status" TEXT NOT NULL DEFAULT 'SAMPLE_GENERATED',
    "document_snapshot" JSONB NOT NULL,
    "transport_details" JSONB NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eway_bills_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "eway_bills_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "eway_bills_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "sales_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eway_bills_organization_id_sample_reference_number_key"
    ON "eway_bills"("organization_id", "sample_reference_number");

CREATE INDEX IF NOT EXISTS "eway_bills_organization_id_source_document_id_generated_at_idx"
    ON "eway_bills"("organization_id", "source_document_id", "generated_at");

CREATE INDEX IF NOT EXISTS "eway_bills_organization_id_status_idx"
    ON "eway_bills"("organization_id", "status");
