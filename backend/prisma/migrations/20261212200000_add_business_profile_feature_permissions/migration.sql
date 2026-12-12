INSERT INTO permissions (resource, action, description)
VALUES
  ('business_profile', 'access_business_profile', 'Business Profile: access business profile'),
  ('business_profile', 'profile_edit', 'Business Profile: edit business profile'),
  ('business_profile', 'branch_create', 'Business Profile: create branches'),
  ('business_profile', 'branch_edit', 'Business Profile: edit branches')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
