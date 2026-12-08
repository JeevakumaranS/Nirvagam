-- Reversible Migration: Link Accounting (journal_entries, journal_lines, purchase_payments)
-- to PurchaseInvoice & GRN via proper UUIDv7 foreign keys, snapshot existing data, and
-- record any unmatched accounting entries for manual review.

BEGIN;

-- 1. Snapshot / backup affected tables before modifying
CREATE TABLE IF NOT EXISTS _backup_20261208_journal_entries AS
  SELECT * FROM journal_entries;
CREATE TABLE IF NOT EXISTS _backup_20261208_journal_lines AS
  SELECT * FROM journal_lines;
CREATE TABLE IF NOT EXISTS _backup_20261208_purchase_invoices AS
  SELECT * FROM purchase_invoices;
CREATE TABLE IF NOT EXISTS _backup_20261208_purchase_payments AS
  SELECT * FROM purchase_payments;

-- 2. Add foreign key columns + indexes on journal_entries and journal_lines
ALTER TABLE journal_entries
  ADD COLUMN IF NOT EXISTS purchase_invoice_id UUID,
  ADD COLUMN IF NOT EXISTS grn_id UUID;

ALTER TABLE journal_lines
  ADD COLUMN IF NOT EXISTS purchase_invoice_id UUID,
  ADD COLUMN IF NOT EXISTS grn_id UUID;

CREATE INDEX IF NOT EXISTS idx_journal_entries_purchase_invoice_id
  ON journal_entries(purchase_invoice_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_grn_id
  ON journal_entries(grn_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_purchase_invoice_id
  ON journal_lines(purchase_invoice_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_grn_id
  ON journal_lines(grn_id);
CREATE INDEX IF NOT EXISTS idx_purchase_payments_journal_entry_id
  ON purchase_payments(journal_entry_id);

-- 3. Backfill purchase_invoice_id & grn_id on journal_entries
-- 3a. Direct link from purchase_invoices.journal_entry_id and grn.journal_entry_id
UPDATE journal_entries je
SET purchase_invoice_id = pi.id
FROM purchase_invoices pi
WHERE je.purchase_invoice_id IS NULL
  AND pi.journal_entry_id = je.id;

UPDATE journal_entries je
SET grn_id = g.id
FROM grn g
WHERE je.grn_id IS NULL
  AND g.journal_entry_id = je.id;

-- 3b. Link from purchase_payments -> purchase_payment_allocations (single-invoice payments)
WITH single_alloc AS (
  SELECT
    pp.journal_entry_id,
    MIN(ppa.purchase_invoice_id::text)::uuid AS purchase_invoice_id,
    COUNT(DISTINCT ppa.purchase_invoice_id) AS invoice_count
  FROM purchase_payments pp
  JOIN purchase_payment_allocations ppa ON ppa.purchase_payment_id = pp.id
  WHERE pp.journal_entry_id IS NOT NULL
  GROUP BY pp.journal_entry_id
)
UPDATE journal_entries je
SET purchase_invoice_id = sa.purchase_invoice_id
FROM single_alloc sa
WHERE je.purchase_invoice_id IS NULL
  AND je.id = sa.journal_entry_id
  AND sa.invoice_count = 1;

-- 3c. Extended backfill + unmatched audit when source_type / reversal_of_id columns exist
CREATE TABLE IF NOT EXISTS procurement_accounting_unmatched_audit (
  id UUID PRIMARY KEY DEFAULT uuidv7(),
  journal_entry_id UUID NOT NULL,
  business_id UUID NOT NULL,
  entry_number TEXT NOT NULL,
  source_type TEXT,
  source_id UUID,
  reference TEXT,
  entry_date TIMESTAMP NOT NULL,
  total_debit NUMERIC(15, 2) NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  has_source_type BOOLEAN;
  has_reversal_of BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'journal_entries' AND column_name = 'source_type'
  ) INTO has_source_type;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'journal_entries' AND column_name = 'reversal_of_id'
  ) INTO has_reversal_of;

  IF has_source_type THEN
    UPDATE journal_entries je
    SET purchase_invoice_id = pi.id
    FROM purchase_invoices pi
    WHERE je.purchase_invoice_id IS NULL
      AND je.source_type IN ('PURCHASE_INVOICE', 'SUPPLIER_PAYMENT', 'BOOKS_PAYMENT_SUPPLIER')
      AND je.source_id = pi.id;

    UPDATE journal_entries je
    SET purchase_invoice_id = pi.id
    FROM purchase_invoices pi
    WHERE je.purchase_invoice_id IS NULL
      AND je.source_type IN ('PURCHASE_INVOICE', 'SUPPLIER_PAYMENT', 'BOOKS_PAYMENT_SUPPLIER', 'PURCHASE_BILL')
      AND (
        je.reference = pi.invoice_number
        OR (pi.doc_no IS NOT NULL AND je.reference = pi.doc_no)
        OR je.reference = pi.supplier_bill_number
      )
      AND je.business_id = pi.business_id
      AND ABS(EXTRACT(EPOCH FROM (je.date - pi.invoice_date))) <= 172800
      AND EXISTS (
        SELECT 1 FROM journal_lines jl
        WHERE jl.journal_entry_id = je.id
          AND jl.party_type = 'SUPPLIER'
          AND jl.party_id = pi.supplier_id
          AND (jl.credit = pi.grand_total OR jl.debit = pi.grand_total)
      );

    UPDATE journal_entries je
    SET grn_id = g.id
    FROM grn g
    WHERE je.grn_id IS NULL
      AND je.source_type = 'GRN'
      AND je.source_id = g.id;
  END IF;

  IF has_reversal_of THEN
    UPDATE journal_entries rev
    SET
      purchase_invoice_id = COALESCE(rev.purchase_invoice_id, orig.purchase_invoice_id),
      grn_id = COALESCE(rev.grn_id, orig.grn_id)
    FROM journal_entries orig
    WHERE rev.reversal_of_id = orig.id
      AND (rev.purchase_invoice_id IS NULL OR rev.grn_id IS NULL);
  END IF;

  IF has_source_type THEN
    INSERT INTO procurement_accounting_unmatched_audit (
      journal_entry_id, business_id, entry_number, source_type, source_id, reference, entry_date, total_debit, reason
    )
    SELECT
      je.id,
      je.business_id,
      je.entry_number,
      je.source_type,
      je.source_id,
      je.reference,
      je.date,
      COALESCE((SELECT SUM(jl.debit) FROM journal_lines jl WHERE jl.journal_entry_id = je.id), 0),
      CASE
        WHEN je.source_type = 'GRN' THEN 'Unmatched GRN journal entry (no matching grn row)'
        ELSE 'Unmatched Purchase/Supplier Payment journal entry (no matching purchase_invoice row)'
      END
    FROM journal_entries je
    WHERE (
        (je.source_type IN ('PURCHASE_INVOICE', 'SUPPLIER_PAYMENT', 'BOOKS_PAYMENT_SUPPLIER', 'PURCHASE_BILL') AND je.purchase_invoice_id IS NULL)
        OR (je.source_type = 'GRN' AND je.grn_id IS NULL)
      )
      AND NOT EXISTS (
        SELECT 1 FROM procurement_accounting_unmatched_audit a WHERE a.journal_entry_id = je.id
      );
  END IF;
END $$;

-- 4. Propagate purchase_invoice_id and grn_id onto journal_lines
UPDATE journal_lines jl
SET
  purchase_invoice_id = COALESCE(jl.purchase_invoice_id, je.purchase_invoice_id),
  grn_id = COALESCE(jl.grn_id, je.grn_id)
FROM journal_entries je
WHERE jl.journal_entry_id = je.id
  AND (je.purchase_invoice_id IS NOT NULL OR je.grn_id IS NOT NULL);

-- 5. Add foreign key constraints idempotently
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_entries_purchase_invoice') THEN
    ALTER TABLE journal_entries
      ADD CONSTRAINT fk_journal_entries_purchase_invoice
        FOREIGN KEY (purchase_invoice_id) REFERENCES purchase_invoices(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_entries_grn') THEN
    ALTER TABLE journal_entries
      ADD CONSTRAINT fk_journal_entries_grn
        FOREIGN KEY (grn_id) REFERENCES grn(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_lines_purchase_invoice') THEN
    ALTER TABLE journal_lines
      ADD CONSTRAINT fk_journal_lines_purchase_invoice
        FOREIGN KEY (purchase_invoice_id) REFERENCES purchase_invoices(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_journal_lines_grn') THEN
    ALTER TABLE journal_lines
      ADD CONSTRAINT fk_journal_lines_grn
        FOREIGN KEY (grn_id) REFERENCES grn(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_purchase_payments_journal_entry') THEN
    ALTER TABLE purchase_payments
      ADD CONSTRAINT fk_purchase_payments_journal_entry
        FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE RESTRICT;
  END IF;
END $$;

COMMIT;
