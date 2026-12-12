INSERT INTO permissions (resource, action, description)
VALUES
  ('inventory', 'access_inventory', 'Inventory: access inventory'),
  ('inventory', 'product_create', 'Inventory: create products'),
  ('inventory', 'product_edit', 'Inventory: edit products'),
  ('inventory', 'product_delete', 'Inventory: delete products'),
  ('inventory', 'stock_adjust', 'Inventory: stock movements'),
  ('inventory', 'stock_transfer', 'Inventory: transfer stock'),
  ('inventory', 'stock_import_export', 'Inventory: import and export stock')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
