-- Allow Phase PIC (role = 'pic'), parent PIC/root (workflow_root), or global workflow admin (workflow2_global)
-- to approve/advance a phase via workflow_advance_phase without requiring configure-phase privileges.
-- Exclude Phase Sub-PIC (role = 'sub_pic') and peer Leaders without parent/phase PIC ownership.
-- Validate version with IS DISTINCT FROM, prevent closing already-closed/out-of-order phases,
-- and count active tasks across all 3 tables (tasks, project_subtasks, campaign_subtasks).

CREATE OR REPLACE FUNCTION public.workflow_advance_phase(p_phase uuid, p_expected integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w workflow_tracks;
  f workflow_phases;
  nextphase workflow_phases;
  totalweight numeric;
  passedweight numeric;
  totaltasks integer := 0;
  donetasks integer := 0;
  t_total integer := 0;
  t_done integer := 0;
  ps_total integer := 0;
  ps_done integer := 0;
  cs_total integer := 0;
  cs_done integer := 0;
  actor bigint := workflow_actor();
  can_advance boolean := false;
  gate_passed boolean := false;
begin
  select * into f from workflow_phases where id = p_phase;
  if f.id is null then
    raise exception 'Phase not found' using errcode='44000';
  end if;
  select * into w from workflow_tracks where id = f.workflow_id;
  if actor is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  -- Phase PIC (role = 'pic'), parent root/PIC, or global manager/admin can approve advance.
  -- Phase Sub-PIC (role = 'sub_pic') and peer Leaders without PIC/root access are excluded.
  can_advance := workflow_root(w.entity_type, w.entity_id, actor)
    or workflow2_global(actor)
    or exists(
      select 1
        from workflow_phase_members m
       where m.phase_id = f.id
         and m.user_id = actor
         and m.role = 'pic'
    );

  if not can_advance then
    raise exception 'Only phase PIC or parent managers can approve a gate' using errcode='42501';
  end if;

  perform pg_advisory_xact_lock(hashtext(w.id::text));
  select * into f from workflow_phases where id = p_phase for update;
  if f.version is distinct from p_expected then
    raise exception 'Phase changed. Refresh before approving.' using errcode='40001';
  end if;

  if f.status in ('completed', 'cancelled') then
    raise exception 'Phase is already closed' using errcode='40000';
  end if;

  if exists(
    select 1
      from workflow_phases prev
     where prev.workflow_id = w.id
       and prev.position < f.position
       and prev.status not in ('completed', 'cancelled')
  ) then
    raise exception 'Previous phases must be completed first' using errcode='40000';
  end if;

  -- Condition A: Gate checklist score >= 80%
  select sum((v->>'weight')::numeric),
         sum(case when (v->>'checked')::boolean then (v->>'weight')::numeric else 0 end)
    into totalweight, passedweight
    from jsonb_array_elements(f.gate_criteria) v;

  if totalweight is not null and totalweight > 0 and (passedweight / totalweight) >= 0.8 then
    gate_passed := true;
  end if;

  -- Condition B: All active tasks & subtasks linked to this phase are completed (total > 0 and done = total)
  if not gate_passed then
    select count(*),
           count(*) filter (where lower(status) in ('done','completed','complete') or workflow_status='completed')
      into t_total, t_done
      from tasks
     where workflow_phase_id = f.id
       and lower(status) not in ('deleted','archived','cancelled','canceled')
       and coalesce(workflow_status,'') <> 'canceled';

    select count(*),
           count(*) filter (where lower(status) in ('done','completed','complete') or workflow_status='completed')
      into ps_total, ps_done
      from project_subtasks
     where workflow_phase_id = f.id
       and lower(status) not in ('deleted','archived','cancelled','canceled')
       and coalesce(workflow_status,'') <> 'canceled';

    select count(*),
           count(*) filter (where lower(status) in ('done','completed','complete') or workflow_status='completed')
      into cs_total, cs_done
      from campaign_subtasks
     where workflow_phase_id = f.id
       and lower(status) not in ('deleted','archived','cancelled','canceled')
       and coalesce(workflow_status,'') <> 'canceled';

    totaltasks := coalesce(t_total, 0) + coalesce(ps_total, 0) + coalesce(cs_total, 0);
    donetasks := coalesce(t_done, 0) + coalesce(ps_done, 0) + coalesce(cs_done, 0);

    if totaltasks > 0 and donetasks = totaltasks then
      gate_passed := true;
    end if;
  end if;

  if not gate_passed then
    raise exception 'Complete all tasks or at least 80%% of the gate checklist' using errcode='40000';
  end if;

  update workflow_phases
     set status = 'completed',
         version = version + 1,
         updated_at = now()
   where id = f.id;

  select * into nextphase
    from workflow_phases
   where workflow_id = w.id
     and position > f.position
     and status not in ('completed','cancelled')
   order by position
   limit 1
   for update;

  if nextphase.id is not null then
    update workflow_phases
       set status = 'in_progress',
           version = version + 1,
           updated_at = now()
     where id = nextphase.id;
  end if;

  return nextphase.id;
end $function$;
