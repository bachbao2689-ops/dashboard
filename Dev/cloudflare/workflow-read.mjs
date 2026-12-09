// Use workflow_hub_index eligibility for the production Admin path.
const workflowQuery = `
WITH actor AS (SELECT * FROM users WHERE id = ?1 AND is_active = 1),
parents AS (
  SELECT 'project' kind, id, name, status, created_at, start_date, due_date,
         assets_url asset, description, priority, department_id, campaign_id,
         NULL budget, NULL channels, created_by, NULL lead_id
  FROM projects
  UNION ALL
  SELECT 'campaign', id, name, status, created_at, start_date, end_date,
         NULL, objective, NULL, department_id, NULL, CAST(budget AS REAL), channels, created_by, lead_id
  FROM campaigns
), members AS (
  SELECT 'project' kind, project_id entity_id, user_id, workflow_role role FROM project_members
  UNION ALL
  SELECT 'campaign', campaign_id, user_id, workflow_role FROM campaign_members
), scoped AS (
  SELECT parent.*, track.id workflow_id, a.id actor_id,
    (lower(a.role) = 'admin' OR lower(coalesce(a.employment_level, '')) = 'manager'
      OR (lower(a.role) = 'manager' AND lower(coalesce(a.employment_level, '')) <> 'leader')
      OR parent.created_by = a.id OR parent.lead_id IS a.id
      OR EXISTS (SELECT 1 FROM members m WHERE m.kind = parent.kind AND m.entity_id = parent.id AND m.user_id = a.id AND m.role = 'pic')
      OR (
        (lower(a.role) = 'leader' OR lower(coalesce(a.employment_level, '')) = 'leader')
        AND a.department_id IS NOT NULL
        AND a.department_id = coalesce(creator.department_id, lead.department_id,
          (SELECT min(pic.department_id) FROM members m JOIN users pic ON pic.id = m.user_id
           WHERE m.kind = parent.kind AND m.entity_id = parent.id AND m.role = 'pic'
           HAVING count(DISTINCT pic.department_id) = 1))
      )) can_manage
  FROM parents parent CROSS JOIN actor a
  LEFT JOIN workflow_tracks track ON track.entity_type = parent.kind AND track.entity_id = parent.id
  LEFT JOIN users creator ON creator.id = parent.created_by
  LEFT JOIN users lead ON lead.id = parent.lead_id
  WHERE (?2 = 0 AND parent.id GLOB '90000000-0000-4000-8000-0000000000*')
     OR (?2 = 1 AND (lower(a.role) = 'admin' OR lower(coalesce(a.employment_level, '')) = 'manager' OR (lower(a.role) = 'manager' AND lower(coalesce(a.employment_level, '')) <> 'leader')) AND track.id IS NOT NULL
         AND coalesce(parent.status, '') NOT IN ('deleted', 'archived'))
), visible AS (
  SELECT s.*
  FROM scoped s
  WHERE s.can_manage OR EXISTS (
    SELECT 1 FROM members m WHERE m.kind = s.kind AND m.entity_id = s.id AND m.user_id = s.actor_id
  ) OR EXISTS (
    SELECT 1 FROM workflow_phases p JOIN workflow_phase_members m ON m.phase_id = p.id
    WHERE p.workflow_id = s.workflow_id AND m.user_id = s.actor_id
  )
)
SELECT v.*,
  (SELECT json_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url)
   FROM users u WHERE u.id = v.created_by) creator,
  (SELECT json_group_array(json_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url, 'role', m.role))
   FROM (
     SELECT user_id, role FROM members m WHERE m.kind = v.kind AND m.entity_id = v.id
     UNION SELECT v.lead_id, 'pic' WHERE v.lead_id IS NOT NULL
     UNION SELECT v.created_by, 'pic' WHERE v.lead_id IS NULL AND v.created_by IS NOT NULL AND NOT EXISTS (SELECT 1 FROM members m2 WHERE m2.kind = v.kind AND m2.entity_id = v.id AND m2.role = 'pic')
   ) m JOIN users u ON u.id = m.user_id WHERE u.is_active = 1) parent_people,
  (SELECT json_group_array(json_object(
    'id', p.id, 'title', p.title, 'position', p.position, 'start_date', p.start_date,
    'due_date', p.due_date, 'status', p.status, 'version', p.version,
    'opportunity', CAST(p.opportunity AS REAL), 'opportunity_note', p.opportunity_note,
    'description', p.description, 'gate_criteria', json(p.gate_criteria),
    'can_edit_tasks', v.can_manage OR EXISTS (
      SELECT 1 FROM workflow_phase_members pm WHERE pm.phase_id = p.id AND pm.user_id = v.actor_id AND pm.role = 'pic'),
    'members', json((SELECT json_group_array(json_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url, 'role', m.role))
      FROM workflow_phase_members m JOIN users u ON u.id = m.user_id
      WHERE m.phase_id = p.id AND u.is_active = 1))
  ) ORDER BY p.position)
   FROM workflow_phases p WHERE p.workflow_id = v.workflow_id AND (v.can_manage OR EXISTS (
     SELECT 1 FROM workflow_phase_members pm WHERE pm.phase_id = p.id AND pm.user_id = v.actor_id
   ))) phases
FROM visible v ORDER BY v.name, v.id
`;

export async function readWorkflow(db, actor, { productionAdmin = false } = {}) {
  const { results } = await db.prepare(workflowQuery).bind(actor.id, Number(productionAdmin)).all();
  return results.map(row => {
    const people = JSON.parse(row.parent_people);
    return {
      id: row.workflow_id ?? `${row.kind}:${row.id}`, entity_type: row.kind, entity_id: row.id,
      name: row.name, status: row.status ?? 'active', created_at: row.created_at,
      start_date: row.start_date, due_date: row.due_date, asset: row.asset,
      description: row.description, priority: row.priority, department_id: row.department_id,
      campaign_id: row.campaign_id, budget: row.budget, channels: row.channels ? JSON.parse(row.channels) : null,
      root: Boolean(row.can_manage), creator: row.creator ? JSON.parse(row.creator) : null,
      pics: people.filter(person => person.role === 'pic'),
      sub_pics: people.filter(person => person.role === 'sub_pic'),
      phases: JSON.parse(row.phases).map(phase => ({ ...phase, can_edit_tasks: Boolean(phase.can_edit_tasks) })),
    };
  });
}
