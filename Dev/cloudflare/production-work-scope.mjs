// The authenticated actor is bound as ?1. See 20261110115545, 20261201123205,
// and 20261202080200 in Dev/supabase/migrations for the corresponding rules.
const whitespace = "char(9) || char(10) || char(13) || ' '";
const normalized = field => `lower(trim(coalesce(${field}, ''), ${whitespace}))`;

export const productionWorkScope = `
WITH identity AS (
  SELECT id, department_id, ${normalized('role')} role, ${normalized('employment_level')} level
  FROM users WHERE id = ?1 AND id > 0 AND is_active = 1
), ranked_actor AS (
  SELECT *, (role = 'admin' OR level = 'manager' OR (role = 'manager' AND level <> 'leader')) is_global FROM identity
), actor AS (
  SELECT *, (NOT is_global AND (role = 'leader' OR level = 'leader')) is_leader FROM ranked_actor
), parent_rows AS (
  SELECT 'project' kind, id, created_by, NULL lead_id, department_id FROM projects
  UNION ALL
  SELECT 'campaign', id, created_by, lead_id, department_id FROM campaigns
), parent_members AS (
  SELECT 'project' kind, project_id parent_id, user_id, workflow_role role FROM project_members
  UNION ALL
  SELECT 'campaign', campaign_id, user_id, workflow_role FROM campaign_members
), parent_owners AS (
  SELECT p.*, a.id actor_id, a.department_id actor_department, a.is_global, a.is_leader,
    CASE WHEN a.is_leader = 1 THEN coalesce(creator.department_id, lead.department_id,
      CASE WHEN p.kind = 'project' THEN (
        SELECT owner.department_id FROM activity_log l
        JOIN users owner ON cast(owner.id AS TEXT) = cast(json_extract(l.metadata, '$.primary_owner_id') AS TEXT)
        WHERE l.entity_type = 'project' AND l.entity_id = p.id AND l.action = 'creation_details'
          AND owner.department_id IS NOT NULL
        ORDER BY l.created_at DESC, l.id DESC LIMIT 1
      ) END,
      (SELECT min(pic.department_id) FROM parent_members pm JOIN users pic ON pic.id = pm.user_id
        WHERE pm.kind = p.kind AND pm.parent_id = p.id AND pm.role = 'pic'
        HAVING count(DISTINCT pic.department_id) = 1))
    ELSE NULL END owner_department
  FROM parent_rows p CROSS JOIN actor a
  LEFT JOIN users creator ON a.is_leader = 1 AND creator.id = p.created_by
  LEFT JOIN users lead ON a.is_leader = 1 AND lead.id = p.lead_id
), parent_flags AS (
  SELECT p.kind, p.id, p.created_by, p.lead_id, p.department_id, p.owner_department,
    p.actor_id, p.is_global, p.is_leader,
    coalesce(p.is_leader AND p.actor_department = p.owner_department, 0) team_owned,
    coalesce(p.actor_department = p.department_id, 0) same_department_label,
    p.is_global OR p.created_by IS p.actor_id OR p.lead_id IS p.actor_id OR m.role IS 'pic' explicit_root,
    p.lead_id IS p.actor_id OR m.role IN ('pic', 'sub_pic') invited,
    m.role IS 'sub_pic' parent_sub_pic
  FROM parent_owners p
  LEFT JOIN parent_members m ON m.kind = p.kind AND m.parent_id = p.id AND m.user_id = p.actor_id
), parents AS MATERIALIZED (
  SELECT *, (explicit_root OR team_owned) can_root, (explicit_root OR team_owned OR invited) parent_allowed
  FROM parent_flags
), phase_flags AS MATERIALIZED (
  SELECT f.id, w.entity_type kind, w.entity_id parent_id, p.can_root, p.parent_allowed, p.parent_sub_pic,
    m.user_id IS NOT NULL phase_member, m.role IS 'pic' phase_pic, m.role IS 'sub_pic' phase_sub_pic
  FROM workflow_phases f JOIN workflow_tracks w ON w.id = f.workflow_id
  JOIN parents p ON p.kind = w.entity_type AND p.id = w.entity_id
  LEFT JOIN workflow_phase_members m ON m.phase_id = f.id AND m.user_id = p.actor_id
), mentioned_items AS MATERIALIZED (
  SELECT 'task' kind, c.task_id id
  FROM comments c, actor a, json_each(c.mentions) m
  WHERE a.is_global = 0 AND c.mentions IS NOT NULL AND c.mentions <> '[]'
    AND m.type = 'integer' AND m.value = a.id
  UNION
  SELECT l.entity_type kind, l.entity_id id
  FROM activity_log l, actor a, json_each(l.metadata, '$.mentions') m
  WHERE a.is_global = 0 AND l.action = 'comment' AND l.entity_type IN ('project_subtask', 'campaign_subtask')
    AND json_type(l.metadata, '$.mentions') = 'array' AND m.type = 'integer' AND m.value = a.id
), work_items AS (
  SELECT 'task' kind, id, project_id, campaign_id, workflow_phase_id phase_id,
    assignee_id, created_by, department_id, custom_fields
  FROM tasks
  UNION ALL
  SELECT 'project_subtask', id, project_id, NULL, workflow_phase_id, assignee_id, NULL, NULL, custom_fields
  FROM project_subtasks
  UNION ALL
  SELECT 'campaign_subtask', id, NULL, campaign_id, workflow_phase_id, assignee_id, NULL, NULL, custom_fields
  FROM campaign_subtasks
), assignment AS (
  SELECT t.*, a.id actor_id, a.department_id actor_department, a.is_leader, a.is_global,
    CASE WHEN t.custom_fields IS NOT NULL AND json_type(t.custom_fields, '$.assignee_ids') = 'array'
      THEN json_extract(t.custom_fields, '$.assignee_ids') ELSE '[]' END co_assignees,
    t.created_by IS a.id own_created,
    coalesce(a.is_leader = 1 AND creator.is_active = 1 AND creator.department_id = a.department_id, 0) team_creator,
    CASE WHEN a.is_leader = 1 THEN creator.department_id ELSE NULL END creator_department,
    coalesce(a.is_leader = 1 AND assignee.is_active = 1 AND assignee.department_id = a.department_id, 0) team_assignee,
    t.assignee_id IS a.id own_assignee
  FROM work_items t CROSS JOIN actor a
  LEFT JOIN users creator ON a.is_leader = 1 AND creator.id = t.created_by
  LEFT JOIN users assignee ON a.is_leader = 1 AND assignee.id = t.assignee_id
), item_flags AS MATERIALIZED (
  SELECT t.*, own_assignee OR (t.co_assignees <> '[]' AND EXISTS (
      SELECT 1 FROM json_each(t.co_assignees) co WHERE cast(co.value AS TEXT) = cast(t.actor_id AS TEXT)
    )) personal,
    team_assignee OR (t.is_leader = 1 AND t.co_assignees <> '[]' AND EXISTS (
      SELECT 1 FROM json_each(t.co_assignees) co
      JOIN users teammate ON cast(teammate.id AS TEXT) = cast(co.value AS TEXT)
      WHERE teammate.is_active = 1 AND teammate.department_id = t.actor_department
    )) team_assignment,
    (mi.id IS NOT NULL) mentioned
  FROM assignment t
  LEFT JOIN mentioned_items mi ON mi.kind = t.kind AND mi.id = t.id
), visible_phases AS MATERIALIZED (
  SELECT f.id, f.kind, f.parent_id, (f.can_root OR f.phase_pic) can_edit_tasks
  FROM phase_flags f CROSS JOIN actor a
  WHERE f.can_root OR f.phase_member
    OR (a.is_leader AND f.parent_allowed
      AND NOT (f.parent_sub_pic OR f.phase_sub_pic))
    OR EXISTS (SELECT 1 FROM item_flags t WHERE t.phase_id = f.id AND (t.personal OR t.own_created OR t.mentioned))
), authorized_items AS MATERIALIZED (
  SELECT t.kind, t.id, t.project_id, t.campaign_id
  FROM item_flags t
  LEFT JOIN parents p ON p.kind = 'project' AND p.id = t.project_id
  LEFT JOIN parents c ON c.kind = 'campaign' AND c.id = t.campaign_id
  LEFT JOIN phase_flags f ON f.id = t.phase_id
  LEFT JOIN visible_phases vp ON vp.id = t.phase_id
  WHERE t.is_global OR t.personal OR t.own_created OR (
    NOT (coalesce(p.parent_sub_pic, 0) OR coalesce(c.parent_sub_pic, 0) OR coalesce(f.phase_sub_pic, 0))
    OR coalesce(p.can_root, 0) OR coalesce(c.can_root, 0) OR coalesce(f.phase_pic, 0)
  ) AND (
    t.mentioned
    OR (t.is_leader AND (t.team_assignment OR coalesce(f.phase_pic, 0) OR coalesce(p.parent_allowed, 0)
      OR coalesce(c.parent_allowed, 0) OR (t.kind = 'task' AND (
        t.team_creator OR (t.project_id IS NULL AND t.campaign_id IS NULL AND t.phase_id IS NULL
          AND t.assignee_id IS NULL AND t.creator_department IS NULL
          AND json_array_length(t.co_assignees) = 0 AND t.department_id = t.actor_department)
      ))))
    OR (NOT t.is_leader AND (
      vp.id IS NOT NULL
      OR (t.kind = 'task' AND (coalesce(p.invited, 0) OR coalesce(c.invited, 0)
        OR (t.phase_id IS NULL AND (coalesce(p.can_root, 0) OR coalesce(c.can_root, 0)
          OR t.department_id = t.actor_department))))
      OR (t.kind <> 'task' AND t.phase_id IS NULL AND (
        coalesce(p.invited, 0) OR coalesce(c.invited, 0) OR coalesce(p.can_root, 0) OR coalesce(c.can_root, 0)
        OR coalesce(p.same_department_label, 0) OR coalesce(c.same_department_label, 0)
      ))
    ))
  )
), visible_parents AS MATERIALIZED (
  SELECT p.kind, p.id, p.can_root, p.parent_allowed
  FROM parents p
  WHERE p.parent_allowed
    OR (p.is_leader AND EXISTS (
      SELECT 1 FROM phase_flags f WHERE f.kind = p.kind AND f.parent_id = p.id AND f.phase_member
    ))
    OR (NOT p.is_leader AND (
      EXISTS (SELECT 1 FROM visible_phases f WHERE f.kind = p.kind AND f.parent_id = p.id)
      OR EXISTS (
        SELECT 1 FROM item_flags t WHERE t.kind = 'task' AND (t.own_assignee OR t.mentioned)
          AND ((p.kind = 'project' AND t.project_id = p.id) OR (p.kind = 'campaign' AND t.campaign_id = p.id))
      )
      OR EXISTS (
        SELECT 1 FROM authorized_items t WHERE t.kind <> 'task'
          AND ((p.kind = 'project' AND t.project_id = p.id) OR (p.kind = 'campaign' AND t.campaign_id = p.id))
      )
    ))
)
`;

const people = (select, order) => `(
  SELECT json_group_array(json_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url, 'role', m.role) ORDER BY ${order})
  FROM (${select}) m JOIN users u ON u.id = m.user_id
)`;

const workflow = `
${productionWorkScope},
track_rows AS (
  SELECT 'project' kind, id, name, status, created_at, start_date, due_date, description, priority, department_id,
    campaign_id, NULL budget, NULL channels, assets_url, created_by, NULL lead_id FROM projects
  UNION ALL
  SELECT 'campaign', id, name, status, created_at, start_date, end_date, objective, NULL, department_id,
    NULL, cast(budget AS REAL), channels, NULL, created_by, lead_id FROM campaigns
), pic_candidates AS (
  SELECT kind, parent_id, user_id FROM parent_members WHERE role = 'pic'
  UNION
  SELECT kind, id, lead_id FROM track_rows WHERE lead_id IS NOT NULL
  UNION
  SELECT e.kind, e.id, e.created_by FROM track_rows e
  WHERE e.lead_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM parent_members m WHERE m.kind = e.kind AND m.parent_id = e.id AND m.role = 'pic'
  )
)
SELECT w.id workflow_id, e.*, s.can_root, s.parent_allowed,
  (SELECT json_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url)
   FROM users u WHERE u.id = e.created_by AND u.is_active = 1) creator,
  ${people("SELECT c.user_id, 'pic' role FROM pic_candidates c JOIN users u ON u.id = c.user_id AND u.is_active = 1 WHERE c.kind = e.kind AND c.parent_id = e.id", 'u.name, u.id')} pics,
  ${people("SELECT m.user_id, m.role FROM parent_members m JOIN users u ON u.id = m.user_id AND u.is_active = 1 WHERE m.kind = e.kind AND m.parent_id = e.id AND m.role = 'sub_pic'", 'u.name, u.id')} sub_pics,
  (SELECT json_group_array(json_object(
    'id', f.id, 'title', f.title, 'position', f.position, 'start_date', f.start_date, 'due_date', f.due_date,
    'status', f.status, 'version', f.version, 'opportunity', cast(f.opportunity AS REAL),
    'opportunity_note', f.opportunity_note, 'description', f.description, 'gate_criteria', json(f.gate_criteria),
    'can_edit_tasks', vp.can_edit_tasks, 'members', json(${people('SELECT user_id, role FROM workflow_phase_members m WHERE m.phase_id = f.id', 'm.role, u.name, u.id')})
  ) ORDER BY f.position, f.id)
  FROM workflow_phases f JOIN visible_phases vp ON vp.id = f.id WHERE f.workflow_id = w.id) phases
FROM workflow_tracks w
JOIN track_rows e ON e.kind = w.entity_type AND e.id = w.entity_id
JOIN visible_parents s ON s.kind = e.kind AND s.id = e.id
WHERE coalesce(e.status, '') NOT IN ('deleted', 'archived')
ORDER BY e.name, e.kind, e.id
`;

export async function readProductionWorkflow(db, actorId) {
  const { results } = await db.prepare(workflow).bind(actorId).all();
  return results.map(row => ({
    id: row.workflow_id, entity_type: row.kind, entity_id: row.id, name: row.name, status: row.status ?? 'active',
    created_at: row.created_at, start_date: row.start_date, due_date: row.due_date,
    root: Boolean(row.can_root), asset: row.parent_allowed ? row.assets_url : null,
    description: row.description, priority: row.priority, department_id: row.department_id,
    campaign_id: row.campaign_id, budget: row.parent_allowed ? row.budget : null,
    channels: row.parent_allowed ? JSON.parse(row.channels) : null,
    creator: JSON.parse(row.creator), pics: row.parent_allowed ? JSON.parse(row.pics) : [],
    sub_pics: row.parent_allowed ? JSON.parse(row.sub_pics) : [],
    phases: JSON.parse(row.phases).map(phase => ({ ...phase, can_edit_tasks: Boolean(phase.can_edit_tasks) })),
  }));
}

const SCOPE_TTL_MS = 600_000;
const dbScopeCaches = new WeakMap();
const dbScopeInFlight = new WeakMap();

function getDbMap(weakMap, db) {
  let map = weakMap.get(db);
  if (!map) {
    map = new Map();
    weakMap.set(db, map);
  }
  return map;
}

const activeActorSql = `
SELECT id, department_id, is_active,
  ${normalized('role')} AS role,
  ${normalized('employment_level')} AS employment_level
FROM users WHERE id = ?1 AND id > 0 AND is_active = 1
`;

export async function resolveActiveActor(db, actorId) {
  if (!Number.isSafeInteger(actorId) || actorId <= 0) return null;
  const row = await db.prepare(activeActorSql).bind(actorId).first();
  if (!row) return null;
  const role = row.role || '';
  const level = row.employment_level || '';
  const isGlobal = role === 'admin' || level === 'manager' || (role === 'manager' && level !== 'leader');
  return {
    id: row.id,
    department_id: row.department_id ?? null,
    role,
    employment_level: level,
    is_active: true,
    isGlobal,
  };
}

// Ultra-lightweight (~3-8 indexed rows read) membership/identity fingerprint
// guarantees instant revocation without re-running the full scope CTE on cache hit.
const scopeFingerprintSql = `
SELECT
  (SELECT is_active || ':' || ${normalized('role')} || ':' || ${normalized('employment_level')} || ':' || coalesce(department_id, '')
   FROM users WHERE id = ?1) AS u,
  (SELECT coalesce(group_concat(project_id || ':' || workflow_role), '')
   FROM (SELECT project_id, workflow_role FROM project_members WHERE user_id = ?1 ORDER BY project_id, workflow_role)) AS pm,
  (SELECT coalesce(group_concat(campaign_id || ':' || workflow_role), '')
   FROM (SELECT campaign_id, workflow_role FROM campaign_members WHERE user_id = ?1 ORDER BY campaign_id, workflow_role)) AS cm,
  (SELECT coalesce(group_concat(phase_id || ':' || role), '')
   FROM (SELECT phase_id, role FROM workflow_phase_members WHERE user_id = ?1 ORDER BY phase_id, role)) AS wm
`;

const scopeSummarySql = `
${productionWorkScope}
SELECT
  (SELECT json_group_array(id) FROM visible_parents WHERE kind='project') AS project_ids,
  (SELECT json_group_array(id) FROM visible_parents WHERE kind='project' AND parent_allowed) AS full_project_ids,
  (SELECT json_group_array(id) FROM visible_parents WHERE kind='campaign') AS campaign_ids,
  (SELECT json_group_array(id) FROM visible_parents WHERE kind='campaign' AND parent_allowed) AS full_campaign_ids,
  (SELECT json_group_array(id) FROM authorized_items WHERE kind='task') AS task_ids,
  (SELECT json_group_array(id) FROM authorized_items WHERE kind='project_subtask') AS project_subtask_ids,
  (SELECT json_group_array(id) FROM authorized_items WHERE kind='campaign_subtask') AS campaign_subtask_ids,
  (SELECT json_group_array(id) FROM visible_phases) AS phase_ids,
  (SELECT json_group_array(id) FROM visible_parents WHERE kind='project' AND can_root) AS root_project_ids,
  (SELECT json_group_array(id) FROM visible_parents WHERE kind='campaign' AND can_root) AS root_campaign_ids
`;

const parseIdList = raw => {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(Boolean) : [];
  } catch {
    return [];
  }
};

// Track a global invalidation epoch so invalidateActorWorkScope() invalidates across all db instances
let globalEpoch = 0;
export const getGlobalEpoch = () => globalEpoch;
const actorInvalidatedAt = new Map();

export function invalidateActorWorkScope(actorId, db = null) {
  if (actorId != null) {
    actorInvalidatedAt.set(actorId, ++globalEpoch);
  } else {
    globalEpoch += 1;
    actorInvalidatedAt.clear();
  }
  if (db) {
    db.prepare('UPDATE scope_epoch SET epoch = epoch + 1 WHERE id = 1').run().catch(() => {});
  }
}

export async function getActorWorkScope(db, actorId) {
  const scopeCache = getDbMap(dbScopeCaches, db);
  const scopeInFlight = getDbMap(dbScopeInFlight, db);

  const now = Date.now();
  const cached = scopeCache.get(actorId);
  const minEpoch = actorInvalidatedAt.get(actorId) ?? 0;

  if (cached && cached.expiresAt > now && cached.epoch >= globalEpoch && cached.actorEpoch >= minEpoch) {
    const fpRow = await db.prepare(scopeFingerprintSql).bind(actorId).first();
    const fp = fpRow ? `${fpRow.u ?? ''}|${fpRow.pm ?? ''}|${fpRow.cm ?? ''}|${fpRow.wm ?? ''}` : '';
    if (fp === cached.fingerprint) return cached.data;
    scopeCache.delete(actorId);
  }

  const existing = scopeInFlight.get(actorId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const epochAtStart = globalEpoch;
      const actorEpochAtStart = actorInvalidatedAt.get(actorId) ?? 0;
      const fpRow = await db.prepare(scopeFingerprintSql).bind(actorId).first();
      const fingerprint = fpRow ? `${fpRow.u ?? ''}|${fpRow.pm ?? ''}|${fpRow.cm ?? ''}|${fpRow.wm ?? ''}` : '';

      let dbEpoch = 0;
      let persistentHit = null;
      try {
        const [epRow, cacheRow] = await Promise.all([
          db.prepare('SELECT epoch FROM scope_epoch WHERE id = 1').first(),
          db.prepare('SELECT epoch, fingerprint, scope_json FROM actor_scope_cache WHERE actor_id = ?1').bind(actorId).first(),
        ]);
        dbEpoch = Number(epRow?.epoch ?? 0);
        if (cacheRow && Number(cacheRow.epoch) === dbEpoch && cacheRow.fingerprint === fingerprint && cacheRow.scope_json) {
          persistentHit = JSON.parse(cacheRow.scope_json);
        }
      } catch {
        // Older fixture DBs without scope_epoch / actor_scope_cache fall back cleanly
      }

      if (persistentHit) {
        const data = {
          ...persistentHit,
          fullProjectSet: new Set(persistentHit.fullProjectIds || []),
          fullCampaignSet: new Set(persistentHit.fullCampaignIds || []),
          taskSet: new Set(persistentHit.taskIds || []),
          rootProjectSet: new Set(persistentHit.rootProjectIds || []),
          rootCampaignSet: new Set(persistentHit.rootCampaignIds || []),
        };
        if (scopeCache.size >= 64) {
          const oldestKey = scopeCache.keys().next().value;
          if (oldestKey !== undefined) scopeCache.delete(oldestKey);
        }
        scopeCache.set(actorId, {
          data,
          fingerprint,
          epoch: epochAtStart,
          actorEpoch: actorEpochAtStart,
          expiresAt: Date.now() + SCOPE_TTL_MS,
        });
        return data;
      }

      const row = await db.prepare(scopeSummarySql).bind(actorId).first();
      const projectIds = parseIdList(row?.project_ids);
      const fullProjectIds = parseIdList(row?.full_project_ids);
      const campaignIds = parseIdList(row?.campaign_ids);
      const fullCampaignIds = parseIdList(row?.full_campaign_ids);
      const taskIds = parseIdList(row?.task_ids);
      const projectSubtaskIds = parseIdList(row?.project_subtask_ids);
      const campaignSubtaskIds = parseIdList(row?.campaign_subtask_ids);
      const phaseIds = parseIdList(row?.phase_ids);
      const rootProjectIds = parseIdList(row?.root_project_ids);
      const rootCampaignIds = parseIdList(row?.root_campaign_ids);

      const data = {
        projectIds,
        fullProjectIds,
        campaignIds,
        fullCampaignIds,
        taskIds,
        projectSubtaskIds,
        campaignSubtaskIds,
        phaseIds,
        rootProjectIds,
        rootCampaignIds,
        fullProjectSet: new Set(fullProjectIds),
        fullCampaignSet: new Set(fullCampaignIds),
        taskSet: new Set(taskIds),
        rootProjectSet: new Set(rootProjectIds),
        rootCampaignSet: new Set(rootCampaignIds),
        activityEntityIds: [...new Set([...fullProjectIds, ...fullCampaignIds, ...taskIds, ...projectSubtaskIds, ...campaignSubtaskIds, ...phaseIds])],
      };
      try {
        const serializable = {
          projectIds, fullProjectIds, campaignIds, fullCampaignIds, taskIds,
          projectSubtaskIds, campaignSubtaskIds, phaseIds, rootProjectIds, rootCampaignIds,
          activityEntityIds: data.activityEntityIds,
        };
        await db.prepare(
          `INSERT INTO actor_scope_cache (actor_id, epoch, fingerprint, scope_json, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT (actor_id) DO UPDATE SET epoch = excluded.epoch, fingerprint = excluded.fingerprint, scope_json = excluded.scope_json, updated_at = excluded.updated_at`
        ).bind(actorId, dbEpoch, fingerprint, JSON.stringify(serializable), new Date().toISOString()).run();
      } catch {
        // Ignore if fixture DB lacks actor_scope_cache
      }
      if (scopeCache.size >= 64) {
        const oldestKey = scopeCache.keys().next().value;
        if (oldestKey !== undefined) scopeCache.delete(oldestKey);
      }
      scopeCache.set(actorId, {
        data,
        fingerprint,
        epoch: epochAtStart,
        actorEpoch: actorEpochAtStart,
        expiresAt: Date.now() + SCOPE_TTL_MS,
      });
      return data;
    } finally {
      scopeInFlight.delete(actorId);
    }
  })();

  scopeInFlight.set(actorId, promise);
  return promise;
}
