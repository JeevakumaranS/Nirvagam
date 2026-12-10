-- Normalize sales accounting identity:
--   Sales invoice: Dr Accounts Receivable for the full invoice total.
--   Receipt voucher: Dr Cash/Bank, Cr Accounts Receivable separately.
-- This prevents one voucher from using a running/outstanding balance.

-- Remove receipt settlement lines that were incorrectly embedded in legacy
-- sales-invoice journals. They are recreated as receipt vouchers below.
DELETE FROM journal_lines jl
USING journal_entries je, sales_invoices si
WHERE si.journal_entry_id = je.id
  AND jl.journal_entry_id = je.id
  AND jl.notes LIKE 'Received by %'
  AND je.source_type = 'SALES_INVOICE';

-- Restore the invoice voucher's AR line to the full invoice amount.
UPDATE journal_lines jl
SET debit = CASE
      WHEN si.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN 0
      ELSE ABS(si.grand_total)
    END,
    credit = CASE
      WHEN si.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN ABS(si.grand_total)
      ELSE 0
    END
FROM sales_invoices si
WHERE si.journal_entry_id = jl.journal_entry_id
  AND EXISTS (
    SELECT 1
    FROM chart_of_accounts coa
    WHERE coa.id = jl.account_id
      AND coa.system_key = 'AR_CONTROL'
  );

-- Some older repair scripts removed the AR line entirely after embedding the
-- receipt in the invoice journal. Restore it before the receipt is split out.
INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, notes, party_type, party_id)
SELECT uuidv7(), si.journal_entry_id, ar.id,
       CASE WHEN si.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN 0 ELSE ABS(si.grand_total) END,
       CASE WHEN si.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN ABS(si.grand_total) ELSE 0 END,
       CASE WHEN si.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN')
            THEN 'Credit due to customer' ELSE 'Receivable from customer' END,
       'CUSTOMER', si.customer_id
FROM sales_invoices si
JOIN chart_of_accounts ar
  ON ar.business_id = (SELECT business_id FROM branches WHERE id = si.branch_id)
 AND ar.system_key = 'AR_CONTROL'
 AND ar.is_active = TRUE
WHERE si.journal_entry_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM journal_lines jl
    JOIN chart_of_accounts existing_ar ON existing_ar.id = jl.account_id
    WHERE jl.journal_entry_id = si.journal_entry_id
      AND existing_ar.system_key = 'AR_CONTROL'
  );

-- Create one separate receipt voucher for each historical customer payment
-- that was allocated to a sales invoice but has no accounting journal yet.
WITH payment_totals AS (
  SELECT
    p.id AS payment_id,
    p.branch_id,
    p.customer_id,
    p.mode,
    p.amount,
    p.payment_date,
    p.reference,
    b.business_id,
    MIN(si.invoice_number) AS invoice_number
  FROM payments p
  JOIN payment_allocations pa ON pa.payment_id = p.id
  JOIN sales_invoices si ON si.id = pa.sales_invoice_id
  JOIN branches b ON b.id = p.branch_id
  WHERE p.type = 'CUSTOMER_RECEIPT'
  GROUP BY p.id, p.branch_id, p.customer_id, p.mode, p.amount,
           p.payment_date, p.reference, b.business_id
), missing_receipts AS (
  SELECT pt.*
  FROM payment_totals pt
  WHERE NOT EXISTS (
    SELECT 1
    FROM journal_entries je
    WHERE je.business_id = pt.business_id
      AND je.status = 'POSTED'
      AND (
        je.idempotency_key IN (
          'sales-payment:' || pt.payment_id::text,
          'repair-sales-payment:' || pt.payment_id::text
        )
        OR (je.source_type = 'CUSTOMER_RECEIPT' AND je.source_id = pt.payment_id)
      )
  )
)
INSERT INTO journal_entries (
  id, business_id, entry_number, date, narration, reference,
  branch_id, source_type, source_id, idempotency_key, status,
  is_posted, created_at
)
SELECT
  uuidv7(),
  mr.business_id,
  'JRN-REPAIR-RECEIPT-' || replace(mr.payment_id::text, '-', ''),
  mr.payment_date,
  'Payment received for ' || COALESCE(mr.invoice_number, 'sales invoice'),
  COALESCE(mr.reference, mr.invoice_number),
  mr.branch_id,
  'CUSTOMER_RECEIPT',
  mr.payment_id,
  'repair-sales-payment:' || mr.payment_id::text,
  'POSTED'::"JournalEntryStatus",
  TRUE,
  CURRENT_TIMESTAMP
FROM missing_receipts mr;

WITH payment_totals AS (
  SELECT
    p.id AS payment_id,
    p.branch_id,
    p.customer_id,
    p.mode,
    p.amount,
    p.payment_date,
    b.business_id
  FROM payments p
  JOIN payment_allocations pa ON pa.payment_id = p.id
  JOIN sales_invoices si ON si.id = pa.sales_invoice_id
  JOIN branches b ON b.id = p.branch_id
  WHERE p.type = 'CUSTOMER_RECEIPT'
  GROUP BY p.id, p.branch_id, p.customer_id, p.mode, p.amount,
           p.payment_date, b.business_id
), missing_receipts AS (
  SELECT pt.*
  FROM payment_totals pt
  JOIN journal_entries je
    ON je.business_id = pt.business_id
   AND je.idempotency_key = 'repair-sales-payment:' || pt.payment_id::text
), account_lines AS (
  SELECT
    mr.payment_id,
    mr.business_id,
    mr.customer_id,
    mr.amount,
    mr.mode,
    mr.branch_id,
    je.id AS journal_entry_id,
    coa.id AS cash_account_id,
    ar.id AS ar_account_id
  FROM missing_receipts mr
  JOIN journal_entries je
    ON je.business_id = mr.business_id
   AND je.idempotency_key = 'repair-sales-payment:' || mr.payment_id::text
  JOIN chart_of_accounts coa
    ON coa.business_id = mr.business_id
   AND coa.is_active = TRUE
   AND coa.system_key = CASE WHEN mr.mode = 'CASH' THEN 'CASH_DEFAULT' ELSE 'BANK_DEFAULT' END
  JOIN chart_of_accounts ar
    ON ar.business_id = mr.business_id
   AND ar.is_active = TRUE
   AND ar.system_key = 'AR_CONTROL'
)
INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, notes, party_type, party_id)
SELECT uuidv7(), al.journal_entry_id, al.cash_account_id, al.amount, 0,
       'Received by ' || al.mode, 'CUSTOMER', al.customer_id
FROM account_lines al
UNION ALL
SELECT uuidv7(), al.journal_entry_id, al.ar_account_id, 0, al.amount,
       'Sales invoice payment', 'CUSTOMER', al.customer_id
FROM account_lines al;
