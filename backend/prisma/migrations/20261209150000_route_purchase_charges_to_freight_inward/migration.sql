-- Retire the duplicate Purchase Additional Charges expense account.
-- Historical journal lines remain untouched for audit and reporting accuracy.
UPDATE chart_of_accounts
SET is_active = FALSE,
    updated_at = NOW()
WHERE code = '5045'
  AND system_key = 'PURCHASE_CHARGES';

-- Existing settings must not continue pointing new purchase configuration at 5045.
UPDATE purchase_settings ps
SET other_charges_account_id = NULL,
    updated_at = NOW()
WHERE other_charges_account_id IN (
  SELECT coa.id
  FROM chart_of_accounts coa
  WHERE coa.code = '5045'
    AND coa.system_key = 'PURCHASE_CHARGES'
);
