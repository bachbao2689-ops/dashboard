-- Synthetic records only. Apply after fixtures.sql to the staging database.
INSERT OR IGNORE INTO departments (id, workspace_id, name, code) VALUES
('90000000-0000-4000-8000-000000000010', '90000000-0000-4000-8000-000000000001', 'Nhóm Dashboard mẫu', 'DEMO');

UPDATE users SET department_id = '90000000-0000-4000-8000-000000000010'
WHERE id IN (-9001, -9002) AND email LIKE '%@dashboard-fixture.invalid' AND department_id IS NULL;

INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role) VALUES
('90000000-0000-4000-8000-000000000001', -9001, 'owner'),
('90000000-0000-4000-8000-000000000001', -9002, 'member');

INSERT OR IGNORE INTO campaigns (id, workspace_id, name, objective, start_date, end_date, lead_id, department_id, status, created_by) VALUES
('90000000-0000-4000-8000-000000000011', '90000000-0000-4000-8000-000000000001', 'Campaign mẫu Cloudflare',
 'Dữ liệu tổng hợp để kiểm tra Dashboard staging', date('now'), date('now', '+21 days'),
 -9001, '90000000-0000-4000-8000-000000000010', 'active', -9001);

INSERT OR IGNORE INTO workflow_tracks (id, entity_type, entity_id) VALUES
('90000000-0000-4000-8000-000000000012', 'campaign', '90000000-0000-4000-8000-000000000011');

INSERT OR IGNORE INTO workflow_phases (id, workflow_id, position, title, status, created_by, gate_criteria) VALUES
('90000000-0000-4000-8000-000000000013', '90000000-0000-4000-8000-000000000012', 1, 'Chuẩn bị dữ liệu mẫu', 'in_progress', -9001, '[]');

INSERT OR IGNORE INTO columns (id, workspace_id, name, color, position, is_default) VALUES
('90000000-0000-4000-8000-000000000018', '90000000-0000-4000-8000-000000000001', 'Đang thực hiện', '#2563eb', 1, 1);

INSERT OR IGNORE INTO tasks (id, workspace_id, project_id, task_ref, title, description, department_id, assignee_id,
  priority, status, start_date, due_date, column_id, created_by, workflow_phase_id, workflow_status) VALUES
('90000000-0000-4000-8000-000000000014', '90000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000002',
 'DEMO-001', 'Kiểm tra Dashboard Cloudflare', 'Đầu việc mẫu dùng để kiểm thử trên staging.',
 '90000000-0000-4000-8000-000000000010', -9001, 'medium', 'in_progress',
 date('now'), date('now', '+7 days'), '90000000-0000-4000-8000-000000000018', -9001, '90000000-0000-4000-8000-000000000007', 'in_progress');

INSERT OR IGNORE INTO asset_categories (id, workspace_id, name, icon) VALUES
('90000000-0000-4000-8000-000000000015', '90000000-0000-4000-8000-000000000001', 'Thiết bị mẫu', 'Box');

INSERT OR IGNORE INTO assets (id, workspace_id, asset_code, name, category_id, condition, location, added_by) VALUES
('90000000-0000-4000-8000-000000000016', '90000000-0000-4000-8000-000000000001', 'DEMO-ASSET',
 'Máy ảnh mẫu', '90000000-0000-4000-8000-000000000015', 'good', 'Kho staging', -9001);

INSERT OR IGNORE INTO notifications (id, user_id, type, entity_type, entity_id, message, metadata) VALUES
('90000000-0000-4000-8000-000000000017', -9001, 'task_assigned', 'task',
 '90000000-0000-4000-8000-000000000014', 'Bạn có đầu việc mẫu trên Cloudflare staging', '{}');

INSERT OR IGNORE INTO chat_channels (id, name, creator) VALUES
('fixture-channel', 'Kênh Dashboard mẫu', -9001);

INSERT OR IGNORE INTO chat_messages (id, channel_id, recipient_id, author_id, publish_at, item) VALUES
('90000000-0000-4000-8000-000000000019', 'fixture-channel', NULL, -9001,
 '2026-12-07T00:00:00.000Z', '{"type":"message","text":"Tin nhắn mẫu cho Dashboard staging"}');
