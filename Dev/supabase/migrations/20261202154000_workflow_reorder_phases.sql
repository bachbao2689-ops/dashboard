CREATE OR REPLACE FUNCTION public.workflow_reorder_phases(p_workflow uuid, p_phase_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w workflow_tracks;
  actor bigint := workflow_actor();
  existing_count integer;
  matched_count integer;
begin
  select * into w from workflow_tracks where id = p_workflow;
  if w.id is null then
    raise exception 'Workflow not found';
  end if;

  if actor is null or (
    not workflow_root(w.entity_type, w.entity_id)
    and not (dashboard_private.work_leader(actor) and dashboard_private.work_parent_allowed(w.entity_type, w.entity_id, actor))
  ) then
    raise exception 'Only parent PIC or department Leader can reorder phases' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_workflow::text));

  select count(*) into existing_count from workflow_phases where workflow_id = p_workflow;
  select count(distinct id) into matched_count
  from workflow_phases
  where workflow_id = p_workflow
    and id = any(coalesce(p_phase_ids, '{}'::uuid[]));

  if existing_count = 0 or matched_count <> existing_count or coalesce(array_length(p_phase_ids, 1), 0) <> existing_count then
    raise exception 'Phase list mismatch. Refresh before reordering.' using errcode = '40001';
  end if;

  update workflow_phases
  set position = -position
  where workflow_id = p_workflow;

  with ordered as (
    select u.id, u.ord::integer as next_pos
    from unnest(p_phase_ids) with ordinality as u(id, ord)
  )
  update workflow_phases wp
  set position = ordered.next_pos,
      title = case
        when wp.title ~ '^\s*\d+\.\s*' then ordered.next_pos::text || '. ' || regexp_replace(wp.title, '^\s*\d+\.\s*', '')
        else wp.title
      end,
      version = wp.version + 1,
      updated_at = now()
  from ordered
  where wp.workflow_id = p_workflow
    and wp.id = ordered.id;
end
$function$;
