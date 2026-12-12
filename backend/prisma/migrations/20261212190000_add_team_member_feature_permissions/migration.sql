INSERT INTO permissions (resource, action, description)
VALUES
  ('team', 'access_team_members', 'Team Members: access team members'),
  ('team', 'member_create', 'Team Members: add team members'),
  ('team', 'member_edit', 'Team Members: edit team members'),
  ('team', 'member_delete', 'Team Members: remove team members')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
