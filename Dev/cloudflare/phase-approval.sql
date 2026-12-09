-- Inserting the approval event validates and advances a Phase in the same SQLite statement.
CREATE TABLE IF NOT EXISTS phase_approval_outbox (
  phase_id TEXT NOT NULL,
  expected_version INTEGER NOT NULL,
  actor_id INTEGER NOT NULL,
  next_phase_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (phase_id, expected_version)
) STRICT;

CREATE TRIGGER IF NOT EXISTS phase_approval_validate
BEFORE INSERT ON phase_approval_outbox
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'phase_approval_missing')
  WHERE NOT EXISTS (SELECT 1 FROM workflow_phases WHERE id = NEW.phase_id);

  -- Map workflow_actor, workflow2_global and workflow_root to the staged schema.
  SELECT RAISE(ABORT, 'phase_approval_forbidden')
  WHERE NOT EXISTS (
    SELECT 1
    FROM users actor
    JOIN workflow_phases phase ON phase.id = NEW.phase_id
    JOIN workflow_tracks track ON track.id = phase.workflow_id
    LEFT JOIN projects project ON track.entity_type = 'project' AND project.id = track.entity_id
    LEFT JOIN campaigns campaign ON track.entity_type = 'campaign' AND campaign.id = track.entity_id
    WHERE actor.id = NEW.actor_id AND actor.is_active = 1 AND (
      lower(actor.role) = 'admin'
      OR lower(coalesce(actor.employment_level, '')) = 'manager'
      OR (lower(actor.role) = 'manager' AND lower(coalesce(actor.employment_level, '')) <> 'leader')
      OR EXISTS (
        SELECT 1 FROM workflow_phase_members membership
        WHERE membership.phase_id = phase.id AND membership.user_id = actor.id AND membership.role = 'pic'
      )
      OR project.created_by = actor.id
      OR campaign.created_by = actor.id
      OR campaign.lead_id = actor.id
      OR EXISTS (
        SELECT 1 FROM project_members membership
        WHERE membership.project_id = project.id AND membership.user_id = actor.id
          AND membership.workflow_role = 'pic'
      )
      OR EXISTS (
        SELECT 1 FROM campaign_members membership
        WHERE membership.campaign_id = campaign.id AND membership.user_id = actor.id
          AND membership.workflow_role = 'pic'
      )
      OR (
        (lower(actor.role) = 'leader' OR lower(coalesce(actor.employment_level, '')) = 'leader')
        AND actor.department_id IS NOT NULL
        AND actor.department_id = CASE track.entity_type
          WHEN 'project' THEN coalesce(
            (SELECT department_id FROM users WHERE id = project.created_by),
            (SELECT owner.department_id
             FROM activity_log activity
             JOIN users owner ON CAST(owner.id AS TEXT) = CAST(json_extract(activity.metadata, '$.primary_owner_id') AS TEXT)
             WHERE activity.entity_type = 'project' AND activity.entity_id = project.id
               AND activity.action = 'creation_details' AND owner.department_id IS NOT NULL
             ORDER BY activity.created_at DESC, activity.id DESC LIMIT 1),
            (SELECT min(owner.department_id)
             FROM project_members membership JOIN users owner ON owner.id = membership.user_id
             WHERE membership.project_id = project.id AND membership.workflow_role = 'pic'
               AND owner.department_id IS NOT NULL
             HAVING count(DISTINCT owner.department_id) = 1)
          )
          WHEN 'campaign' THEN coalesce(
            (SELECT department_id FROM users WHERE id = campaign.created_by),
            (SELECT department_id FROM users WHERE id = campaign.lead_id),
            (SELECT min(owner.department_id)
             FROM campaign_members membership JOIN users owner ON owner.id = membership.user_id
             WHERE membership.campaign_id = campaign.id AND membership.workflow_role = 'pic'
               AND owner.department_id IS NOT NULL
             HAVING count(DISTINCT owner.department_id) = 1)
          )
        END
      )
    )
  );

  SELECT RAISE(ABORT, 'phase_approval_stale')
  WHERE (SELECT version FROM workflow_phases WHERE id = NEW.phase_id) IS NOT NEW.expected_version;

  SELECT RAISE(ABORT, 'phase_approval_closed')
  WHERE (SELECT status FROM workflow_phases WHERE id = NEW.phase_id) IN ('completed', 'cancelled');

  SELECT RAISE(ABORT, 'phase_approval_order')
  WHERE EXISTS (
    SELECT 1 FROM workflow_phases phase
    JOIN workflow_phases previous ON previous.workflow_id = phase.workflow_id
    WHERE phase.id = NEW.phase_id AND previous.position < phase.position
      AND previous.status NOT IN ('completed', 'cancelled')
  );

  -- Match the weighted checklist first. Only scan task sources when that gate fails.
  SELECT RAISE(ABORT, 'phase_approval_gate')
  WHERE CASE
    WHEN EXISTS (
      SELECT sum(CAST(criterion.value ->> '$.weight' AS REAL)) AS total_weight,
        sum(CASE WHEN criterion.value ->> '$.checked' = 1
          THEN CAST(criterion.value ->> '$.weight' AS REAL) ELSE 0 END) AS passed_weight
      FROM workflow_phases phase, json_each(phase.gate_criteria) criterion
      WHERE phase.id = NEW.phase_id AND json_type(phase.gate_criteria) = 'array'
        AND criterion.type = 'object'
      HAVING total_weight > 0 AND passed_weight / total_weight >= 0.8
    ) THEN 0
    WHEN EXISTS (
      SELECT count(*) AS active_count,
        count(*) FILTER (WHERE lower(status) IN ('done', 'completed', 'complete')
          OR workflow_status = 'completed') AS completed_count
      FROM (
        SELECT status, workflow_status FROM tasks WHERE workflow_phase_id = NEW.phase_id
        UNION ALL
        SELECT status, workflow_status FROM project_subtasks WHERE workflow_phase_id = NEW.phase_id
        UNION ALL
        SELECT status, workflow_status FROM campaign_subtasks WHERE workflow_phase_id = NEW.phase_id
      )
      WHERE lower(status) NOT IN ('deleted', 'archived', 'cancelled', 'canceled')
        AND coalesce(workflow_status, '') <> 'canceled'
      HAVING active_count > 0 AND active_count = completed_count
    ) THEN 0
    ELSE 1
  END;
END;

CREATE TRIGGER IF NOT EXISTS phase_approval_advance
AFTER INSERT ON phase_approval_outbox
FOR EACH ROW
BEGIN
  UPDATE workflow_phases SET status = 'completed', version = version + 1, updated_at = NEW.created_at
  WHERE id = NEW.phase_id;

  UPDATE workflow_phases SET status = 'in_progress', version = version + 1, updated_at = NEW.created_at
  WHERE id = NEW.next_phase_id;
END;
