INSERT INTO permissions (resource, action, description)
VALUES
  ('settings', 'access_settings', 'Settings: access settings'),
  ('settings', 'measurement_units', 'Settings: manage measurement units'),
  ('settings', 'additional_charges', 'Settings: manage additional charges'),
  ('settings', 'invoice_templates', 'Settings: manage invoice templates')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
