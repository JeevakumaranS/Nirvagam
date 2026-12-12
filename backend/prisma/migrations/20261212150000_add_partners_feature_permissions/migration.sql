INSERT INTO permissions (resource, action, description)
VALUES
  ('partners', 'access_customers_vendors', 'Customers & Vendors: access customers and vendors'),
  ('partners', 'customers', 'Customers & Vendors: access customers'),
  ('partners', 'vendors', 'Customers & Vendors: access vendors'),
  ('partners', 'edit', 'Customers & Vendors: edit'),
  ('partners', 'delete', 'Customers & Vendors: delete')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
