INSERT INTO permissions (resource, action, description)
VALUES
  ('accounting', 'access_accounting', 'Accounting: access accounting module'),
  ('accounting', 'export_print', 'Accounting: export and print'),
  ('accounting', 'account_create', 'Accounting: create accounts'),
  ('accounting', 'financial_year_create', 'Accounting: create financial years'),
  ('accounting', 'entry_create', 'Accounting: create entries'),
  ('accounting', 'payables_pay', 'Accounting: pay supplier payables'),
  ('accounting', 'entry_edit', 'Accounting: edit entries'),
  ('accounting', 'entry_delete', 'Accounting: delete entries'),
  ('accounting', 'entry_reverse', 'Accounting: reverse entries'),
  ('accounting', 'entry_approve', 'Accounting: approve entries')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
