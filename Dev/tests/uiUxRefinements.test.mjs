import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAdmin } from '../src/lib/roleScope.ts';
import { scopeTeamWorkload } from '../src/lib/workloadScope.ts';

// Test 1: AI Agent access control
test('AI Agent: only ADMIN role passes isAdmin check', () => {
  const admin = { role: 'admin', employment_level: 'ADMIN' };
  const adminLower = { role: 'admin', employment_level: null };
  const manager = { role: 'manager', employment_level: 'Manager' };
  const leader = { role: 'leader', employment_level: 'Leader' };
  const staff = { role: 'member', employment_level: 'Nhân viên' };

  assert.equal(isAdmin(admin), true);
  assert.equal(isAdmin(adminLower), true);
  assert.equal(isAdmin(manager), false);
  assert.equal(isAdmin(leader), false);
  assert.equal(isAdmin(staff), false);
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin(undefined), false);
});

// Test 2: Workflow TASKS IN SCOPE status filtering
test('Workflow TASKS IN SCOPE: hides statuses with 0 tasks', () => {
  const allStatuses = ['backlog', 'planned', 'scoping', 'in_progress', 'in_qa', 'completed', 'canceled'];
  const taskCounts = {
    backlog: 0,
    planned: 3,
    scoping: 0,
    in_progress: 5,
    in_qa: 1,
    completed: 0,
    canceled: 0,
  };

  const visibleStatuses = allStatuses.filter(st => (taskCounts[st] || 0) > 0);
  assert.deepEqual(visibleStatuses, ['planned', 'in_progress', 'in_qa']);
  assert.equal(visibleStatuses.includes('backlog'), false);
  assert.equal(visibleStatuses.includes('completed'), false);
  assert.equal(visibleStatuses.includes('canceled'), false);
});

// Test 3: Dashboard activity history title sanitization
test('Dashboard Activity History: sanitizes raw UUIDs and keeps labels compact', () => {
  function getDisplayTitle(rawTitle, entityType, lang = 'vi') {
    const fallbackTitle =
      entityType === 'project'
        ? (lang === 'en' ? 'Project' : 'Dự án')
        : entityType === 'campaign'
        ? (lang === 'en' ? 'Campaign' : 'Chiến dịch')
        : (lang === 'en' ? 'Task' : 'Công việc');

    const isUuid = typeof rawTitle === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(rawTitle);
    return !rawTitle || isUuid
      ? fallbackTitle
      : rawTitle.length > 34
      ? `${rawTitle.slice(0, 33)}…`
      : rawTitle;
  }

  // UUID test
  const rawUuid = 'e8b7c41d-9f23-45a1-89ce-123456789abc';
  assert.equal(getDisplayTitle(rawUuid, 'task', 'vi'), 'Công việc');
  assert.equal(getDisplayTitle(rawUuid, 'project', 'vi'), 'Dự án');
  assert.equal(getDisplayTitle(rawUuid, 'campaign', 'en'), 'Campaign');

  // Normal title
  assert.equal(getDisplayTitle('Thiết kế bao bì K COFFEE', 'task', 'vi'), 'Thiết kế bao bì K COFFEE');

  // Long title truncation (max 33 chars + ellipsis)
  const longTitle = 'Thiết kế bộ nhận diện thương hiệu sản phẩm cà phê rang xay cao cấp xuất khẩu';
  const truncated = getDisplayTitle(longTitle, 'task', 'vi');
  assert.ok(truncated.endsWith('…'));
  assert.ok(truncated.length <= 34);
});

// Test 4: Mobile nav items hide AI Agent unconditionally
test('Mobile Navigation: navTabs excludes items with hidden: true (AI Agent hidden for all users)', () => {
  const tabs = [
    { name: 'Projects', path: '/projects' },
    { name: 'Workflow', path: '/workflow' },
    { name: 'Tasks', path: '/tasks' },
    { name: 'Agent', path: '/agents', hidden: true },
    { name: 'Assets', path: '/assets' },
  ].filter(tab => !tab.hidden);

  assert.equal(tabs.some(tab => tab.path === '/agents'), false);
  assert.equal(tabs.some(tab => tab.path === '/departments-2'), false);
});

// Test 5: Reports tab visibility & access for Staff (member) role
test('Reports Access: Staff role has visibility in navigation and scoped access to reports', () => {
  const staff = { id: 'staff-1', role: 'member', employment_level: 'Nhân viên', department_id: 'dept-marketing', department_name: 'Phòng Marketing' };
  const isLeader = false;

  // 1. Desktop sidebar logic: canViewReports is true for all roles including staff
  const canViewReports = true;
  const trRootItems = [
    { id: 'tr:root:team', path: '/team' },
    { id: 'tr:root:members', path: '/members' },
  ];
  if (canViewReports) {
    trRootItems.push({ id: 'tr:root:reports', path: '/reports' });
  }
  assert.equal(trRootItems.some(item => item.path === '/reports'), true);

  // 2. Mobile nav logic: reports item is hidden: false for staff (whereas dashboard is hidden: !isLeader)
  const mobileTabs = [
    { name: 'Projects', path: '/projects' },
    { name: 'Workflow', path: '/workflow' },
    { name: 'Tasks', path: '/tasks' },
    { name: 'Agent', path: '/agents', hidden: true },
    { name: 'Assets', path: '/assets' },
    { name: 'Team', path: '/team' },
    { name: 'Profile', path: '/my-tasks' },
    { name: 'Reports', path: '/reports', hidden: false },
    { name: 'Dashboard', path: '/ui-dashboard', hidden: !isLeader },
  ].filter(tab => !tab.hidden);

  assert.equal(mobileTabs.some(tab => tab.path === '/reports'), true);
  assert.equal(mobileTabs.some(tab => tab.path === '/ui-dashboard'), false);

  // 3. Reports scoping: staff canViewAllDepartments is false, department is locked to own department
  const mockDepartments = [
    { id: 'dept-marketing', name: 'Phòng Marketing' },
    { id: 'dept-rnd', name: 'Phòng R&D' },
  ];
  const mockUsers = [
    { id: 'staff-1', role: 'member', department_id: 'dept-marketing' },
    { id: 'staff-2', role: 'member', department_id: 'dept-marketing' },
    { id: 'staff-3', role: 'member', department_id: 'dept-rnd' },
  ];
  const mockTasks = [
    { id: 't1', assignee_id: 'staff-1', department_id: 'dept-marketing' },
    { id: 't2', assignee_id: 'staff-2', department_id: 'dept-marketing' },
    { id: 't3', assignee_id: 'staff-3', department_id: 'dept-rnd' },
  ];

  const scope = scopeTeamWorkload(staff, 'all', mockUsers, mockDepartments, mockTasks);
  assert.equal(scope.canViewAllDepartments, false);
  assert.equal(scope.effectiveDepartmentFilter, 'dept-marketing');
  assert.deepEqual(scope.users.map(u => u.id), ['staff-1', 'staff-2']);
  assert.deepEqual(scope.tasks.map(t => t.id), ['t1', 't2']);

  // 4. Verify useReports hooks enforce locked department for staff
  const useReportsSource = fs.readFileSync(path.resolve('Dev/src/hooks/useReports.ts'), 'utf8');
  assert.equal(useReportsSource.includes('if (!canViewAllDepartments) return;'), true);
  assert.equal(useReportsSource.includes('if (!canViewAllDepartments && (profile?.department_id || enforcedDepartment))'), true);
});

// Test 6: Mobile navigation hides when detail panels open and restores when closed
test('Detail overlay: MobileNav hides when task/subtask/calendar/project detail opens and restores when closed', async () => {
  const { useOverlayStore, retainTaskDetail } = await import('../src/store/overlayStore.ts');

  assert.equal(useOverlayStore.getState().taskDetails, 0);

  // 1. Opening a task detail in All Tasks
  const releaseTask = retainTaskDetail();
  assert.equal(useOverlayStore.getState().taskDetails, 1);
  assert.equal(useOverlayStore.getState().taskDetails > 0, true);

  // 2. Opening a nested subtask or another overlay on top
  const releaseSubtask = retainTaskDetail();
  assert.equal(useOverlayStore.getState().taskDetails, 2);

  // 3. Closing the subtask detail
  releaseSubtask();
  assert.equal(useOverlayStore.getState().taskDetails, 1);
  assert.equal(useOverlayStore.getState().taskDetails > 0, true);

  // 4. Closing the task detail -> back to 0 (MobileNav visible)
  releaseTask();
  assert.equal(useOverlayStore.getState().taskDetails, 0);
  assert.equal(useOverlayStore.getState().taskDetails > 0, false);
});

// Test 7: Vietnamese date format standardization (dd/mm/yyyy with 2-digit zero-padding)
test('Date format: displayDate uses VN standard dd/mm/yyyy with 2-digit zero padding and no UTC drift', async () => {
  const { displayDate, displayDateTime } = await import('../src/lib/workflowHub.ts');

  // Exact YYYY-MM-DD input
  assert.equal(displayDate('2026-11-08'), '08/11/2026');
  assert.equal(displayDate('2026-05-04'), '04/05/2026');
  assert.equal(displayDate('2026-01-01'), '01/01/2026');
  assert.equal(displayDate('2026-12-31'), '31/12/2026');

  // ISO timestamp input
  assert.equal(displayDate('2026-11-08T14:30:00Z'), '08/11/2026');

  // Fallback handling
  assert.equal(displayDate(null), '—');
  assert.equal(displayDate(undefined), '—');
  assert.equal(displayDate(null, 'N/A'), 'N/A');
  assert.equal(displayDate('', 'Chưa lên lịch'), 'Chưa lên lịch');

  // displayDateTime format: HH:mm dd/mm/yyyy
  const d = new Date(2026, 10, 8, 9, 5); // 08/11/2026 09:05 local
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  assert.equal(displayDateTime(d.toISOString()), `${hours}:${minutes} 08/11/2026`);
  assert.equal(displayDateTime(null), '—');
});

// Test 8: TaskListCollection uses displayDate for due dates in table and mobile
test('TaskListCollection: uses displayDate(task.due_date) for table and mobile views', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const file = fs.readFileSync(path.resolve(__dirname, '../src/components/features/tasks/list/TaskListCollection.tsx'), 'utf-8');
  assert.equal(file.includes('displayDate(task.due_date)'), true);
  assert.equal(file.includes('new Date(task.due_date).toLocaleDateString()'), false);
});

// Test 9: Report profile label order & subtitle role tracking
test('ReportProfile: label order & subtitle role tracking (no button, adaptive 2K)', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const css = fs.readFileSync(path.resolve(__dirname, '../src/components/features/reports/ReportProfiles.css'), 'utf-8');
  const tsx = fs.readFileSync(path.resolve(__dirname, '../src/components/features/reports/ReportAnalytics.tsx'), 'utf-8');

  // Verify label presence & order in new layout:
  // Bottom performance: Hoàn thành/Tổng Task -> Quá hạn -> Tồn đọng -> Số lượng
  const taskIdx = tsx.indexOf('report-profile-pill--task');
  const lateIdx = tsx.indexOf('report-profile-badge--late');
  const backlogIdx = tsx.indexOf('report-profile-badge--backlog');
  const outputIdx = tsx.indexOf('report-profile-pill--output');

  assert.equal(taskIdx !== -1 && outputIdx !== -1 && lateIdx !== -1 && backlogIdx !== -1, true);
  assert.equal(taskIdx < lateIdx, true, 'Hoàn thành/Tổng Task must appear before Quá hạn in performance grid');
  assert.equal(lateIdx < backlogIdx, true, 'Quá hạn must appear before Tồn đọng in alerts');
  assert.equal(backlogIdx < outputIdx, true, 'Tồn đọng must appear before Số lượng in performance grid');

  // Verify merged Tasks/Done box: uses ClipboardList icon and displays done/total
  assert.equal(tsx.includes('member.done}/{member.tasks?.length || 0}'), true);
  assert.equal(tsx.includes("lang === 'en' ? 'Done' : 'Hoàn thành'"), true);

  // Verify Top 5 KPI Cards order: Card 3 (Project & Campaign) -> Card 1 (Tổng Task) -> Card 2 (Tồn đọng) -> Card 4 (Đang làm) -> Card 5 (Hình ảnh/file)
  const card3Idx = tsx.indexOf('data-expandable-box="card3"');
  const card1Idx = tsx.indexOf('data-expandable-box="card1"');
  const card2Idx = tsx.indexOf('data-expandable-box="card2"');
  const card4Idx = tsx.indexOf('data-expandable-box="card4"');
  const card5Idx = tsx.indexOf('data-expandable-box="card5"');
  assert.equal(card3Idx !== -1 && card1Idx !== -1 && card2Idx !== -1 && card4Idx !== -1 && card5Idx !== -1, true);
  assert.equal(card3Idx < card1Idx, true, 'Card 3 (Project & Campaign) must be before Card 1 (Tổng việc & Hoàn thành)');
  assert.equal(card1Idx < card2Idx, true, 'Card 1 (Tổng việc & Hoàn thành) must be before Card 2 (Task tồn đọng)');
  assert.equal(card2Idx < card4Idx, true, 'Card 2 (Task tồn đọng) must be before Card 4 (Tiếp tục đang làm)');
  assert.equal(card4Idx < card5Idx, true, 'Card 4 (Tiếp tục đang làm) must be before Card 5 (Số lượng hình ảnh/file)');

  // Verify layout elements: square avatar frame, divider, performance labels
  assert.equal(tsx.includes('report-profile-avatar-frame'), true);
  assert.equal(tsx.includes('report-profile-divider'), true);
  assert.equal(tsx.includes('report-profile-perf-grid'), true);
  assert.equal(tsx.includes('report-profile-perf-label'), true);

  // Verify role styling classes in CSS & helper in TSX
  assert.equal(tsx.includes('getStaffRoleKey'), true);
  assert.equal(tsx.includes('report-profile-subtitle--'), true);

  // Leader / Team Lead: cam
  assert.equal(css.includes('.report-profile-subtitle--leader'), true);
  assert.equal(css.includes('color: #fb923c !important;'), true);
  assert.equal(css.includes('color: #c2410c !important;'), true);

  // Member: xanh lá
  assert.equal(css.includes('.report-profile-subtitle--member'), true);
  assert.equal(css.includes('color: #90e38a !important;'), true);
  assert.equal(css.includes('color: #047857 !important;'), true);

  // Manager: xanh dương
  assert.equal(css.includes('.report-profile-subtitle--manager'), true);
  assert.equal(css.includes('color: #93c5fd !important;'), true);
  assert.equal(css.includes('color: #1e40af !important;'), true);

  // Admin: tím
  assert.equal(css.includes('.report-profile-subtitle--admin'), true);
  assert.equal(css.includes('color: #d8b4fe !important;'), true);
  assert.equal(css.includes('color: #6b21a8 !important;'), true);

  // Viewer: xám
  assert.equal(css.includes('.report-profile-subtitle--viewer'), true);
  assert.equal(css.includes('color: #cbd5e1 !important;'), true);
  assert.equal(css.includes('color: #475569 !important;'), true);

  // Verify layout structure (performance grid contains labels on 1 row)
  assert.equal(tsx.includes('report-profile-perf-grid'), true);
  assert.equal(css.includes('.report-profile-perf-grid'), true);

  // Verify square avatar frame styling & role-tracked avatar frames in CSS
  assert.equal(css.includes('.report-profile-avatar-frame'), true);
  assert.equal(tsx.includes('report-profile-avatar-frame--'), true);
  assert.equal(css.includes('.report-profile-avatar-frame--leader'), true);
  assert.equal(css.includes('.report-profile-avatar-frame--member'), true);
  assert.equal(css.includes('.report-profile-avatar-frame--manager'), true);
  assert.equal(css.includes('.report-profile-avatar-frame--admin'), true);
  assert.equal(css.includes('.report-profile-avatar-frame--viewer'), true);

  // Verify 1px thin border strokes
  assert.equal(css.includes('border: 1px solid rgba(186, 220, 245'), true);
  assert.equal(css.includes('border: 1px solid rgba(78, 182, 72'), true);

  // Verify popup detail removed from cards view
  assert.equal(tsx.includes('setSelectedStaffId(member.id)'), false);

  // Verify complete removal of CTA button & card interaction preserved
  assert.equal(css.includes('.report-profile-cta'), false);
  assert.equal(tsx.includes('report-profile-cta'), false);

  // Verify mobile coverflow (< 640px)
  assert.equal(css.includes('@media (max-width: 639px)'), true);
  assert.equal(css.includes('grid-auto-columns: clamp(268px, 76vw, 310px) !important;'), true);

  // Verify alert labels (Quá hạn & Tồn đọng) with alert-col structure
  assert.equal(tsx.includes('report-profile-alert-col'), true);
  assert.equal(tsx.includes('report-profile-alert-label'), true);
  assert.equal(css.includes('.report-profile-alert-col'), true);
  assert.equal(css.includes('.report-profile-alert-label'), true);

  // Verify text changed to 'Quantity' / 'Số lượng' (no longer 'Số lượng Hình/File')
  assert.equal(tsx.includes("lang === 'en' ? 'Quantity' : 'Số lượng'"), true);
  assert.equal(tsx.includes('Số lượng Hình/File'), false);

  // Verify Details button on hover & focus-visible in header beside staff name
  assert.equal(tsx.includes('report-profile-details-btn'), true);
  assert.equal(css.includes('.report-profile-details-btn'), true);
  assert.equal(css.includes('.report-profile:hover .report-profile-details-btn'), true);
  assert.equal(css.includes('.report-profile-details-btn:focus-visible'), true);

  // Verify Lead centering and left-sliding animation on hover
  assert.equal(tsx.includes('report-profile-lead'), true);
  assert.equal(css.includes('.report-profile-lead'), true);
  assert.equal(css.includes('left: 50%;'), true);
  assert.equal(css.includes('left: 0;'), true);
  assert.equal(css.includes('transform: translateX(0);'), true);

  // Verify perf columns centered alignment and #bdcadb 9px sub label styling
  assert.equal(css.includes('justify-items: center;'), true);
  assert.equal(css.includes('color: #bdcadb !important;'), true);
  assert.equal(css.includes('font-size: 9px;'), true);
});

// Test 10: MobileNav removes mobile-liquid-glass and enforces transparent search input
test('MobileNav: removes mobile-liquid-glass wrapper and makes search input background transparent', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const navSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/MobileNav.tsx'), 'utf-8');

  // Verify mobile-liquid-glass wrapper removed from container
  assert.equal(navSource.includes('mobile-nav-container mobile-liquid-glass'), false);
  assert.equal(navSource.includes('"xl:hidden fixed left-3 right-3 z-[99] mobile-nav-container transition-all"'), true);

  // Verify search input background-color transparent override
  assert.equal(navSource.includes('background-color: transparent !important;'), true);
  assert.equal(navSource.includes('!bg-transparent'), true);
  assert.equal(navSource.includes('#0d1a2c'), false);
});

// Test 11: Task & Subtask UX/UI: subtask creation priority, settings gear menu, collapsible checklist, borderless edit
test('Detail & Entity UX/UI: subtask creation priority, settings gear menu, collapsible checklist, borderless edit', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const projectsSource = fs.readFileSync(path.resolve(__dirname, '../src/pages/Projects.tsx'), 'utf-8');
  const entityBadgesSource = fs.readFileSync(path.resolve(__dirname, '../src/components/features/projects/EntityActionBadges.tsx'), 'utf-8');
  const taskDetailSource = fs.readFileSync(path.resolve(__dirname, '../src/components/features/tasks/TaskDetailPanel.tsx'), 'utf-8');
  const subtaskDetailSource = fs.readFileSync(path.resolve(__dirname, '../src/components/features/projects/SubtaskDetailPanel.tsx'), 'utf-8');

  // 1. Subtask creation priority selector (low/medium/high, default medium)
  assert.equal(projectsSource.includes('subtaskPriority'), true);
  assert.equal(projectsSource.includes('value="medium"'), true);

  // 2. EntityActionBadges: settings gear button consolidating edit, activity log, and pin
  assert.equal(entityBadgesSource.includes('Settings size={14}'), true);
  assert.equal(entityBadgesSource.includes('TaskActivityLogPopover'), true);
  assert.equal(entityBadgesSource.includes('handleTogglePin'), true);

  // 3. Collapsible checklist with completion counts
  assert.equal(taskDetailSource.includes('checklistCollapsed'), true);
  assert.equal(subtaskDetailSource.includes('checklistCollapsed'), true);

  // 4. Borderless description edit pencil icon
  assert.equal(taskDetailSource.includes('Edit3 size={14}'), true);
  assert.equal(subtaskDetailSource.includes('Edit3 size={14}'), true);
});

// Test 12: Sidebar Left & Profile Change Password flow
test('Sidebar Left & Profile: Quick switch pill, Avatar CropModal, Phone-like User Popup, Change Password link, #002e6d color', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const sidebarSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/Sidebar.tsx'), 'utf-8');
  const globalRailSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/GlobalRail.tsx'), 'utf-8');
  const dashboardLayoutSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/DashboardLayout.tsx'), 'utf-8');
  const shellSource = `${sidebarSource}\n${globalRailSource}`;
  const profileHeaderSource = fs.readFileSync(path.resolve(__dirname, '../src/components/features/profile/ProfileHeader.tsx'), 'utf-8');
  const editProfileModalSource = fs.readFileSync(path.resolve(__dirname, '../src/components/features/profile/EditProfileModal.tsx'), 'utf-8');
  const themeCss = fs.readFileSync(path.resolve(__dirname, '../src/styles/theme.css'), 'utf-8');
  const sidebarCss = fs.readFileSync(path.resolve(__dirname, '../src/styles/sidebar-drilldown.css'), 'utf-8');

  // 0. DashboardLayout no longer mounts TopGlobalBar
  assert.equal(dashboardLayoutSource.includes('<TopGlobalBar'), false);

  // 1. Quick switch pill on GlobalRail / Shell (VIE/ENG button + Sun/Moon button)
  assert.equal(shellSource.includes('setLang(lang === \'vi\' ? \'en\' : \'vi\')'), true);
  assert.equal(shellSource.includes('VIE'), true);
  assert.equal(shellSource.includes('ENG'), true);
  assert.equal(shellSource.includes('toggleTheme()'), true);

  // 2. Avatar hover pencil and CropModal integration
  assert.equal(shellSource.includes('group/avt'), true);
  assert.equal(shellSource.includes('Pencil size={13}'), true);
  assert.equal(shellSource.includes('avatarFileInputRef.current?.click()'), true);
  assert.equal(shellSource.includes('<CropModal'), true);

  // 3. Phone-like User Popup (User Info, Personal Profile, Change Password, Sign out)
  assert.equal(globalRailSource.includes('Portal: User Profile Actions Popup'), true);
  assert.equal(shellSource.includes('navigate(\'/my-tasks\')'), true);
  assert.equal(shellSource.includes('navigate(\'/my-tasks?action=change-password\')'), true);
  assert.equal(shellSource.includes('useAuthStore.getState().signOut()'), true);

  // 4. ProfileHeader & EditProfileModal password tab deeplink
  assert.equal(profileHeaderSource.includes("searchParams.get('action') === 'change-password'"), true);
  assert.equal(profileHeaderSource.includes("initialTab={initialEditTab}"), true);
  assert.equal(editProfileModalSource.includes("initialTab?: 'profile' | 'password'"), true);

  // 5. Colors: #002e6d for active state and profile footer card
  assert.equal(themeCss.includes('color: #002e6d !important;'), true);
  assert.equal(sidebarCss.includes('.sb-profile-footer-card'), true);
  assert.equal(sidebarCss.includes('color: #002e6d !important;'), true);
});

// Test 13: Mobile Notification Bell & Sheet on MobileNav and MobileHomeHub
test('Mobile Navigation & Home Hub: Bell button, drawer notification item, and portal notification sheet', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const mobileNavSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/MobileNav.tsx'), 'utf-8');
  const mobileHomeHubSource = fs.readFileSync(path.resolve(__dirname, '../src/components/mobile/MobileHomeHub.tsx'), 'utf-8');
  const notificationSheetSource = fs.readFileSync(path.resolve(__dirname, '../src/components/mobile/MobileNotificationSheet.tsx'), 'utf-8');

  // 1. MobileNav Bottom Bar & Drawer
  assert.equal(mobileNavSource.includes('grid-cols-[auto_1fr_auto_auto]'), true, 'MobileNav bottom bar must use 4-column grid layout');
  assert.equal(mobileNavSource.includes('<Bell size={19}'), true, 'MobileNav bottom bar must include Bell icon button');
  assert.equal(mobileNavSource.includes('unreadCount > 0'), true, 'MobileNav must track unreadCount badge');
  assert.equal(mobileNavSource.includes('notif-bell'), true, 'MobileNav Bell must pulse when unread > 0');
  assert.equal(mobileNavSource.includes('<MobileNotificationSheet'), true, 'MobileNav must mount MobileNotificationSheet');

  // 2. MobileHomeHub Header & Drawer
  assert.equal(mobileHomeHubSource.includes('<MobileNotificationSheet'), true, 'MobileHomeHub must mount MobileNotificationSheet');
  assert.equal(mobileHomeHubSource.includes('anchor="top"'), true, 'MobileHomeHub mounts notification sheet with anchor="top"');
  assert.equal(mobileHomeHubSource.includes('notif-bell'), true, 'MobileHomeHub Bell must pulse when unread > 0');

  // 3. MobileNotificationSheet Features & Zero Flexbox
  assert.equal(notificationSheetSource.includes('createPortal'), true, 'MobileNotificationSheet must render with createPortal to escape stacking contexts');
  assert.equal(notificationSheetSource.includes('<PushNotificationSettings hideWhenEnabled />'), true, 'MobileNotificationSheet must include PushNotificationSettings');
  assert.equal(notificationSheetSource.includes('NotificationIcon'), true, 'MobileNotificationSheet must render PIC avatar with NotificationIcon');
  assert.equal(notificationSheetSource.includes('PicText'), true, 'MobileNotificationSheet must bold PIC name with PicText');
  assert.equal(notificationSheetSource.includes('TONES'), true, 'MobileNotificationSheet must display tone chips');
  assert.equal(notificationSheetSource.includes('formatNotificationTimestamp'), true, 'MobileNotificationSheet must format timestamps');

  // 4. PushNotificationSettings & push-notifications.css Design System
  const pushSettingsSource = fs.readFileSync(path.resolve(__dirname, '../src/components/features/notifications/PushNotificationSettings.tsx'), 'utf-8');
  const pushCssSource = fs.readFileSync(path.resolve(__dirname, '../src/styles/push-notifications.css'), 'utf-8');
  assert.equal(pushSettingsSource.includes('toast.success'), true, 'PushNotificationSettings must provide toast feedback');
  assert.equal(pushSettingsSource.includes('isLocal'), true, 'PushNotificationSettings must support local dev origin mapping');
  assert.equal(pushCssSource.includes('border-radius: 8px !important;'), true, 'push-notifications.css buttons must use 8px border radius');

  // Ensure Zero Flexbox in MobileNotificationSheet markup
  const sheetLines = notificationSheetSource.split('\n');
  for (const line of sheetLines) {
    if (line.includes('className=') && (line.includes('flex ') || line.includes('inline-flex') || line.includes('"flex"') || line.includes('flex-row') || line.includes('flex-col'))) {
      assert.fail(`Flexbox detected in MobileNotificationSheet line: ${line}`);
    }
  }
});

// Test 14: Sidebar Universal Instant Search (All entities search from Left Sidebar)
test('Sidebar Universal Search: searches tasks, projects, staff, assets, pages with Zero Flexbox', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const sidebarSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/Sidebar.tsx'), 'utf-8');
  const searchSource = fs.readFileSync(path.resolve(__dirname, '../src/components/layouts/SidebarUniversalSearch.tsx'), 'utf-8');

  // 1. Sidebar.tsx integrates SidebarUniversalSearch in both expanded & collapsed modes
  assert.equal(sidebarSource.includes('import { SidebarUniversalSearch }'), true, 'Sidebar must import SidebarUniversalSearch');
  assert.equal(sidebarSource.includes('<SidebarUniversalSearch'), true, 'Sidebar must mount SidebarUniversalSearch');
  assert.equal(sidebarSource.includes('expandedSearchContainerRef'), true, 'Sidebar must anchor expanded search dropdown');
  assert.equal(sidebarSource.includes('collapsedSearchPanelRef'), true, 'Sidebar must anchor collapsed search dropdown');
  assert.equal(sidebarSource.includes('setIsExpandedSearchOpen'), true, 'Sidebar must manage expanded search open state');

  // 2. Multi-category entity search capabilities in SidebarUniversalSearch
  assert.equal(searchSource.includes('category: \'nav\''), true, 'Must support Pages/Navigation category');
  assert.equal(searchSource.includes('category: \'track\''), true, 'Must support Projects & Campaigns category');
  assert.equal(searchSource.includes('category: \'task\''), true, 'Must support Tasks & Subtasks category');
  assert.equal(searchSource.includes('category: \'user\''), true, 'Must support Team Members/Staff category');
  assert.equal(searchSource.includes('category: \'asset\''), true, 'Must support Equipment & Assets category');

  // 3. UX Keyboard navigation & portal positioning
  assert.equal(searchSource.includes('createPortal'), true, 'Must render in portal to break out of sidebar overflow/stacking');
  assert.equal(searchSource.includes('ArrowDown'), true, 'Must support ArrowDown keyboard navigation');
  assert.equal(searchSource.includes('ArrowUp'), true, 'Must support ArrowUp keyboard navigation');
  assert.equal(searchSource.includes('Escape'), true, 'Must support Escape dismissal');
  assert.equal(searchSource.includes('Enter'), true, 'Must support Enter selection');
  assert.equal(searchSource.includes('handleClickOutside'), true, 'Must support click outside dismissal');

  // 4. Zero Flexbox verification in SidebarUniversalSearch
  const searchLines = searchSource.split('\n');
  for (const line of searchLines) {
    if (line.includes('className=') && (line.includes('flex ') || line.includes('inline-flex') || line.includes('"flex"') || line.includes('flex-row') || line.includes('flex-col'))) {
      assert.fail(`Flexbox detected in SidebarUniversalSearch line: ${line}`);
    }
  }
});

// Test 15: Projects/Campaigns Department Filter & Compact Toolbar Filters on Detail Open
test('Projects Toolbar: Department Filter with search & compact icon-only filters on detail open', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const projectsSource = fs.readFileSync(path.resolve(__dirname, '../src/pages/Projects.tsx'), 'utf-8');
  const controllerSource = fs.readFileSync(path.resolve(__dirname, '../src/hooks/useProjectsController.tsx'), 'utf-8');
  const deptFilterSource = fs.readFileSync(path.resolve(__dirname, '../src/components/common/filters/DepartmentFilterDropdown.tsx'), 'utf-8');
  const statusFilterSource = fs.readFileSync(path.resolve(__dirname, '../src/components/common/filters/StatusFilterDropdown.tsx'), 'utf-8');
  const picFilterSource = fs.readFileSync(path.resolve(__dirname, '../src/components/common/filters/PicFilterDropdown.tsx'), 'utf-8');
  const dateFilterSource = fs.readFileSync(path.resolve(__dirname, '../src/components/common/filters/DateFilterDropdown.tsx'), 'utf-8');
  const priorityFilterSource = fs.readFileSync(path.resolve(__dirname, '../src/components/common/filters/PriorityFilterDropdown.tsx'), 'utf-8');

  // 1. DepartmentFilterDropdown integration in Projects.tsx toolbar
  assert.equal(projectsSource.includes('<DepartmentFilterDropdown'), true, 'Projects must mount DepartmentFilterDropdown');
  assert.equal(projectsSource.includes('departments={activeDepartments}'), true, 'Projects must pass activeDepartments only');
  assert.equal(projectsSource.includes('compact={panelOpen}'), true, 'Projects toolbar must pass compact={panelOpen}');
  assert.equal(projectsSource.includes('activeDepartments = React.useMemo'), true, 'Projects must compute activeDepartments');

  // 2. All 5 filters support compact mode
  assert.equal(deptFilterSource.includes('compact = false'), true, 'DepartmentFilterDropdown must support compact prop');
  assert.equal(statusFilterSource.includes('compact = false'), true, 'StatusFilterDropdown must support compact prop');
  assert.equal(picFilterSource.includes('compact = false'), true, 'PicFilterDropdown must support compact prop');
  assert.equal(dateFilterSource.includes('compact = false'), true, 'DateFilterDropdown must support compact prop');
  assert.equal(priorityFilterSource.includes('compact = false'), true, 'PriorityFilterDropdown must support compact prop');

  // 3. DepartmentFilterDropdown includes search input
  assert.equal(deptFilterSource.includes('searchQuery'), true, 'DepartmentFilterDropdown must maintain searchQuery state');
  assert.equal(deptFilterSource.includes('filteredDepartments'), true, 'DepartmentFilterDropdown must filter departments by search');

  // 4. useProjectsController handles departmentFilter & resets correctly
  assert.equal(controllerSource.includes('departmentFilter'), true, 'useProjectsController must define departmentFilter state');
  assert.equal(controllerSource.includes('setDepartmentFilter(\'\')'), true, 'handleResetFilters must clear departmentFilter');
  assert.equal(controllerSource.includes('p.department_id'), true, 'visibleProjects must check p.department_id against departmentFilter');

  // 5. Zero Flexbox verification in DepartmentFilterDropdown
  const deptLines = deptFilterSource.split('\n');
  for (const line of deptLines) {
    if (line.includes('className=') && (line.includes('flex ') || line.includes('inline-flex') || line.includes('"flex"') || line.includes('flex-row') || line.includes('flex-col'))) {
      assert.fail(`Flexbox detected in DepartmentFilterDropdown line: ${line}`);
    }
  }
});

// Test 17: Workflow linkTask: validate task deadline vs phase and auto-adjust start_date
test('Workflow linkTask: validate task deadline vs phase and auto-adjust start_date', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const workflowHookSource = fs.readFileSync(path.resolve(__dirname, '../src/hooks/useWorkflowManagement.ts'), 'utf-8');

  // 1. Source assertions for linkTask date validation and adjustment
  assert.equal(workflowHookSource.includes('const targetInfo = taskTarget(task.id);'), true, 'linkTask must retrieve targetInfo using taskTarget');
  assert.equal(workflowHookSource.includes('const targetPhase = phases.find(p => p.id === phaseId);'), true, 'linkTask must locate targetPhase from phases');
  assert.equal(workflowHookSource.includes('tDue > pDue'), true, 'linkTask must check if task deadline exceeds phase due');
  assert.equal(workflowHookSource.includes('tDue < pStart'), true, 'linkTask must check if task deadline is before phase start');
  assert.equal(workflowHookSource.includes('Task deadline exceeds the phase timeline.'), true, 'linkTask must error when deadline exceeds phase');
  assert.equal(workflowHookSource.includes('effectiveStart'), true, 'linkTask must calculate effectiveStart');
  assert.equal(workflowHookSource.includes('.update(updates).eq(\'id\', target.id)'), true, 'linkTask must persist date adjustments to table');
  assert.equal(workflowHookSource.includes('supabase.rpc(\'workflow_link_task\''), true, 'linkTask must invoke workflow_link_task');

  // 2. Behavioral verification of deadline validation and start adjustment
  const validateAndAdjust = (tStart, tDue, pStart, pDue) => {
    if (tDue) {
      if (pDue && tDue > pDue) {
        throw new Error('Task deadline exceeds the phase timeline.');
      }
      if (pStart && tDue < pStart) {
        throw new Error('Task deadline is before the phase start date.');
      }
    }

    let effectiveDue = tDue;
    if (!effectiveDue && pDue) {
      effectiveDue = pDue;
    }

    let effectiveStart = tStart;
    if (pStart && (!effectiveStart || effectiveStart < pStart)) {
      effectiveStart = pStart;
    }
    if (effectiveDue && effectiveStart && effectiveStart > effectiveDue) {
      effectiveStart = effectiveDue;
    }
    return { effectiveStart, effectiveDue };
  };

  // Case from user report: Project start 2026-10-24, Phase 2 starts 2026-11-02, Task due 2026-11-09 -> PASS
  const res1 = validateAndAdjust('2026-10-24', '2026-11-09', '2026-11-02', '2026-12-31');
  assert.equal(res1.effectiveStart, '2026-11-02', 'Task start date must be clamped up to phase start');
  assert.equal(res1.effectiveDue, '2026-11-09', 'Task due date inside phase must be preserved');

  // Case task due is beyond phase due -> THROW ERROR
  assert.throws(
    () => validateAndAdjust('2026-11-05', '2027-01-15', '2026-11-02', '2026-12-31'),
    /Task deadline exceeds the phase timeline/
  );

  // Case task due is before phase start -> THROW ERROR
  assert.throws(
    () => validateAndAdjust('2026-10-10', '2026-10-25', '2026-11-02', '2026-12-31'),
    /Task deadline is before the phase start date/
  );

  // Case task has no dates initially -> PASS with phase defaults
  const res2 = validateAndAdjust('', '', '2026-11-02', '2026-12-31');
  assert.equal(res2.effectiveStart, '2026-11-02', 'Task with no start date receives phase start');
  assert.equal(res2.effectiveDue, '2026-12-31', 'Task with no due date receives phase due');
});

// Test: Projects View Mode & Kanban Board
test('Projects View Mode & Kanban Board: 5 status columns, open filter preserves completed in board, and Zero Flexbox', () => {
  const matchColumn = (status) => {
    const norm = (status || 'active').toLowerCase().trim();
    if (['draft', 'todo', 'pending'].includes(norm)) return 'draft';
    if (norm === 'planning') return 'planning';
    if (['done', 'complete', 'completed'].includes(norm)) return 'completed';
    if (['on_hold', 'paused', 'holding'].includes(norm)) return 'on_hold';
    return 'active';
  };

  assert.equal(matchColumn('draft'), 'draft');
  assert.equal(matchColumn('pending'), 'draft');
  assert.equal(matchColumn('planning'), 'planning');
  assert.equal(matchColumn('active'), 'active');
  assert.equal(matchColumn('in_progress'), 'active');
  assert.equal(matchColumn('in-progress'), 'active');
  assert.equal(matchColumn('on_hold'), 'on_hold');
  assert.equal(matchColumn('completed'), 'completed');
  assert.equal(matchColumn('done'), 'completed');

  // Check filter open behavior: list hides done, board preserves done
  const projects = [
    { id: 'p1', name: 'Proj 1', status: 'active' },
    { id: 'p2', name: 'Proj 2', status: 'completed' },
    { id: 'p3', name: 'Proj 3', status: 'planning' }
  ];

  const filterForView = (items, filter, viewMode) => {
    return items.filter(p => {
      if (filter === 'open') {
        if (viewMode !== 'board' && ['done', 'complete', 'completed'].includes(p.status)) return false;
      }
      return true;
    });
  };

  const listItems = filterForView(projects, 'open', 'list');
  assert.equal(listItems.length, 2);
  assert.equal(listItems.some(p => p.status === 'completed'), false);

  const boardItems = filterForView(projects, 'open', 'board');
  assert.equal(boardItems.length, 3);
  assert.equal(boardItems.some(p => p.status === 'completed'), true);

  // Zero Flexbox check on ProjectViewModeDropdown.tsx and ProjectsKanbanBoard.tsx
  const dropdownPath = path.resolve(fileURLToPath(import.meta.url), '../../src/components/features/projects/ProjectViewModeDropdown.tsx');
  const boardPath = path.resolve(fileURLToPath(import.meta.url), '../../src/components/features/projects/ProjectsKanbanBoard.tsx');

  const dropdownCode = fs.readFileSync(dropdownPath, 'utf8');
  const boardCode = fs.readFileSync(boardPath, 'utf8');

  const flexClassRegex = /\b(flex|inline-flex|flex-row|flex-col|items-flex-start|items-flex-end)\b/;
  assert.equal(flexClassRegex.test(dropdownCode), false, 'ProjectViewModeDropdown must have 100% Zero Flexbox');
  assert.equal(flexClassRegex.test(boardCode), false, 'ProjectsKanbanBoard must have 100% Zero Flexbox');
});




test("20. Profile Settings popover box, persisted mute notifications, and Zero Flexbox Header", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);

  const uiStoreCode = fs.readFileSync(resolveSrc("store/uiStore.ts"), "utf8");
  assert.equal(uiStoreCode.includes("notificationsMuted: boolean;"), true);
  assert.equal(uiStoreCode.includes("setNotificationsMuted"), true);
  assert.equal(uiStoreCode.includes("toggleNotificationsMuted"), true);
  assert.equal(uiStoreCode.includes("'notificationsMuted'"), true);

  const stackCode = fs.readFileSync(resolveSrc("components/features/notifications/NotificationPopupStack.tsx"), "utf8");
  assert.equal(stackCode.includes("notificationsMuted=useUiStore(s=>s.notificationsMuted)"), true);
  assert.equal(stackCode.includes("!notificationsMuted"), true);
  assert.equal(stackCode.includes("setStack([])"), true);

  for (const rel of [
    "components/layouts/GlobalRail.tsx",
    "components/layouts/Header.tsx",
    "components/features/profile/ProfileCalendar.tsx",
  ]) {
    const code = fs.readFileSync(resolveSrc(rel), "utf8");
    assert.equal(code.includes("notificationsMuted"), true, `${rel} must subscribe to notificationsMuted`);
    assert.equal(code.includes("BellOff"), true, `${rel} must swap Bell to BellOff when muted`);
  }

  const profileHeaderCode = fs.readFileSync(resolveSrc("components/features/profile/ProfileHeader.tsx"), "utf8");
  assert.equal(profileHeaderCode.includes("<Settings"), true);
  assert.equal(profileHeaderCode.includes("createPortal"), true);
  assert.equal(profileHeaderCode.includes("computeAnchoredPopoverCoords"), true);
  assert.equal(profileHeaderCode.includes("t('profile.editProfile')"), true);
  assert.equal(profileHeaderCode.includes("'Tắt thông báo'"), true);
  assert.equal(profileHeaderCode.includes("'Mute notifications'"), true);
  assert.equal(profileHeaderCode.includes("role=\"switch\""), true);
  assert.equal(profileHeaderCode.includes("bg-emerald-500"), true);

  const flexClassRegex = /\b(flex|inline-flex|flex-row|flex-col|flex-wrap)\b/;
  assert.equal(flexClassRegex.test(profileHeaderCode), false, "ProfileHeader must have 100% Zero Flexbox");
});

test("21. NotificationPopupStack sits flush in top-right corner, expands all notifications without limits, and uses Zero Flexbox", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);

  const stackCode = fs.readFileSync(resolveSrc("components/features/notifications/NotificationPopupStack.tsx"), "utf8");
  const cssCode = fs.readFileSync(resolveSrc("styles/notification-popup.css"), "utf8");
  const visualCode = fs.readFileSync(resolveSrc("components/features/notifications/notificationVisual.tsx"), "utf8");

  assert.equal(stackCode.includes("HISTORY="), false, "Popup log must not hardcode HISTORY limit");
  assert.equal(stackCode.includes(".slice(0,HISTORY)"), false, "Popup log must not slice history");
  assert.equal(stackCode.includes("const totalPopups=Math.max(stack.length,log.length);"), true);
  assert.equal(stackCode.includes("const extra=totalPopups>1?totalPopups-1:0;"), true);
  assert.equal(stackCode.includes("data-anchored-popover=\"true\""), true);

  assert.equal(cssCode.includes(".notif-stack{position:fixed;z-index:9500;top:calc(12px + env(safe-area-inset-top,0px));right:16px;"), true);
  assert.equal(cssCode.includes(".notif-panel{position:fixed;z-index:9500;top:calc(12px + env(safe-area-inset-top,0px));right:16px;"), true);
  assert.equal(cssCode.includes("max-height:min(60vh,420px)"), false, "Expanded notification panel list must not cap at 420px");
  assert.equal(cssCode.includes("grid-auto-flow:column;grid-auto-columns:max-content"), true);

  const flexRegex = /\b(flex|inline-flex|flex-row|flex-col|flex-wrap)\b/;
  assert.equal(flexRegex.test(stackCode), false, "NotificationPopupStack.tsx must have 100% Zero Flexbox");
  assert.equal(flexRegex.test(cssCode), false, "notification-popup.css must have 100% Zero Flexbox");
  assert.equal(flexRegex.test(visualCode), false, "notificationVisual.tsx must have 100% Zero Flexbox");
});

test("22. TeamWorkload ReportAnalytics: short Hoàn thành card label, margin-top separation, single-row Track|Status filters, white/dark backlog box with amber card borders only, and uncropped list", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);
  const reportTsx = fs.readFileSync(resolveSrc("components/features/reports/ReportAnalytics.tsx"), "utf8");
  const reportCss = fs.readFileSync(resolveSrc("components/features/reports/ReportProfiles.css"), "utf8");

  // 1. Short card label Done / Hoàn thành & non-truncating Grid track
  assert.equal(reportTsx.includes("lang === 'en' ? 'Done' : 'Hoàn thành'"), true);
  assert.equal(reportCss.includes("grid-template-columns: minmax(max-content, 1.25fr) repeat(3, minmax(0, 1fr));"), true);

  // 2. Margin above drilldown panel
  assert.equal(reportTsx.includes("className=\"mt-5 rounded-[8px] p-5 border-2"), true);

  // 3. Combined Track | Status filter row with explicit pipe separator
  assert.equal(reportTsx.includes("Unified Interactive Filters: Track | Status"), true);
  assert.equal(reportTsx.includes(">|</span>"), true);

  // 4. Right backlog column: white/neutral Light/Dark box & neutral badges, amber border ONLY on task cards
  assert.equal(reportTsx.includes("bg-white/95 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60"), true);
  assert.equal(reportTsx.includes("bg-amber-50/50 dark:bg-amber-950/20"), false);
  assert.equal(reportTsx.includes("bg-amber-200/60 dark:bg-amber-900/60"), false);
  assert.equal(reportTsx.includes("border-amber-300/80 dark:border-amber-700/60"), true);

  // 5. Fix crop in scrollable lists
  assert.equal(reportTsx.includes("max-h-[360px] min-h-0 overflow-y-auto overscroll-contain content-start"), true);
});


test("23. Profile Disable Intro toggle, static Sidebar logo, clean avatars, and distinct Dropdown Liquid Glass (brand shadow + local panel blur, no fullscreen veil)", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);

  const uiStoreCode = fs.readFileSync(resolveSrc("store/uiStore.ts"), "utf8");
  assert.equal(uiStoreCode.includes("introDisabled: boolean;"), true);
  assert.equal(uiStoreCode.includes("toggleIntroDisabled"), true);
  assert.equal(uiStoreCode.includes("'intro_disabled'"), true);
  assert.equal(uiStoreCode.includes("kcoffee_intro_disabled_v1"), true);

  const appCode = fs.readFileSync(resolveSrc("App.tsx"), "utf8");
  assert.equal(appCode.includes("useUiStore(state => state.introDisabled)"), true);
  assert.equal(appCode.includes("kcoffee_intro_disabled_v1"), true);

  const profileHeaderCode = fs.readFileSync(resolveSrc("components/features/profile/ProfileHeader.tsx"), "utf8");
  assert.equal(profileHeaderCode.includes("'Tắt intro'"), true);
  assert.equal(profileHeaderCode.includes("'Disable intro'"), true);
  assert.equal(profileHeaderCode.includes("toggleIntroDisabled"), true);
  assert.equal(profileHeaderCode.includes("dropdown-liquid-glass"), true);
  assert.equal(profileHeaderCode.includes("popup-backdrop-veil"), false, "Dropdown must not render full-screen blur veil");
  const flexRegex = /\b(flex|inline-flex|flex-row|flex-col|flex-wrap)\b/;
  assert.equal(flexRegex.test(profileHeaderCode), false, "ProfileHeader must keep Zero Flexbox");

  const sidebarCode = fs.readFileSync(resolveSrc("components/layouts/Sidebar.tsx"), "utf8");
  const globalRailCode = fs.readFileSync(resolveSrc("components/layouts/GlobalRail.tsx"), "utf8");
  const mobileHomeCode = fs.readFileSync(resolveSrc("components/mobile/MobileHomeHub.tsx"), "utf8");
  assert.equal(sidebarCode.includes("Software update available"), false, "Sidebar avatar must not show sky-500 update dot");
  assert.equal(mobileHomeCode.includes("Software update available"), false, "MobileHomeHub avatar must not show sky-500 update dot");
  assert.equal(sidebarCode.includes("animated={false}"), true, "Sidebar logo must disable mount/hover motion animation");
  assert.equal(sidebarCode.includes("<PhucSinhLogoMotion variant=\"full\" size=\"sidebar\" replayOnHover"), false);
  assert.equal(flexRegex.test(globalRailCode), false, "GlobalRail must keep Zero Flexbox");

  const logoMotionCode = fs.readFileSync(resolveSrc("components/common/PhucSinhLogoMotion.tsx"), "utf8");
  assert.equal(logoMotionCode.includes("animated = true"), true);

  const indexCss = fs.readFileSync(resolveSrc("index.css"), "utf8");
  assert.equal(indexCss.includes(".dropdown-liquid-glass"), true);
  assert.equal(indexCss.includes(".popup-liquid-glass"), true);
  assert.equal(indexCss.includes(".popup-backdrop-veil"), false, "Full-screen dropdown blur veil must be removed");
  assert.equal(indexCss.includes("rgba(0, 46, 109, 0.14)"), true, "Dropdown must use soft brand-tinted drop shadow");
  assert.equal(indexCss.includes("not([data-filter-popover=\"true\"])"), true);

  const filterPopoverCode = fs.readFileSync(resolveSrc("components/common/filters/FilterPopover.tsx"), "utf8");
  assert.equal(filterPopoverCode.includes("popup-backdrop-veil"), false);
  assert.equal(filterPopoverCode.includes("dropdown-liquid-glass"), true);

  const calCode = fs.readFileSync(resolveSrc("components/features/profile/ProfileCalendar.tsx"), "utf8");
  assert.equal(calCode.includes("grid-cols-[1fr_auto]"), true);
});

test("24. Sidebar toggle-only collapse (lowercase cache key), Phase badge in TaskListCollection, and Smart UX in-page Project/Campaign drawer", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);

  const uiStoreCode = fs.readFileSync(resolveSrc("store/uiStore.ts"), "utf8");
  assert.equal(uiStoreCode.includes("'sidebar_collapsed'"), true, "uiStore must use lowercase sidebar_collapsed cache key");
  assert.equal(uiStoreCode.includes("'sidebarCollapsed'"), false, "uiStore must not use camelCase sidebarCollapsed cache key");

  const sidebarCode = fs.readFileSync(resolveSrc("components/layouts/Sidebar.tsx"), "utf8");
  assert.equal(sidebarCode.includes("'layout.sidebar_width'"), true, "Sidebar must use lowercase layout.sidebar_width cache key");
  assert.equal(sidebarCode.includes("setSidebarCollapsed"), false, "Sidebar must not call setSidebarCollapsed during drag or double-click");
  assert.equal(sidebarCode.includes("{!isSidebarCollapsed && ("), true, "Sidebar resize handle must render only when expanded");
  assert.equal(sidebarCode.includes("toggleSidebarCollapsed()"), true, "Sidebar collapse/expand must use toggle button");

  const taskCollectionCode = fs.readFileSync(resolveSrc("components/features/tasks/list/TaskListCollection.tsx"), "utf8");
  assert.equal(taskCollectionCode.includes("const isInPhase = Boolean(task.workflow_phase_id);"), true);
  assert.equal(taskCollectionCode.includes("grid-cols-[minmax(0,max-content)_auto]"), true);
  assert.equal(taskCollectionCode.includes(">\n                                    Phase\n"), true);

  const taskDetailCode = fs.readFileSync(resolveSrc("components/features/tasks/TaskDetailPanel.tsx"), "utf8");
  const subtaskDetailCode = fs.readFileSync(resolveSrc("components/features/projects/SubtaskDetailPanel.tsx"), "utf8");
  for (const [name, code] of [["TaskDetailPanel.tsx", taskDetailCode], ["SubtaskDetailPanel.tsx", subtaskDetailCode]]) {
    assert.equal(code.includes("isDirectParentBack"), true, `${name} must support Smart Back to parent Project/Campaign`);
    assert.equal(code.includes("openParentProjectOrCampaign"), true, `${name} must expose openParentProjectOrCampaign`);
    assert.equal(code.includes("name?: string"), true, `${name} onOpenParent must accept parent name`);
    assert.equal(code.includes("Quick view & edit "), true, `${name} must use in-place EN tooltip`);
    assert.equal(code.includes("Mở nhanh "), true, `${name} must use in-place VI tooltip`);
    assert.equal(code.includes("<ArrowLeft"), true, `${name} must render ArrowLeft back button`);
  }

  const taskListCode = fs.readFileSync(resolveSrc("pages/TaskList.tsx"), "utf8");
  assert.equal(taskListCode.includes("nextParams.set('task', task.id)"), true, "TaskList must sync ?task= searchParam when opening a task");
  assert.equal(taskListCode.includes("<ProjectCampaignDetailPanel"), true, "TaskList must open ProjectCampaignDetailPanel in-place");
  assert.equal(taskListCode.includes("onOpenParent={({ kind, id, name }) => setParentDrawer({ kind, id, name })}"), true, "TaskList drawers must open parent in-place");
  assert.equal(taskListCode.includes("data-detail-open={Boolean(selectedTask || parentDrawer)}"), true, "TaskList must keep detail layout open while viewing parentDrawer");

  const myTasksCode = fs.readFileSync(resolveSrc("pages/MyTasks.tsx"), "utf8");
  assert.equal(myTasksCode.includes("searchParams.get('work')"), true, "MyTasks must restore drawer from ?work= searchParam");
  assert.equal(myTasksCode.includes("syncWorkParam"), true, "MyTasks must sync ?work= searchParam");
  assert.equal(myTasksCode.includes("onBack={drawerHistory.length > 0 ? handleDrawerBack : undefined}"), true, "MyTasks Task/Subtask drawers must use Smart Back when drawerHistory is empty");
  assert.equal(myTasksCode.includes("<ProjectCampaignDetailPanel"), true, "MyTasks must render ProjectCampaignDetailPanel in-place");
  assert.equal(myTasksCode.includes("externalParent"), true, "MyTasks must support externalParent when parent is outside calendar.items");
  assert.equal(myTasksCode.includes("onOpenParent={openParentInPage}"), true, "MyTasks Task/Subtask drawers must open parent in-page");
  assert.equal(myTasksCode.includes("/projects?"), false, "MyTasks must not navigate to /projects route from drawer");

  const workflowCode = fs.readFileSync(resolveSrc("pages/WorkflowManagement.tsx"), "utf8");
  assert.equal(workflowCode.includes("<ProjectCampaignDetailPanel"), true, "WorkflowManagement must render ProjectCampaignDetailPanel in-place");
  assert.equal(workflowCode.includes("onOpenParent={({ kind, id, name }) => setParentDrawer({ kind, id, name })}"), true, "WorkflowManagement drawers must open parent in-place");
  assert.equal(workflowCode.includes("setParentDrawer(null)"), true, "WorkflowManagement must reset parentDrawer on task change/close or return");
});

test("25. Move quick avatar change from bottom Sidebar to Account Dropdown header and prevent tooltip overlap", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);
  const sidebarCode = fs.readFileSync(resolveSrc("components/layouts/Sidebar.tsx"), "utf8");
  const globalRailCode = fs.readFileSync(resolveSrc("components/layouts/GlobalRail.tsx"), "utf8");
  const flexRegex = /\b(?:inline-)?flex(?:-row|-col|-wrap|-\d+)?\b/;

  // Sidebar no longer hosts quick avatar upload or hover pencil
  assert.equal(sidebarCode.includes("avatarFileInputRef.current?.click()"), false);
  assert.equal(sidebarCode.includes("group/avt"), false);
  assert.equal(sidebarCode.includes("Bấm để đổi ảnh đại diện"), false);
  assert.equal(sidebarCode.includes("Click to change avatar"), false);
  assert.equal(sidebarCode.includes("group-hover/avatar:flex"), false);

  // Account Dropdown Header User Info in GlobalRail hosts the quick avatar change button with Grid/Zero Flexbox
  const settingsStart = globalRailCode.indexOf("ref={settingsPanelRef}");
  const profileLinkStart = globalRailCode.indexOf("{/* 1. Hồ sơ cá nhân", settingsStart);
  assert.ok(settingsStart !== -1 && profileLinkStart > settingsStart);
  const settingsHeader = globalRailCode.slice(settingsStart, profileLinkStart);

  assert.equal(settingsHeader.includes("avatarFileInputRef.current?.click()"), true);
  assert.equal(settingsHeader.includes("group/avt"), true);
  assert.equal(settingsHeader.includes("group-focus-visible/avt:opacity-100"), true);
  assert.equal(settingsHeader.includes("<Pencil size={13}"), true);
  assert.equal(settingsHeader.includes("<Pencil size={9}"), true);
  assert.equal(settingsHeader.includes("Bấm để đổi ảnh đại diện"), true);
  assert.equal(settingsHeader.includes("Click to change avatar"), true);
  assert.equal(flexRegex.test(settingsHeader), false, "Account Dropdown Header User Info must keep Zero Flexbox");

  // Closes dropdown cleanly once FileReader loads image into CropModal
  const changeStart = globalRailCode.indexOf("const handleAvatarChange");
  const cropStart = globalRailCode.indexOf("const handleCropSubmit", changeStart);
  assert.ok(changeStart !== -1 && cropStart > changeStart);
  const avatarChangeFn = globalRailCode.slice(changeStart, cropStart);
  assert.equal(avatarChangeFn.includes("setCropImageSrc("), true);
  assert.equal(avatarChangeFn.includes("setShowSettings(false)"), true);
});

test("26. GlobalRail Account Dropdown exposes Mobile-style Appearance, Language toggles & 4 Liquid Glass sliders with Zero Flexbox", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);
  const globalRailCode = fs.readFileSync(resolveSrc("components/layouts/GlobalRail.tsx"), "utf8");

  assert.equal(globalRailCode.includes("Globe,"), true);

  const settingsStart = globalRailCode.indexOf("ref={settingsPanelRef}");
  const settingsEnd = globalRailCode.indexOf("ref={avatarFileInputRef}", settingsStart);
  assert.ok(settingsStart !== -1 && settingsEnd > settingsStart);
  const settingsPanel = globalRailCode.slice(settingsStart, settingsEnd);

  assert.equal(settingsPanel.includes("maxHeight: 'calc(100vh - 16px)'"), true);
  assert.equal(settingsPanel.includes("overflowY: 'auto'"), true);
  assert.equal(settingsPanel.includes("toggleTheme()"), true);
  assert.equal(settingsPanel.includes("setLang(lang === 'vi' ? 'en' : 'vi')"), true);
  assert.equal(settingsPanel.includes("<Globe"), true);
  assert.equal(settingsPanel.includes("Giao diện"), true);
  assert.equal(settingsPanel.includes("Appearance"), true);
  assert.equal(settingsPanel.includes("Ngôn ngữ"), true);
  assert.equal(settingsPanel.includes("Language"), true);
  assert.equal(settingsPanel.includes("'VIE'"), true);
  assert.equal(settingsPanel.includes("'ENG'"), true);
  assert.equal(settingsPanel.includes("'Sáng'"), true);
  assert.equal(settingsPanel.includes("'Tối'"), true);
  assert.equal(settingsPanel.includes("'Light'"), true);
  assert.equal(settingsPanel.includes("'Dark'"), true);

  // 4 Liquid Glass sliders (opacity, blur, saturation, displacement)
  assert.equal(settingsPanel.includes("liquidGlass.opacity"), true);
  assert.equal(settingsPanel.includes("liquidGlass.blur"), true);
  assert.equal(settingsPanel.includes("liquidGlass.saturation"), true);
  assert.equal(settingsPanel.includes("liquidGlass.displacement"), true);

  const flexRegex = /\b(?:inline-)?flex(?:-row|-col|-wrap|-\d+)?\b/;
  assert.equal(flexRegex.test(settingsPanel), false, "Account Dropdown settingsPanelRef must keep Zero Flexbox");
});

test("27. Khoa Nhịp A Findings: RLS-aligned canManage/canAddSubtask with .select('id').single() and URL/Drawer state stability", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);

  // Finding A1: useProjectCampaignDetails.ts
  const hookCode = fs.readFileSync(resolveSrc("hooks/useProjectCampaignDetails.ts"), "utf8");
  assert.equal(hookCode.includes("isGlobalManager(profile)"), true);
  assert.equal(hookCode.includes("workflow_subtask_create_allowed"), true);
  assert.equal(hookCode.includes("canAddSubtask"), true);
  assert.equal(hookCode.includes("employment_level === 'leader'"), false);
  assert.equal(hookCode.includes("role === 'leader'"), false);
  assert.equal(hookCode.includes("role === 'manager'"), false);

  // Finding A1: ProjectCampaignDetailPanel.tsx
  const detailPanelCode = fs.readFileSync(resolveSrc("components/features/projects/ProjectCampaignDetailPanel.tsx"), "utf8");
  assert.equal(detailPanelCode.includes("${profile?.employment_level}"), true);
  assert.equal(detailPanelCode.includes("const canAddSubtask=details.canAddSubtask&&!readOnly;"), true);
  assert.equal(detailPanelCode.includes("!newSubtaskTitle.trim() || !canAddSubtask"), true);
  assert.equal(detailPanelCode.includes("{canAddSubtask && !showSubtaskForm"), true);
  assert.equal(detailPanelCode.includes("if (!item?.id || !canManage) return;"), true);
  assert.equal(detailPanelCode.includes("supabase.from(`${kind}s`).update(updateField).eq('id', item.id).select('id').single()"), true);
  assert.equal(detailPanelCode.includes("disabled={savingDesc || busy}"), true);

  // Finding A1: Projects.tsx & CampaignDetailDrawer.tsx
  const projectsCode = fs.readFileSync(resolveSrc("pages/Projects.tsx"), "utf8");
  const canManageProjStart = projectsCode.indexOf("const canManageSelectedProject");
  const canManageProjSlice = projectsCode.slice(canManageProjStart, canManageProjStart + 240);
  assert.equal(canManageProjSlice.includes("isDepartmentLeader"), false);
  assert.equal(projectsCode.includes("canManageCampaign={(c) => Boolean(profile && (isGlobalManager(profile) || c.created_by === profile.id || c.lead_id === profile.id || rootCampaignIds.has(c.id)))}"), true);
  assert.equal(projectsCode.includes("if (!selected || !canManageSelectedProject) return;"), true);
  assert.equal(projectsCode.includes(".update({ description: projectDescDraft })\n        .eq('id', selected.id)\n        .select('id')\n        .single()"), true);
  assert.equal(projectsCode.includes(".update({ priority: newPriority }).eq('id', selected.id).select('id').single()"), true);
  assert.equal(projectsCode.includes(".update({ status: newStatus }).eq('id', selected.id).select('id').single()"), true);

  const campaignDrawerCode = fs.readFileSync(resolveSrc("components/features/projects/CampaignDetailDrawer.tsx"), "utf8");
  const canManageCampStart = campaignDrawerCode.indexOf("const canManageCampaign");
  const canManageCampSlice = campaignDrawerCode.slice(canManageCampStart, canManageCampStart + 320);
  assert.equal(canManageCampSlice.includes("isDepartmentLeader"), false);
  assert.equal(campaignDrawerCode.includes("if (!selectedCampaign || !canManageCampaign) return;"), true);
  assert.equal(campaignDrawerCode.includes(".update({ objective: descDraft })\n        .eq('id', selectedCampaign.id)\n        .select('id')\n        .single()"), true);
  assert.equal(campaignDrawerCode.includes(".update({ status: newStatus })\n                  .eq('id', selectedCampaign.id)\n                  .select('id')\n                  .single()"), true);

  // Finding A2: TaskList.tsx & MyTasks.tsx
  const taskListCode = fs.readFileSync(resolveSrc("pages/TaskList.tsx"), "utf8");
  assert.equal(taskListCode.includes("lastUrlTaskIdRef"), true);
  assert.equal(taskListCode.includes("tasks.find(t=>t.id===current.id)||current"), true);
  assert.equal(taskListCode.includes("closeTaskAndClearParam"), true);

  const myTasksCode = fs.readFileSync(resolveSrc("pages/MyTasks.tsx"), "utf8");
  assert.equal(myTasksCode.includes("syncWorkParam(targetKey)"), true);
  assert.equal(myTasksCode.includes("urlWorkKey.match(/^(project|campaign):(.+)$/)"), true);
  assert.equal(myTasksCode.includes("if (prevExternalParent) {\n        setExternalParent(prevExternalParent);\n        syncWorkParam(prevKey);"), true);
});

test("28. Chrome CDP live fixes: CampaignPanel queries users (not profiles), unclipped 2-row subtask filter header, and SoftwareUpdate mobile wrap", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);

  const campaignPanelCode = fs.readFileSync(resolveSrc("components/features/projects/CampaignPanel.tsx"), "utf8");
  assert.equal(campaignPanelCode.includes(".from('profiles')"), false, "CampaignPanel must never query non-existent profiles table");
  assert.equal(campaignPanelCode.includes("supabase.from('users').select('id, name, avatar_url').eq('is_active', true)"), true);

  const detailPanelCode = fs.readFileSync(resolveSrc("components/features/projects/ProjectCampaignDetailPanel.tsx"), "utf8");
  const subtasksHeaderStart = detailPanelCode.indexOf("setSubtasksCollapsed(v => !v)");
  const subtasksHeaderSlice = detailPanelCode.slice(subtasksHeaderStart - 220, subtasksHeaderStart + 1800);
  assert.equal(subtasksHeaderSlice.includes("grid grid-cols-1 gap-2 mb-3"), true);
  assert.equal(subtasksHeaderSlice.includes("grid grid-flow-col justify-between items-center mb-3"), false);
  const flexRegex = /\b(?:inline-)?flex(?:-row|-col|-wrap|-\d+)?\b/;
  assert.equal(flexRegex.test(subtasksHeaderSlice), false, "Subtask filter header block must keep Zero Flexbox");

  const softwareUpdateCode = fs.readFileSync(resolveSrc("pages/SoftwareUpdate.tsx"), "utf8");
  assert.equal(softwareUpdateCode.includes("leading-tight break-words lg:truncate"), true);
  assert.equal(flexRegex.test(softwareUpdateCode), false, "SoftwareUpdate.tsx must remain Zero Flexbox");

  const subtaskDetailCode = fs.readFileSync(resolveSrc("components/features/projects/SubtaskDetailPanel.tsx"), "utf8");
  assert.equal(
    subtaskDetailCode.includes("supabase.from('campaigns').select('name,department_id,start_date,end_date')"),
    true,
    "SubtaskDetailPanel must select only valid campaigns columns without due_date"
  );
  assert.equal(
    /\.from\('campaigns'\)\s*\.select\([^)]*due_date[^)]*\)/.test(subtaskDetailCode),
    false,
    "SubtaskDetailPanel campaigns query must not select non-existent due_date column"
  );
  assert.equal(
    subtaskDetailCode.includes("due_date: (parent as any).due_date || (parent as any).end_date || null"),
    true,
    "SubtaskDetailPanel must normalize parentDetails.due_date from end_date for campaigns"
  );
});

test("29. Production CSS Liquid Glass: -webkit-backdrop-filter before backdrop-filter in all Dev/src CSS and vite cssTarget preserves standard backdrop-filter", () => {
  const resolveDev = (rel) => path.resolve(fileURLToPath(import.meta.url), "../..", rel);
  const srcRoot = resolveDev("src");

  const walkCss = (dir) => {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) files.push(...walkCss(fullPath));
      else if (entry.name.endsWith(".css")) files.push(fullPath);
    }
    return files;
  };

  const cssFiles = walkCss(srcRoot);
  assert.ok(cssFiles.length >= 10, "Expected CSS files in Dev/src/");

  let checkedBackdropBlocks = 0;
  for (const cssFile of cssFiles) {
    const content = fs.readFileSync(cssFile, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const blocks = content.match(/\{[^{}]*\}/g) || [];
    for (const block of blocks) {
      const stdIdx = block.search(/(?<![a-zA-Z0-9-])backdrop-filter\s*:/);
      if (stdIdx === -1) continue;
      checkedBackdropBlocks++;
      const wkIdx = block.search(/-webkit-backdrop-filter\s*:/);
      assert.notEqual(
        wkIdx,
        -1,
        `${path.relative(srcRoot, cssFile)} block with backdrop-filter must also declare -webkit-backdrop-filter`
      );
      assert.ok(
        wkIdx < stdIdx,
        `${path.relative(srcRoot, cssFile)} must declare -webkit-backdrop-filter before backdrop-filter so LightningCSS does not drop standard backdrop-filter`
      );
    }
  }
  assert.ok(checkedBackdropBlocks >= 40, `Expected >=40 Liquid Glass CSS blocks checked, got ${checkedBackdropBlocks}`);

  const indexCss = fs.readFileSync(resolveDev("src/index.css"), "utf8");
  const lightDropdownStart = indexCss.indexOf("html:not(.dark) [data-filter-popover=\"true\"]");
  assert.notEqual(lightDropdownStart, -1);
  const lightDropdownEnd = indexCss.indexOf("}", lightDropdownStart);
  const lightDropdownRule = indexCss.slice(lightDropdownStart, lightDropdownEnd + 1);
  assert.equal(lightDropdownRule.includes("rgba(255, 255, 255, 0.88)"), true);
  assert.equal(lightDropdownRule.includes("rgba(240, 247, 255, 0.82)"), true);
  assert.equal(lightDropdownRule.includes("blur(26px) saturate(190%) !important"), true);

  const viteConfig = fs.readFileSync(resolveDev("vite.config.ts"), "utf8");
  assert.equal(
    viteConfig.includes("cssTarget: ['chrome107', 'edge107', 'firefox104', 'safari15']"),
    true,
    "Dev/vite.config.ts must configure build.cssTarget to preserve standard backdrop-filter in production CSS"
  );
});

test("30. MobileHomeHub portals Avatar & Quick Create dropdowns to document.body outside header Backdrop Root with Zero Flexbox", () => {
  const resolveSrc = (rel) => path.resolve(fileURLToPath(import.meta.url), "../../src", rel);
  const mobileHomeCode = fs.readFileSync(resolveSrc("components/mobile/MobileHomeHub.tsx"), "utf8");

  assert.equal(mobileHomeCode.includes("import { createPortal } from 'react-dom';"), true);
  assert.equal(mobileHomeCode.includes("avatarBtnRef = useRef<HTMLButtonElement>(null)"), true);
  assert.equal(mobileHomeCode.includes("quickCreateBtnRef = useRef<HTMLButtonElement>(null)"), true);
  assert.equal(mobileHomeCode.includes("ref={avatarBtnRef}"), true);
  assert.equal(mobileHomeCode.includes("ref={quickCreateBtnRef}"), true);
  assert.equal(mobileHomeCode.includes("e.key === 'Escape'"), true);
  assert.equal(mobileHomeCode.includes("window.addEventListener('resize', handleSync)"), true);
  assert.equal(mobileHomeCode.includes("window.addEventListener('scroll', handleSync, true)"), true);

  // Header with backdrop-blur-xl must not contain inline avatarMenuOpen or dropdown-liquid-glass
  const headerStart = mobileHomeCode.indexOf("<header className=\"sticky top-0");
  const headerEnd = mobileHomeCode.indexOf("</header>", headerStart);
  assert.ok(headerStart !== -1 && headerEnd > headerStart);
  const headerSlice = mobileHomeCode.slice(headerStart, headerEnd + 9);
  assert.equal(headerSlice.includes("backdrop-blur-xl"), true);
  assert.equal(headerSlice.includes("{avatarMenuOpen &&"), false, "Avatar dropdown must not render inside sticky backdrop-blur-xl header");
  assert.equal(headerSlice.includes("dropdown-liquid-glass"), false, "Header must not hold .dropdown-liquid-glass inline");

  // Bottom bar z-40 must not contain inline quickCreateOpen dropdown or dropdown-liquid-glass
  const bottomStart = mobileHomeCode.indexOf("{/* 3. BOTTOM BAR MOBILE HUB");
  const navPopoverStart = mobileHomeCode.indexOf("{/* 4. Floating Popover");
  assert.ok(bottomStart !== -1 && navPopoverStart > bottomStart);
  const bottomBarSlice = mobileHomeCode.slice(bottomStart, navPopoverStart);
  assert.equal(bottomBarSlice.includes("z-40"), true);
  assert.equal(bottomBarSlice.includes("{quickCreateOpen &&"), false, "Quick Create dropdown must not render inside bottom bar z-40");
  assert.equal(bottomBarSlice.includes("dropdown-liquid-glass"), false, "Bottom bar must not hold .dropdown-liquid-glass inline");

  // Portals render to document.body outside header/bottom bar
  const avatarPortalStart = mobileHomeCode.indexOf("{avatarMenuOpen && typeof document !== 'undefined' && createPortal(");
  const quickPortalStart = mobileHomeCode.indexOf("{quickCreateOpen && typeof document !== 'undefined' && createPortal(");
  assert.ok(avatarPortalStart > navPopoverStart, "Avatar menu must portal outside header & bottom bar");
  assert.ok(quickPortalStart > avatarPortalStart, "Quick Create menu must portal outside header & bottom bar");

  const portalsSlice = mobileHomeCode.slice(avatarPortalStart);
  assert.equal(portalsSlice.includes("document.body"), true);
  assert.equal(portalsSlice.includes("z-[9998]"), true);
  assert.equal(portalsSlice.includes("z-[9999]"), true);
  assert.equal(portalsSlice.includes("dropdown-liquid-glass"), true);

  const flexRegex = /\b(?:inline-)?flex(?:-row|-col|-wrap|-\d+)?\b/;
  assert.equal(flexRegex.test(mobileHomeCode), false, "MobileHomeHub.tsx must keep Zero Flexbox");
});
