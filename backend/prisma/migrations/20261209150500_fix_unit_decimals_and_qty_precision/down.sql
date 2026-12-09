-- Rollback: restore previous NUMERIC(15,2) column types
ALTER TABLE "purchase_return_items"
  ALTER COLUMN "quantity" TYPE NUMERIC(15, 2);

ALTER TABLE "sales_invoice_items"
  ALTER COLUMN "quantity" TYPE NUMERIC(15, 2);

ALTER TABLE "stock_movements"
  ALTER COLUMN "quantity" TYPE NUMERIC(15, 2);

ALTER TABLE "stock_balances"
  ALTER COLUMN "quantity" TYPE NUMERIC(15, 2);

ALTER TABLE "product_variants"
  ALTER COLUMN "min_stock_level" TYPE NUMERIC(15, 2);

ALTER TABLE "products"
  ALTER COLUMN "min_stock_level" TYPE NUMERIC(15, 2);
