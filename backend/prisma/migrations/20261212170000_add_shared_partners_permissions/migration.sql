INSERT INTO permissions (resource, action, description)
VALUES
  ('partners', 'access_customers_vendors', 'Customers & Vendors: access customers and vendors'),
  ('partners', 'customers', 'Customers & Vendors: customer creation'),
  ('partners', 'vendors', 'Customers & Vendors: supplier creation'),
  ('partners', 'edit', 'Customers & Vendors: edit'),
  ('partners', 'delete', 'Customers & Vendors: delete')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
