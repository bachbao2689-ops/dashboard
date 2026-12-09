const norm = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');

export function isAdmin(actor) {
  return norm(actor?.role) === 'admin';
}

export function isGlobalManager(actor) {
  const role = norm(actor?.role);
  const level = norm(actor?.employment_level);
  return role === 'admin' || level === 'manager' || (role === 'manager' && level !== 'leader');
}

export function isDepartmentLeader(actor) {
  if (isGlobalManager(actor)) return false;
  return norm(actor?.role) === 'leader' || norm(actor?.employment_level) === 'leader';
}

export function isRestrictedClosingStatus(status) {
  const s = norm(status).replace(/[\s-]+/g, '_');
  return ['completed', 'complete', 'done', 'canceled', 'cancelled'].includes(s);
}

export async function isAssetApprover(db, actor) {
  if (isAdmin(actor)) return true;
  if (!isDepartmentLeader(actor) || !actor?.department_id) return false;
  const dept = await db.prepare('SELECT lower(trim(name)) AS name FROM departments WHERE id = ?1').bind(actor.department_id).first();
  return dept?.name === 'design';
}

export async function isParentRootOrPic(db, actor, kind, parentId) {
  if (isGlobalManager(actor)) return true;
  if (!['project', 'campaign'].includes(kind) || !parentId) return false;
  const tbl = kind === 'project' ? 'projects' : 'campaigns';
  const memTbl = kind === 'project' ? 'project_members' : 'campaign_members';
  const fk = kind === 'project' ? 'project_id' : 'campaign_id';
  const p = await db.prepare(`SELECT created_by, ${kind === 'campaign' ? 'lead_id,' : 'NULL AS lead_id,'} department_id FROM "${tbl}" WHERE id = ?1`).bind(parentId).first();
  if (!p) return false;
  if (p.created_by === actor.id || p.lead_id === actor.id) return true;
  const pic = await db.prepare(`SELECT 1 AS ok FROM "${memTbl}" WHERE "${fk}" = ?1 AND user_id = ?2 AND workflow_role = 'pic'`).bind(parentId, actor.id).first();
  if (pic?.ok === 1) return true;
  if (isDepartmentLeader(actor) && actor.department_id) {
    let ownerDept = null;
    if (p.created_by) {
      const c = await db.prepare('SELECT department_id FROM users WHERE id = ?1').bind(p.created_by).first();
      ownerDept = c?.department_id ?? null;
    }
    if (!ownerDept && p.lead_id) {
      const l = await db.prepare('SELECT department_id FROM users WHERE id = ?1').bind(p.lead_id).first();
      ownerDept = l?.department_id ?? null;
    }
    if (ownerDept && ownerDept === actor.department_id) return true;
  }
  return false;
}

export async function canCloseOrCancelTaskRow(db, actor, kind, row) {
  if (isGlobalManager(actor)) return true;
  if (!row) return false;
  if (row.created_by === actor.id) return true;
  if (row.workflow_phase_id) {
    const pic = await db.prepare("SELECT 1 AS ok FROM workflow_phase_members WHERE phase_id = ?1 AND user_id = ?2 AND role = 'pic'").bind(row.workflow_phase_id, actor.id).first();
    if (pic?.ok === 1) return true;
  }
  if (row.project_id && (await isParentRootOrPic(db, actor, 'project', row.project_id))) return true;
  if (row.campaign_id && (await isParentRootOrPic(db, actor, 'campaign', row.campaign_id))) return true;
  if (isDepartmentLeader(actor) && actor.department_id) {
    if (row.department_id && row.department_id === actor.department_id) return true;
    if (row.assignee_id) {
      const u = await db.prepare('SELECT department_id FROM users WHERE id = ?1').bind(row.assignee_id).first();
      if (u?.department_id === actor.department_id) return true;
    }
    if (row.created_by) {
      const u = await db.prepare('SELECT department_id FROM users WHERE id = ?1').bind(row.created_by).first();
      if (u?.department_id === actor.department_id) return true;
    }
  }
  return false;
}

export async function canAdvancePhaseRow(db, actor, phaseId) {
  if (isGlobalManager(actor)) return true;
  if (!phaseId) return false;
  const pic = await db.prepare("SELECT 1 AS ok FROM workflow_phase_members WHERE phase_id = ?1 AND user_id = ?2 AND role = 'pic'").bind(phaseId, actor.id).first();
  if (pic?.ok === 1) return true;
  const row = await db.prepare(`
    SELECT t.entity_type, t.entity_id
      FROM workflow_phases f JOIN workflow_tracks t ON t.id = f.workflow_id
     WHERE f.id = ?1
  `).bind(phaseId).first();
  if (!row) return false;
  return isParentRootOrPic(db, actor, row.entity_type, row.entity_id);
}
