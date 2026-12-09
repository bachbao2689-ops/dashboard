-- Activity reads confirm the effective session once per row. Reuse the actor in
-- the existing permission helpers without changing who can read the record.
CREATE OR REPLACE FUNCTION public.workflow_activity_access(k text, e uuid, u bigint)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  actor bigint := public.workflow_actor();
BEGIN
  IF actor IS NULL THEN
    RETURN false;
  END IF;

  CASE k
    WHEN 'task' THEN
      RETURN public.workflow_task_access_for(e, false, actor);
    WHEN 'project_subtask' THEN
      RETURN public.workflow_old_task_access_for('project', e, false, actor);
    WHEN 'campaign_subtask' THEN
      RETURN public.workflow_old_task_access_for('campaign', e, false, actor);
    WHEN 'project', 'campaign' THEN
      RETURN public.workflow_parent_access_for(k, e, actor);
    WHEN 'workflow2' THEN
      RETURN public.workflow2_access(e);
    ELSE
      RETURN u = actor OR public.workflow2_global(actor) OR EXISTS (
        SELECT 1
          FROM public.users a
          JOIN public.users b ON b.id = u
         WHERE a.id = actor
           AND a.department_id = b.department_id
           AND (lower(a.role) = 'leader' OR lower(a.employment_level) = 'leader')
      );
  END CASE;
END;
$function$;
