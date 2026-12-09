-- Permanently remove the retired Purchase Additional Charges account when it
-- has no historical or live references. Historical journal data is preserved.
DELETE FROM chart_of_accounts coa
WHERE coa.code = '5045'
  AND coa.system_key = 'PURCHASE_CHARGES'
  AND NOT EXISTS (SELECT 1 FROM journal_lines jl WHERE jl.account_id = coa.id)
  AND NOT EXISTS (SELECT 1 FROM purchase_invoice_charges pic WHERE pic.account_id = coa.id)
  AND NOT EXISTS (SELECT 1 FROM purchase_order_charges poc WHERE poc.account_id = coa.id)
  AND NOT EXISTS (SELECT 1 FROM sales_invoices si WHERE si.income_account_id = coa.id)
  AND NOT EXISTS (SELECT 1 FROM recurring_incomes ri WHERE ri.category_account_id = coa.id OR ri.payment_account_id = coa.id)
  AND NOT EXISTS (SELECT 1 FROM chart_of_accounts child WHERE child.parent_id = coa.id);
