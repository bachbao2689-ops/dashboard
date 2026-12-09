import { isAdmin, isGlobalManager, isDepartmentLeader, isAssetApprover, canCloseOrCancelTaskRow, canAdvancePhaseRow, isParentRootOrPic } from './production-role-scope.mjs';
const dataPrefix = '/api/data/';
const defaultWorkspace = '9000eae0-528c-47a2-b6f3-eba019d4edca';
const nowIso = () => new Date().toISOString();


function taskTable(kind) {
  if (kind === 'task') return 'tasks';
  if (kind === 'project_subtask') return 'project_subtasks';
  if (kind === 'campaign_subtask') return 'campaign_subtasks';
  return null;
}

async function canEditTask(db, actor, kind, id) {
  if (isGlobalManager(actor)) return true;
  const table = taskTable(kind);
  if (!table || !id) return false;
  const row = await db.prepare(`SELECT * FROM "${table}" WHERE id = ?1`).bind(id).first();
  if (!row) return false;
  if (row.assignee_id === actor.id || row.created_by === actor.id) return true;
  try {
    const cf = typeof row.custom_fields === 'string' ? JSON.parse(row.custom_fields) : (row.custom_fields || {});
    if (Array.isArray(cf?.co_assignee_ids) && cf.co_assignee_ids.map(Number).includes(actor.id)) return true;
  } catch {}
  if (row.workflow_phase_id) {
    const pm = await db.prepare('SELECT 1 AS ok FROM workflow_phase_members WHERE phase_id = ?1 AND user_id = ?2').bind(row.workflow_phase_id, actor.id).first();
    if (pm?.ok === 1) return true;
  }
  if (isDepartmentLeader(actor)) {
    if (row.department_id && row.department_id === actor.department_id) return true;
    if (row.assignee_id) {
      const u = await db.prepare('SELECT department_id FROM users WHERE id = ?1').bind(row.assignee_id).first();
      if (u?.department_id && u.department_id === actor.department_id) return true;
    }
  }
  return false;
}

async function canManageParent(db, actor, kind, parentId) {
  if (isGlobalManager(actor)) return true;
  if (!['project', 'campaign'].includes(kind) || !parentId) return false;
  const tbl = kind === 'project' ? 'projects' : 'campaigns';
  const memTbl = kind === 'project' ? 'project_members' : 'campaign_members';
  const fk = kind === 'project' ? 'project_id' : 'campaign_id';
  const p = await db.prepare(`SELECT * FROM "${tbl}" WHERE id = ?1`).bind(parentId).first();
  if (!p) return false;
  if (p.created_by === actor.id || p.lead_id === actor.id) return true;
  const mem = await db.prepare(`SELECT 1 AS ok FROM "${memTbl}" WHERE "${fk}" = ?1 AND user_id = ?2`).bind(parentId, actor.id).first();
  if (mem?.ok === 1) return true;
  if (isDepartmentLeader(actor) && p.department_id && p.department_id === actor.department_id) return true;
  return false;
}

async function handleSetUiPreference(db, actor, args) {
  const key = typeof args?.p_key === 'string' ? args.p_key.trim() : '';
  if (!key || key.length > 200) return { error: 'Khóa cấu hình không hợp lệ.', status: 400 };
  const existing = await db.prepare('SELECT ui_state FROM user_preferences WHERE user_id = ?1').bind(actor.id).first();
  let state = {};
  if (existing?.ui_state) {
    try { state = JSON.parse(existing.ui_state) || {}; } catch { state = {}; }
  }
  state[key] = { value: args.p_value ?? null, updatedAt: Number(args.p_changed_ms) || Date.now() };
  const serialized = JSON.stringify(state);
  const now = nowIso();
  await db.prepare(
    `INSERT INTO user_preferences (user_id, ui_state, updated_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (user_id) DO UPDATE SET ui_state = excluded.ui_state, updated_at = excluded.updated_at`
  ).bind(actor.id, serialized, now).run();
  return { data: null };
}

async function handleTaskCommentCounts(db, args) {
  const tasks = Array.isArray(args?.p_tasks) ? args.p_tasks.filter(Boolean) : [];
  const pSubs = Array.isArray(args?.p_project_subtasks) ? args.p_project_subtasks.filter(Boolean) : [];
  const cSubs = Array.isArray(args?.p_campaign_subtasks) ? args.p_campaign_subtasks.filter(Boolean) : [];
  const out = [];
  if (tasks.length) {
    const { results } = await db.prepare(
      `SELECT task_id AS id, count(*) AS cnt, max(created_at) AS last_at FROM comments WHERE task_id IN (SELECT value FROM json_each(?1)) GROUP BY task_id`
    ).bind(JSON.stringify(tasks)).all();
    for (const r of results) out.push({ task_key: `task:${r.id}`, comment_count: r.cnt, last_comment_at: r.last_at });
  }
  const subPairs = [
    ['project_subtask', pSubs],
    ['campaign_subtask', cSubs],
  ];
  for (const [kind, ids] of subPairs) {
    if (!ids.length) continue;
    const { results } = await db.prepare(
      `SELECT entity_id AS id, count(*) AS cnt, max(created_at) AS last_at
         FROM activity_log
        WHERE entity_type = ?1 AND action = 'comment' AND entity_id IN (SELECT value FROM json_each(?2))
        GROUP BY entity_id`
    ).bind(kind, JSON.stringify(ids)).all();
    for (const r of results) out.push({ task_key: `${kind}:${r.id}`, comment_count: r.cnt, last_comment_at: r.last_at });
  }
  return { data: out };
}

async function handleSetParentPics(db, actor, args) {
  const kind = args?.p_kind;
  const parentId = args?.p_parent;
  const ids = Array.isArray(args?.p_ids) ? [...new Set(args.p_ids.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))] : [];
  if (!['project', 'campaign'].includes(kind) || typeof parentId !== 'string') return { error: 'Yêu cầu không hợp lệ.', status: 400 };
  if (!(await canManageParent(db, actor, kind, parentId))) return { error: 'Bạn không có quyền cập nhật PIC.', status: 403 };
  const tbl = kind === 'project' ? 'project_members' : 'campaign_members';
  const fk = kind === 'project' ? 'project_id' : 'campaign_id';
  await db.prepare(`DELETE FROM "${tbl}" WHERE "${fk}" = ?1`).bind(parentId).run();
  for (let i = 0; i < ids.length; i++) {
    await db.prepare(
      `INSERT OR REPLACE INTO "${tbl}" ("${fk}", user_id, workflow_role) VALUES (?1, ?2, ?3)`
    ).bind(parentId, ids[i], i === 0 ? 'pic' : 'sub_pic').run();
  }
  return { data: null };
}

async function handleConfigurePhase(db, actor, args) {
  const workflowId = args?.p_workflow;
  const phaseId = args?.p_phase || null;
  const data = args?.p_data || {};
  if (typeof workflowId !== 'string' || !workflowId) return { error: 'Thiếu workflow ID.', status: 400 };
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  if (!title) return { error: 'Tên phase không được để trống.', status: 400 };
  const now = nowIso();
  const gateJson = JSON.stringify(Array.isArray(data.gate_criteria) ? data.gate_criteria : []);
  const position = Number.isFinite(Number(data.position)) ? Number(data.position) : 1;
  const status = typeof data.status === 'string' && data.status ? data.status : 'todo';
  const opp = data.opportunity === null || data.opportunity === undefined || data.opportunity === '' ? null : String(data.opportunity);

  let targetPhaseId = phaseId;
  if (phaseId) {
    await db.prepare(
      `UPDATE workflow_phases
          SET title=?1, description=?2, position=?3, status=?4, start_date=?5, due_date=?6,
              gate_criteria=?7, opportunity=?8, opportunity_note=?9, version=COALESCE(version,0)+1, updated_at=?10
        WHERE id=?11 AND workflow_id=?12`
    ).bind(
      title, data.description ?? null, position, status, data.start_date ?? null, data.due_date ?? null,
      gateJson, opp, data.opportunity_note ?? null, now, phaseId, workflowId
    ).run();
  } else {
    targetPhaseId = crypto.randomUUID();
    await db.prepare(
      `INSERT INTO workflow_phases (id, workflow_id, position, title, description, start_date, due_date, status, gate_criteria, opportunity, opportunity_note, version, created_by, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12, ?13)`
    ).bind(
      targetPhaseId, workflowId, position, title, data.description ?? null,
      data.start_date ?? null, data.due_date ?? null, status, gateJson,
      opp, data.opportunity_note ?? null, actor.id, now
    ).run();
  }

  if (Array.isArray(data.pic_ids) || Array.isArray(data.sub_pic_ids)) {
    await db.prepare('DELETE FROM workflow_phase_members WHERE phase_id = ?1').bind(targetPhaseId).run();
    const pics = Array.isArray(data.pic_ids) ? [...new Set(data.pic_ids.map(Number).filter(n => n > 0))] : [];
    const subs = Array.isArray(data.sub_pic_ids) ? [...new Set(data.sub_pic_ids.map(Number).filter(n => n > 0 && !pics.includes(n)))] : [];
    for (const uid of pics) {
      await db.prepare("INSERT OR REPLACE INTO workflow_phase_members (phase_id, user_id, role) VALUES (?1, ?2, 'pic')").bind(targetPhaseId, uid).run();
    }
    for (const uid of subs) {
      await db.prepare("INSERT OR REPLACE INTO workflow_phase_members (phase_id, user_id, role) VALUES (?1, ?2, 'sub_pic')").bind(targetPhaseId, uid).run();
    }
  }
  return { data: targetPhaseId };
}

async function handleRemovePhase(db, args) {
  const phaseId = args?.p_phase;
  if (!phaseId) return { error: 'Thiếu phase ID.', status: 400 };
  await db.prepare('UPDATE tasks SET workflow_phase_id = NULL WHERE workflow_phase_id = ?1').bind(phaseId).run();
  await db.prepare('UPDATE project_subtasks SET workflow_phase_id = NULL WHERE workflow_phase_id = ?1').bind(phaseId).run();
  await db.prepare('UPDATE campaign_subtasks SET workflow_phase_id = NULL WHERE workflow_phase_id = ?1').bind(phaseId).run();
  await db.prepare('DELETE FROM workflow_phase_members WHERE phase_id = ?1').bind(phaseId).run();
  await db.prepare('DELETE FROM workflow_phases WHERE id = ?1').bind(phaseId).run();
  return { data: null };
}

async function handleAdvancePhase(db, actor, args) {
  if (!(await canAdvancePhaseRow(db, actor, args?.p_phase))) return { error: 'Chỉ PIC Phase, Parent Root/PIC hoặc Admin/Manager được duyệt chuyển Phase.', status: 403 };
  const phaseId = args?.p_phase;
  if (!phaseId) return { error: 'Thiếu phase ID.', status: 400 };
  const phase = await db.prepare('SELECT * FROM workflow_phases WHERE id = ?1').bind(phaseId).first();
  if (!phase) return { error: 'Không tìm thấy phase.', status: 404 };
  const now = nowIso();
  await db.prepare("UPDATE workflow_phases SET status='completed', version=COALESCE(version,0)+1, updated_at=?1 WHERE id=?2").bind(now, phaseId).run();
  const next = await db.prepare(
    'SELECT id FROM workflow_phases WHERE workflow_id = ?1 AND position > ?2 ORDER BY position ASC LIMIT 1'
  ).bind(phase.workflow_id, phase.position).first();
  if (next?.id) {
    await db.prepare("UPDATE workflow_phases SET status='in_progress', version=COALESCE(version,0)+1, updated_at=?1 WHERE id=?2").bind(now, next.id).run();
    return { data: next.id };
  }
  return { data: phaseId };
}

async function handleReorderPhases(db, args) {
  const workflowId = args?.p_workflow;
  const ids = Array.isArray(args?.p_phase_ids) ? args.p_phase_ids : [];
  if (!workflowId || !ids.length) return { error: 'Dữ liệu sắp xếp không hợp lệ.', status: 400 };
  const now = nowIso();
  for (let i = 0; i < ids.length; i++) {
    await db.prepare('UPDATE workflow_phases SET position = ?1, updated_at = ?2 WHERE id = ?3 AND workflow_id = ?4')
      .bind(i + 1, now, ids[i], workflowId).run();
  }
  return { data: null };
}

async function handleUpdateGate(db, args) {
  const phaseId = args?.p_phase;
  const items = Array.isArray(args?.p_items) ? args.p_items : [];
  if (!phaseId) return { error: 'Thiếu phase ID.', status: 400 };
  await db.prepare(
    'UPDATE workflow_phases SET gate_criteria = ?1, version = COALESCE(version,0) + 1, updated_at = ?2 WHERE id = ?3'
  ).bind(JSON.stringify(items), nowIso(), phaseId).run();
  return { data: null };
}

async function handleWorkflowCreateTask(db, actor, args) {
  const phaseId = args?.p_phase;
  const data = args?.p_data || {};
  const phase = await db.prepare('SELECT workflow_id FROM workflow_phases WHERE id = ?1').bind(phaseId).first();
  if (!phase) return { error: 'Không tìm thấy phase.', status: 404 };
  const track = await db.prepare('SELECT entity_type, entity_id FROM workflow_tracks WHERE id = ?1').bind(phase.workflow_id).first();
  if (!track) return { error: 'Không tìm thấy lộ trình.', status: 404 };
  const id = crypto.randomUUID();
  const now = nowIso();
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  if (!title) return { error: 'Thiếu tiêu đề công việc.', status: 400 };
  const projectId = track.entity_type === 'project' ? track.entity_id : null;
  const campaignId = track.entity_type === 'campaign' ? track.entity_id : null;
  const cf = data.custom_fields && typeof data.custom_fields === 'object' ? data.custom_fields : {};
  if (Array.isArray(data.co_assignee_ids)) cf.co_assignee_ids = data.co_assignee_ids;
  await db.prepare(
    `INSERT INTO tasks (id, workspace_id, project_id, campaign_id, workflow_phase_id, title, description, assignee_id, department_id, priority, status, start_date, due_date, created_by, created_at, updated_at, custom_fields)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?15, ?16)`
  ).bind(
    id, defaultWorkspace, projectId, campaignId, phaseId, title,
    data.description ?? null, data.assignee_id ? Number(data.assignee_id) : null,
    data.department_id ?? actor.department_id ?? null,
    data.priority ?? 'medium', data.status ?? 'todo',
    data.start_date ?? null, data.due_date ?? null, actor.id, now, JSON.stringify(cf)
  ).run();
  return { data: id };
}

async function handleWorkflowLinkTask(db, args) {
  const phaseId = args?.p_phase;
  const taskId = args?.p_task;
  const table = taskTable(args?.p_kind || 'task');
  if (!phaseId || !taskId || !table) return { error: 'Dữ liệu gắn chặng không hợp lệ.', status: 400 };
  await db.prepare(`UPDATE "${table}" SET workflow_phase_id = ?1, updated_at = ?2 WHERE id = ?3`).bind(phaseId, nowIso(), taskId).run();
  return { data: null };
}

async function handleCompleteTrackedTask(db, actor, kind, id) {
  const table = taskTable(kind);
  if (!table || !id) return { error: 'Công việc không hợp lệ.', status: 400 };
  const row = await db.prepare(`SELECT * FROM "${table}" WHERE id = ?1`).bind(id).first();
  const allowed = await canCloseOrCancelTaskRow(db, actor, kind, row);
  if (!allowed) return { data: false };
  const now = nowIso();
  await db.prepare(`UPDATE "${table}" SET status = 'completed', completed_at = COALESCE(completed_at, ?1), updated_at = ?1 WHERE id = ?2`)
    .bind(now, id).run();
  return { data: true };
}

async function handleSaveTaskDeliverables(db, actor, args) {
  const table = taskTable(args?.p_kind);
  const id = args?.p_id;
  const updates = args?.p_updates || {};
  if (!table || !id) return { error: 'Công việc không hợp lệ.', status: 400 };
  if (!(await canEditTask(db, actor, args.p_kind, id))) return { error: 'Không có quyền cập nhật công việc này.', status: 403 };
  const row = await db.prepare(`SELECT custom_fields FROM "${table}" WHERE id = ?1`).bind(id).first();
  if (!row) return { error: 'Không tìm thấy công việc.', status: 404 };
  let cf = {};
  if (row.custom_fields) { try { cf = JSON.parse(row.custom_fields) || {}; } catch {} }
  const merged = { ...cf, ...updates };
  const now = nowIso();
  await db.prepare(`UPDATE "${table}" SET custom_fields = ?1, updated_at = ?2 WHERE id = ?3`).bind(JSON.stringify(merged), now, id).run();
  await db.prepare(
    `INSERT INTO activity_log (id, workspace_id, user_id, action, entity_type, entity_id, metadata, created_at)
     VALUES (?1, ?2, ?3, 'details_updated', ?4, ?5, ?6, ?7)`
  ).bind(crypto.randomUUID(), defaultWorkspace, actor.id, args.p_kind, id, JSON.stringify(updates), now).run();
  return { data: merged };
}

async function handleSaveWeeklyReports(db, actor, args) {
  const items = Array.isArray(args?.p_items) ? args.p_items : [];
  const now = nowIso();
  let saved = 0;
  for (const item of items) {
    const table = taskTable(item.kind);
    if (!table || !item.id) continue;
    const meta = { ...(item.metadata || {}), week_start: args.p_week_start, week_end: args.p_week_end };
    await db.prepare(
      `INSERT INTO activity_log (id, workspace_id, user_id, action, entity_type, entity_id, metadata, created_at)
       VALUES (?1, ?2, ?3, 'details_updated', ?4, ?5, ?6, ?7)`
    ).bind(crypto.randomUUID(), defaultWorkspace, actor.id, item.kind, item.id, JSON.stringify(meta), now).run();
    if (item.complete) {
      await handleCompleteTrackedTask(db, actor, item.kind, item.id);
    }
    saved++;
  }
  return { data: saved };
}

async function handleSaveChecklistReport(db, actor, args) {
  const table = taskTable(args?.p_kind);
  const id = args?.p_id;
  if (!table || !id) return { error: 'Công việc không hợp lệ.', status: 400 };
  const now = nowIso();
  const row = await db.prepare(`SELECT custom_fields FROM "${table}" WHERE id = ?1`).bind(id).first();
  if (row) {
    let cf = {};
    try { cf = JSON.parse(row.custom_fields || '{}') || {}; } catch {}
    if (Array.isArray(cf.checklist_items) && args.p_item_id) {
      cf.checklist_items = cf.checklist_items.map(it =>
        it.id === args.p_item_id ? { ...it, ...(args.p_metadata || {}), completed: args.p_complete ? true : it.completed } : it
      );
      await db.prepare(`UPDATE "${table}" SET custom_fields = ?1, updated_at = ?2 WHERE id = ?3`).bind(JSON.stringify(cf), now, id).run();
    }
  }
  await db.prepare(
    `INSERT INTO activity_log (id, workspace_id, user_id, action, entity_type, entity_id, metadata, created_at)
     VALUES (?1, ?2, ?3, 'details_updated', ?4, ?5, ?6, ?7)`
  ).bind(crypto.randomUUID(), defaultWorkspace, actor.id, args.p_kind, id, JSON.stringify(args.p_metadata || {}), now).run();
  return { data: true };
}

async function handleSubmitAssetRequests(db, actor, args) {
  const assetIds = Array.isArray(args?.p_asset_ids) ? args.p_asset_ids.filter(Boolean) : [];
  if (!assetIds.length) return { error: 'Chọn ít nhất 1 thiết bị.', status: 400 };
  const now = nowIso();
  for (const assetId of assetIds) {
    await db.prepare(
      `INSERT INTO borrow_requests (id, workspace_id, asset_id, requester_id, department_id, requested_at, due_date, purpose, approval_status, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', ?6)`
    ).bind(crypto.randomUUID(), defaultWorkspace, assetId, actor.id, actor.department_id ?? null, now, args.p_due_date ?? null, args.p_purpose ?? '').run();
  }
  return { data: null };
}

async function handleTransitionAssetRequest(db, actor, args) {
  const reqId = args?.p_request_id;
  const action = args?.p_action;
  if (!reqId || !action) return { error: 'Thiếu thông tin yêu cầu mượn.', status: 400 };
  const req = await db.prepare('SELECT * FROM borrow_requests WHERE id = ?1').bind(reqId).first();
  if (!req) return { error: 'Không tìm thấy yêu cầu mượn.', status: 404 };
  const approver = await isAssetApprover(db, actor);
  const now = nowIso();

  if (action === 'cancel') {
    if (req.requester_id !== actor.id && !approver) return { error: 'Không có quyền hủy yêu cầu.', status: 403 };
    await db.prepare("UPDATE borrow_requests SET approval_status = 'cancelled' WHERE id = ?1").bind(reqId).run();
    return { data: null };
  }
  if (!approver) return { error: 'Chỉ Admin hoặc Leader Design được duyệt/xác nhận trả thiết bị.', status: 403 };
  if (action === 'approve') {
    await db.prepare("UPDATE borrow_requests SET approval_status = 'approved', approved_by = ?1, approved_at = ?2, borrow_date = ?2 WHERE id = ?3")
      .bind(actor.id, now, reqId).run();
    await db.prepare("UPDATE assets SET status = 'borrowed', is_available = 0, updated_at = ?1 WHERE id = ?2").bind(now, req.asset_id).run();
    return { data: null };
  }
  if (action === 'reject') {
    await db.prepare("UPDATE borrow_requests SET approval_status = 'rejected', approved_by = ?1, approved_at = ?2 WHERE id = ?3")
      .bind(actor.id, now, reqId).run();
    return { data: null };
  }
  if (action === 'return' || action === 'confirm_return') {
    await db.prepare("UPDATE borrow_requests SET approval_status = 'returned', returned_at = ?1, return_confirmed_by = ?2, return_confirmed_at = ?1 WHERE id = ?3")
      .bind(now, actor.id, reqId).run();
    await db.prepare("UPDATE assets SET status = 'available', is_available = 1, updated_at = ?1 WHERE id = ?2").bind(now, req.asset_id).run();
    return { data: null };
  }
  return { error: 'Hành động không hợp lệ.', status: 400 };
}

async function handleSetMemberPermissions(db, actor, args) {
  if (!isAdmin(actor)) return { error: 'Chỉ Admin được phân quyền thành viên.', status: 403 };
  const memberId = Number(args?.p_member_id);
  if (!Number.isSafeInteger(memberId) || memberId <= 0) return { error: 'ID thành viên không hợp lệ.', status: 400 };
  await db.prepare(
    'UPDATE users SET role = COALESCE(?1, role), department_id = ?2, job_title = ?3 WHERE id = ?4'
  ).bind(args.p_role ?? null, args.p_department_id ?? null, args.p_job_title ?? null, memberId).run();
  return { data: null };
}

export async function handleProductionRpcs(request, env, actor, url) {
  if (!url.pathname.startsWith(dataPrefix + 'rpc/') || request.method !== 'POST') return null;
  const name = url.pathname.slice((dataPrefix + 'rpc/').length);
  if (request.headers.get('Origin') !== url.origin) return { error: 'Yêu cầu không hợp lệ.', status: 403 };
  const args = await request.json().catch(() => ({}));
  const db = env.PRODUCTION_DB;

  switch (name) {
    case 'dashboard_set_ui_preference': return handleSetUiPreference(db, actor, args);
    case 'workflow_actor': return { data: actor.id };
    case 'workflow_task_comment_counts': return handleTaskCommentCounts(db, args);
    case 'workflow_task_access': return { data: await canEditTask(db, actor, 'task', args?.tid) };
    case 'workflow_old_task_access': {
      const kind = args?.k === 'campaign' ? 'campaign_subtask' : 'project_subtask';
      return { data: await canEditTask(db, actor, kind, args?.tid) };
    }
    case 'workflow_subtask_create_allowed': return { data: await canManageParent(db, actor, args?.k, args?.e) };
    case 'workflow_set_parent_pics': return handleSetParentPics(db, actor, args);
    case 'workflow_configure_phase': return handleConfigurePhase(db, actor, args);
    case 'workflow_remove_phase': return handleRemovePhase(db, args);
    case 'workflow_advance_phase': return handleAdvancePhase(db, actor, args);
    case 'workflow_reorder_phases': return handleReorderPhases(db, args);
    case 'workflow_update_gate': return handleUpdateGate(db, args);
    case 'workflow_create_task': return handleWorkflowCreateTask(db, actor, args);
    case 'workflow_link_task': return handleWorkflowLinkTask(db, args);
    case 'can_complete_tracked_task': {
      const tbl = taskTable(args?.p_kind);
      const row = tbl && args?.p_id ? await db.prepare(`SELECT * FROM "${tbl}" WHERE id = ?1`).bind(args.p_id).first() : null;
      return { data: await canCloseOrCancelTaskRow(db, actor, args?.p_kind, row) };
    }
    case 'complete_tracked_task': return handleCompleteTrackedTask(db, actor, args?.p_kind, args?.p_id);
    case 'complete_tracked_tasks': {
      const items = Array.isArray(args?.p_items) ? args.p_items : [];
      if (items.length < 1 || items.length > 200) {
        return { error: 'Select 1 to 200 tasks', status: 400, code: 'P0001' };
      }
      let done = 0;
      for (const it of items) {
        const r = await handleCompleteTrackedTask(db, actor, it.kind, it.id);
        if (r.data === true) done++;
      }
      return { data: done };
    }
    case 'save_task_deliverables': return handleSaveTaskDeliverables(db, actor, args);
    case 'save_task_weekly_reports': return handleSaveWeeklyReports(db, actor, args);
    case 'save_task_checklist_report': return handleSaveChecklistReport(db, actor, args);
    case 'dashboard_submit_asset_requests': return handleSubmitAssetRequests(db, actor, args);
    case 'dashboard_transition_asset_request': return handleTransitionAssetRequest(db, actor, args);
    case 'account_set_member_permissions': return handleSetMemberPermissions(db, actor, args);
    case 'dashboard_push_public_config': {
      const cfg = await db.prepare('SELECT public_key, enabled, allowed_origins FROM dashboard_push_config WHERE id = 1').first();
      if (!cfg) return { data: { publicKey: '', enabled: false, origins: [] } };
      let origins = [];
      try { origins = JSON.parse(cfg.allowed_origins || '[]'); } catch {}
      return { data: { publicKey: cfg.public_key || '', enabled: Boolean(cfg.enabled), origins: Array.isArray(origins) ? origins : [] } };
    }
    case 'register_dashboard_push': {
      const endpoint = typeof args?.p_endpoint === 'string' ? args.p_endpoint.trim() : '';
      const p256dh = typeof args?.p_p256dh === 'string' ? args.p_p256dh.trim() : '';
      const auth = typeof args?.p_auth === 'string' ? args.p_auth.trim() : '';
      const originVal = typeof args?.p_origin === 'string' ? args.p_origin.trim() : url.origin;
      if (!endpoint || !p256dh || !auth) return { error: 'Thiếu thông tin đăng ký push.', status: 400 };
      const now = nowIso();
      await db.prepare(`
        INSERT INTO push_subscriptions (id, user_id, auth_id, session_id, endpoint, p256dh, auth, origin, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
        ON CONFLICT (endpoint) DO UPDATE SET
          user_id = excluded.user_id,
          auth_id = excluded.auth_id,
          p256dh = excluded.p256dh,
          auth = excluded.auth,
          origin = excluded.origin,
          updated_at = excluded.updated_at
      `).bind(crypto.randomUUID(), actor.id, actor.auth_id || String(actor.id), 'cf-session', endpoint, p256dh, auth, originVal, now).run();
      return { data: null };
    }
    case 'unregister_dashboard_push': {
      const endpoint = typeof args?.p_endpoint === 'string' ? args.p_endpoint.trim() : '';
      if (endpoint) {
        await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1 AND user_id = ?2').bind(endpoint, actor.id).run();
      }
      return { data: null };
    }
    case 'admin_preview_start':
    case 'admin_preview_stop':
      return { error: 'Chế độ thử cấp bậc chưa bật trên Cloudflare Main.', status: 400 };
    default:
      return null;
  }
}
