-- Reclassify sales invoice extra charges from Sales Revenue to Freight
-- Outward.  This also repairs older journals that double-counted taxable
-- extra charges in the revenue line.  The migration is safe to rerun.

INSERT INTO chart_of_accounts (
  id, business_id, code, name, "group", sub_group, system_key,
  is_cash, is_bank, is_system, is_active, created_at, updated_at
)
SELECT uuidv7(), b.id, '5045', 'Freight Outward', 'EXPENSE'::"AccountGroup",
       'Transport', 'FREIGHT_OUTWARD', FALSE, FALSE, TRUE, TRUE,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM businesses b
WHERE NOT EXISTS (
  SELECT 1 FROM chart_of_accounts coa
  WHERE coa.business_id = b.id
    AND (coa.system_key = 'FREIGHT_OUTWARD' OR coa.code = '5045')
);

WITH charge_totals AS (
  SELECT
    si.id AS invoice_id,
    si.journal_entry_id,
    si.invoice_type,
    ABS(COALESCE(si.additional_charges, 0)) AS freight_amount,
    GREATEST(0, ABS(COALESCE(si.taxable_amount, 0)) - COALESCE((
      SELECT SUM(CASE
        WHEN COALESCE(NULLIF(line->>'gstRate', '')::numeric, 0) > 0
        THEN COALESCE(NULLIF(line->>'amount', '')::numeric, 0)
        ELSE 0
      END)
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(si.additional_charge_lines) = 'array'
             THEN si.additional_charge_lines ELSE '[]'::jsonb END
      ) AS line
    ), 0)) AS sales_amount
  FROM sales_invoices si
  WHERE si.journal_entry_id IS NOT NULL
    AND ABS(COALESCE(si.additional_charges, 0)) > 0.005
), target_accounts AS (
  SELECT ct.* FROM charge_totals ct
)
UPDATE journal_lines jl
SET debit = CASE
      WHEN ta.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN ta.sales_amount
      ELSE 0
    END,
    credit = CASE
      WHEN ta.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN 0
      ELSE ta.sales_amount
    END
FROM target_accounts ta
WHERE jl.journal_entry_id = ta.journal_entry_id
  AND jl.notes IN (
    'Operating Sales Revenue and Other Charges',
    'Sales - Exempted Sales and Other Charges',
    'Sales reversal and other charges'
  );

WITH charge_totals AS (
  SELECT
    si.id AS invoice_id,
    si.journal_entry_id,
    si.invoice_type,
    ABS(COALESCE(si.additional_charges, 0)) AS freight_amount,
    (SELECT business_id FROM branches WHERE id = si.branch_id) AS business_id
  FROM sales_invoices si
  WHERE si.journal_entry_id IS NOT NULL
    AND ABS(COALESCE(si.additional_charges, 0)) > 0.005
)
INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, notes)
SELECT uuidv7(), ct.journal_entry_id, coa.id,
       CASE WHEN ct.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN ct.freight_amount ELSE 0 END,
       CASE WHEN ct.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN') THEN 0 ELSE ct.freight_amount END,
       CASE WHEN ct.invoice_type IN ('CREDIT_NOTE', 'SALES_RETURN')
            THEN 'Freight Outward reversal' ELSE 'Freight Outward billed to customer' END
FROM charge_totals ct
JOIN chart_of_accounts coa
  ON coa.business_id = ct.business_id
 AND (coa.system_key = 'FREIGHT_OUTWARD' OR coa.code = '5045')
 AND coa.is_active = TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM journal_lines existing
  WHERE existing.journal_entry_id = ct.journal_entry_id
    AND existing.account_id = coa.id
    AND existing.notes IN ('Freight Outward reversal', 'Freight Outward billed to customer')
);
