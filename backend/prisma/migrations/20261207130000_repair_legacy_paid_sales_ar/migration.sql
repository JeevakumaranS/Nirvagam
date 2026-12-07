-- Correct legacy fully-paid sales/POS postings that were incorrectly routed
-- through Accounts Receivable. Originals are retained as reversed audit rows;
-- a replacement sales journal contains the original revenue/GST/round-off
-- lines plus the actual historical cash/bank receipt lines.
-- This is intentionally idempotent and only targets fully settled invoices.

DO $$
DECLARE
  inv RECORD;
  receipt RECORD;
  original RECORD;
  corrected_id uuid;
  reversal_id uuid;
  receipt_total numeric;
  receipt_count integer;
  repair_key text;
BEGIN
  FOR inv IN
    SELECT
      si.id,
      je.business_id,
      si.branch_id,
      si.customer_id,
      si.invoice_number,
      si.grand_total,
      si.journal_entry_id,
      je.entry_number AS original_entry_number,
      je.date AS original_date,
      je.narration AS original_narration
    FROM sales_invoices si
    JOIN journal_entries je ON je.id = si.journal_entry_id
    WHERE si.document_status = 'POSTED'
      AND si.payment_status = 'PAID'
      AND si.grand_total > 0
      AND je.status = 'POSTED'
      AND EXISTS (
        SELECT 1
        FROM journal_lines arl
        JOIN chart_of_accounts arcoa ON arcoa.id = arl.account_id
        WHERE arl.journal_entry_id = je.id
          AND arcoa.system_key = 'AR_CONTROL'
          AND arl.debit > 0
      )
      AND NOT EXISTS (
        SELECT 1
        FROM journal_entries repaired
        WHERE repaired.business_id = je.business_id
          AND repaired.idempotency_key = 'repair-paid-sale:' || si.id::text
      )
  LOOP
    repair_key := 'repair-paid-sale:' || inv.id::text;

    -- Locate the receipt journals belonging to this invoice and total only
    -- their actual Cash/Bank asset debits.
    SELECT
      COALESCE(SUM(jl.debit), 0),
      COUNT(DISTINCT je.id)
    INTO receipt_total, receipt_count
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    JOIN chart_of_accounts coa ON coa.id = jl.account_id
    WHERE je.business_id = inv.business_id
      AND je.status = 'POSTED'
      AND je.source_type = 'CUSTOMER_RECEIPT'
      AND (
        je.reference = inv.invoice_number
        OR je.narration = 'Payment received for ' || inv.invoice_number
      )
      AND jl.debit > 0
      AND (coa.is_cash = TRUE OR coa.is_bank = TRUE);

    -- Never alter a partially paid, due, or incomplete legacy transaction.
    IF receipt_count = 0 OR ROUND(receipt_total, 2) <> ROUND(inv.grand_total, 2) THEN
      CONTINUE;
    END IF;

    -- Reverse the old invoice journal and each old receipt journal. The
    -- original rows remain available for audit but no longer affect balances.
    FOR original IN
      SELECT je.id, je.entry_number, je.business_id, je.branch_id, je.date,
             je.narration, je.reference
      FROM journal_entries je
      WHERE je.id = inv.journal_entry_id
         OR (
           je.business_id = inv.business_id
           AND je.status = 'POSTED'
           AND je.source_type = 'CUSTOMER_RECEIPT'
           AND (
             je.reference = inv.invoice_number
             OR je.narration = 'Payment received for ' || inv.invoice_number
           )
         )
    LOOP
      reversal_id := uuidv7();
      INSERT INTO journal_entries (
        id, business_id, entry_number, date, narration, reference,
        branch_id, source_type, source_id, status, reversal_of_id,
        is_posted, created_at
      )
      VALUES (
        reversal_id,
        original.business_id,
        'JRN-REPAIR-REV-' || inv.invoice_number || '-' || replace(original.id::text, '-', ''),
        original.date,
        'Reversal of ' || original.entry_number || ': correct paid sale AR routing',
        original.reference,
        original.branch_id,
        'REVERSAL',
        original.id,
        'POSTED',
        original.id,
        TRUE,
        now()
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, notes, party_type, party_id)
      SELECT uuidv7(), reversal_id, account_id, credit, debit,
             'Reversal: ' || COALESCE(notes, original.entry_number),
             party_type, party_id
      FROM journal_lines
      WHERE journal_entry_id = original.id;

      UPDATE journal_entries
      SET status = 'REVERSED', is_posted = FALSE, reversed_by_id = reversal_id
      WHERE id = original.id AND status = 'POSTED';
    END LOOP;

    -- Rebuild one correct sale journal: actual receipts debit Cash/Bank;
    -- revenue, GST and round-off remain exactly as originally posted; AR is
    -- deliberately excluded because this invoice is fully paid.
    corrected_id := uuidv7();
    INSERT INTO journal_entries (
      id, business_id, entry_number, date, narration, reference,
      branch_id, source_type, source_id, idempotency_key, status,
      is_posted, created_at
    )
    VALUES (
      corrected_id,
      inv.business_id,
      'JRN-REPAIR-' || inv.invoice_number,
      inv.original_date,
      inv.original_narration || ' (accounting correction)',
      inv.invoice_number,
      inv.branch_id,
      'SALES_INVOICE',
      inv.id,
      repair_key,
      'POSTED',
      TRUE,
      now()
    );

    INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, notes, party_type, party_id)
    SELECT uuidv7(), corrected_id, jl.account_id, jl.debit, jl.credit,
           jl.notes, jl.party_type, jl.party_id
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    JOIN chart_of_accounts coa ON coa.id = jl.account_id
    WHERE je.id = inv.journal_entry_id
      AND coa.system_key IS DISTINCT FROM 'AR_CONTROL';

    INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, notes, party_type, party_id)
    SELECT uuidv7(), corrected_id, jl.account_id, jl.debit, 0,
           COALESCE(jl.notes, 'Received customer payment'),
           NULL, NULL
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    JOIN chart_of_accounts coa ON coa.id = jl.account_id
    WHERE je.business_id = inv.business_id
      AND je.status = 'REVERSED'
      AND je.source_type = 'CUSTOMER_RECEIPT'
      AND (
        je.reference = inv.invoice_number
        OR je.narration = 'Payment received for ' || inv.invoice_number
      )
      AND jl.debit > 0
      AND (coa.is_cash = TRUE OR coa.is_bank = TRUE);

    -- Keep invoice detail pages linked to the corrected accounting journal.
    UPDATE sales_invoices
    SET journal_entry_id = corrected_id
    WHERE id = inv.id;

    -- Preserve existing bank reconciliation matches against the replacement
    -- journal instead of leaving them attached to reversed receipt journals.
    UPDATE bank_statement_lines bsl
    SET matched_journal_entry_id = corrected_id
    WHERE bsl.matched_journal_entry_id IN (
      SELECT je.id
      FROM journal_entries je
      WHERE je.business_id = inv.business_id
        AND je.status = 'REVERSED'
        AND je.source_type = 'CUSTOMER_RECEIPT'
        AND je.reference = inv.invoice_number
    );
  END LOOP;
END $$;
