INSERT INTO permissions (resource, action, description)
VALUES
  ('roles_access', 'access_roles', 'Roles & Access: access roles and permissions'),
  ('roles_access', 'role_create', 'Roles & Access: create roles'),
  ('roles_access', 'role_edit', 'Roles & Access: edit roles'),
  ('roles_access', 'permission_manage', 'Roles & Access: manage role permissions'),
  ('roles_access', 'role_delete', 'Roles & Access: delete roles')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
