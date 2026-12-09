-- Fix unit decimal_places and quantity_type across all standard/legacy units
UPDATE "units"
SET
  "quantity_type" = 'DECIMAL',
  "decimal_places" = 3
WHERE UPPER("symbol") IN (
  'KG', 'KGS', 'GMS', 'GRAM', 'MGS',
  'LTR', 'MLT', 'ML',
  'MTR', 'CMS', 'FT', 'FEET', 'SQF', 'SQM'
);

UPDATE "units"
SET
  "quantity_type" = 'WHOLE',
  "decimal_places" = 0
WHERE UPPER("symbol") IN (
  'PCS', 'NOS', 'BOX', 'BAG', 'BDL', 'BTL', 'CTN',
  'DOZ', 'PAC', 'PACK', 'PRS', 'ROL', 'ROLL', 'SET', 'TBZ', 'UNT'
);

-- Upgrade stock and line-item quantity columns from NUMERIC(15,2) to NUMERIC(14,3)
ALTER TABLE "products"
  ALTER COLUMN "min_stock_level" TYPE NUMERIC(14, 3);

ALTER TABLE "product_variants"
  ALTER COLUMN "min_stock_level" TYPE NUMERIC(14, 3);

ALTER TABLE "stock_balances"
  ALTER COLUMN "quantity" TYPE NUMERIC(14, 3);

ALTER TABLE "stock_movements"
  ALTER COLUMN "quantity" TYPE NUMERIC(14, 3);

ALTER TABLE "sales_invoice_items"
  ALTER COLUMN "quantity" TYPE NUMERIC(14, 3);

ALTER TABLE "purchase_return_items"
  ALTER COLUMN "quantity" TYPE NUMERIC(14, 3);
