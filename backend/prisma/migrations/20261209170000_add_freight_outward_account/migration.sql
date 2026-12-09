-- Add the Sales freight expense account to existing tenant schemas.
-- Code 5045 was previously retired for Purchase Additional Charges and is
-- reused here only after that account has been removed by the preceding
-- migration.
INSERT INTO chart_of_accounts (
  id, business_id, code, name, "group", sub_group, system_key,
  is_cash, is_bank, is_system, is_active, created_at, updated_at
)
SELECT uuidv7(), b.id, '5045', 'Freight Outward', 'EXPENSE'::"AccountGroup",
       'Transport', 'FREIGHT_OUTWARD', FALSE, FALSE, TRUE, TRUE,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM businesses b
WHERE NOT EXISTS (
  SELECT 1
  FROM chart_of_accounts existing
  WHERE existing.business_id = b.id
    AND (existing.system_key = 'FREIGHT_OUTWARD' OR existing.code = '5045')
);
