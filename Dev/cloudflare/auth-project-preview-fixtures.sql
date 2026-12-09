-- Local synthetic authorization scenario. Account 1 is the signed-in Staff.
INSERT OR IGNORE INTO users(id,email,name,role,employment_level)
VALUES (2,'other@dashboard-fixture.invalid','Staff ngoài phạm vi','member','Staff');

INSERT OR IGNORE INTO workspaces(id,name,slug,owner_id)
VALUES ('90000000-0000-4000-8000-000000000020','Phòng làm việc mẫu','auth-preview',2);

INSERT OR IGNORE INTO projects(id,workspace_id,name,created_by)
VALUES ('90000000-0000-4000-8000-000000000021','90000000-0000-4000-8000-000000000020','Dự án được giao',2),
('90000000-0000-4000-8000-000000000022','90000000-0000-4000-8000-000000000020','Dự án ngoài quyền',2);

INSERT OR IGNORE INTO project_members(project_id,user_id,workflow_role)
VALUES ('90000000-0000-4000-8000-000000000021',1,'sub_pic');

INSERT OR IGNORE INTO campaigns(id,workspace_id,name,created_by)
VALUES ('90000000-0000-4000-8000-000000000023','90000000-0000-4000-8000-000000000020','Chiến dịch được giao',1);

INSERT OR IGNORE INTO project_subtasks(id,project_id,title,assignee_id)
VALUES ('90000000-0000-4000-8000-000000000024','90000000-0000-4000-8000-000000000021','Việc được giao cho Staff',1),
('90000000-0000-4000-8000-000000000025','90000000-0000-4000-8000-000000000022','Việc ngoài quyền',2);

INSERT OR IGNORE INTO project_comments(id,project_id,author_id,body)
VALUES ('90000000-0000-4000-8000-000000000026','90000000-0000-4000-8000-000000000021',2,'Cập nhật dự án mẫu'),
('90000000-0000-4000-8000-000000000027','90000000-0000-4000-8000-000000000022',2,'Cập nhật ngoài quyền');
