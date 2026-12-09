-- Synthetic records for the D1 Workflow trial. Credentials are provisioned separately.
INSERT INTO users (id, auth_id, email, name, role, employment_level) VALUES
(-9001, '90000000-0000-4000-8000-0000000000a1', 'owner@dashboard-fixture.invalid', 'Fixture owner', 'leader', 'Leader'),
(-9002, '90000000-0000-4000-8000-0000000000a2', 'pic@dashboard-fixture.invalid', 'Fixture Phase PIC', 'member', 'Staff'),
(-9003, '90000000-0000-4000-8000-0000000000a3', 'outsider@dashboard-fixture.invalid', 'Fixture outsider', 'member', 'Staff')
ON CONFLICT(id) DO UPDATE SET auth_id = excluded.auth_id, email = excluded.email;

INSERT OR IGNORE INTO workspaces (id, name, slug, owner_id) VALUES
('90000000-0000-4000-8000-000000000001', 'Fixture workspace', 'fixture-workspace', -9001);

INSERT OR IGNORE INTO projects (id, workspace_id, name, created_by) VALUES
('90000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001', 'Fixture project', -9001);

INSERT OR IGNORE INTO workflow_tracks (id, entity_type, entity_id) VALUES
('90000000-0000-4000-8000-000000000003', 'project', '90000000-0000-4000-8000-000000000002');

INSERT OR IGNORE INTO workflow_phases (id, workflow_id, position, title, status, version, created_by) VALUES
('90000000-0000-4000-8000-000000000004', '90000000-0000-4000-8000-000000000003', 1, 'Fixture Phase', 'in_review', 3, -9001),
('90000000-0000-4000-8000-000000000007', '90000000-0000-4000-8000-000000000003', 2, 'Fixture next phase', 'todo', 1, -9001);

UPDATE workflow_phases
SET gate_criteria = '[{"id":"fixture-check","label":"Fixture gate checked","weight":100,"checked":true}]'
WHERE id = '90000000-0000-4000-8000-000000000004' AND version = 3;

INSERT OR IGNORE INTO workflow_phase_members (phase_id, user_id, role) VALUES
('90000000-0000-4000-8000-000000000004', -9002, 'pic');
