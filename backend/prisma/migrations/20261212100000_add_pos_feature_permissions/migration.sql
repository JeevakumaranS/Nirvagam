INSERT INTO permissions (resource, action, description)
VALUES
  ('pos', 'access_terminal', 'POS: access terminal'),
  ('pos', 'customer_create', 'POS: add customers'),
  ('pos', 'barcode_scan', 'POS: scan barcodes'),
  ('pos', 'checkout', 'POS: complete checkout'),
  ('pos', 'hold_bill', 'POS: hold and recall bills'),
  ('pos', 'sales_history', 'POS: view sales history'),
  ('pos', 'process_return', 'POS: process sales returns'),
  ('pos', 'manage_shift', 'POS: open and close shifts'),
  ('pos', 'manage_settings', 'POS: manage terminal settings'),
  ('pos', 'print_receipt', 'POS: print receipts')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'BUSINESS_OWNER' AND p.resource = 'pos'
ON CONFLICT (role_id, permission_id) DO NOTHING;
