INSERT INTO permissions (resource, action, description)
VALUES
  ('sales', 'access_sales_billing', 'Sales & Billing: access sales'),
  ('sales', 'document_create', 'Sales & Billing: create documents'),
  ('sales', 'document_edit', 'Sales & Billing: edit documents'),
  ('sales', 'document_cancel', 'Sales & Billing: cancel documents'),
  ('sales', 'payment_record', 'Sales & Billing: record payments'),
  ('sales', 'adjustment_process', 'Sales & Billing: process returns and adjustments'),
  ('sales', 'print_export', 'Sales & Billing: print and export')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
