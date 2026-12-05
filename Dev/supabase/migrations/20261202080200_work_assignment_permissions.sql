-- Sub-PIC restrictions apply to delegated access. Independent authority as
-- parent editor, Phase PIC, or global manager takes precedence.
create or replace function dashboard_private.work_sub_pic_only(
  actor bigint, project uuid, campaign uuid, phase uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select actor is not null and (
    exists (select 1 from public.project_members m
      where m.project_id = project and m.user_id = actor and m.workflow_role = 'sub_pic')
    or exists (select 1 from public.campaign_members m
      where m.campaign_id = campaign and m.user_id = actor and m.workflow_role = 'sub_pic')
    or exists (select 1 from public.workflow_phase_members m
      where m.phase_id = phase and m.user_id = actor and m.role = 'sub_pic')
  )
  and not (
    public.workflow2_global(actor)
    or public.workflow_root('project', project, actor)
    or public.workflow_root('campaign', campaign, actor)
    or exists (select 1 from public.workflow_phase_members m
      where m.phase_id = phase and m.user_id = actor and m.role = 'pic')
  );
$$;
revoke all on function dashboard_private.work_sub_pic_only(bigint,uuid,uuid,uuid)
  from public, anon, authenticated;


create or replace function public.workflow_phase_access_for(p uuid, editing boolean, _actor bigint)
returns boolean language sql stable security definer set search_path='public','pg_temp' as $$
 select exists(
  select 1 from public.workflow_phases f join public.workflow_tracks w on w.id=f.workflow_id
  where f.id=p and exists(select 1 from public.users where id=_actor and is_active)
   and (
    (not editing and dashboard_private.work_leader(_actor)
     and dashboard_private.work_parent_allowed(w.entity_type,w.entity_id,_actor)
     and not dashboard_private.work_sub_pic_only(_actor,
       case when w.entity_type='project' then w.entity_id end,
       case when w.entity_type='campaign' then w.entity_id end, f.id))
    or public.workflow_root(w.entity_type,w.entity_id,_actor)
    or exists(select 1 from public.workflow_phase_members m where m.phase_id=p and m.user_id=_actor and (not editing or m.role='pic'))
    or (not editing and (
     exists(select 1 from public.tasks t where t.workflow_phase_id=p and (
      t.created_by = _actor
      or dashboard_private.work_task_person_allowed(_actor,t.assignee_id,t.custom_fields,false)
      or exists(select 1 from public.comments c where c.task_id=t.id and _actor=any(c.mentions))))
     or exists(select 1 from public.project_subtasks s where s.workflow_phase_id=p and (
      dashboard_private.work_task_person_allowed(_actor,s.assignee_id,s.custom_fields,false)
      or exists(select 1 from public.activity_log l join public.users u on u.id=_actor
       where l.entity_id=s.id and l.entity_type='project_subtask' and l.action='comment'
        and (coalesce(l.metadata->'mentions','[]'::jsonb) @> to_jsonb(array[u.id])
         or position(lower('@'||replace(u.name,' ','')) in lower(coalesce(l.metadata->>'body',''))) > 0))))
     or exists(select 1 from public.campaign_subtasks s where s.workflow_phase_id=p and (
      dashboard_private.work_task_person_allowed(_actor,s.assignee_id,s.custom_fields,false)
      or exists(select 1 from public.activity_log l join public.users u on u.id=_actor
       where l.entity_id=s.id and l.entity_type='campaign_subtask' and l.action='comment'
        and (coalesce(l.metadata->'mentions','[]'::jsonb) @> to_jsonb(array[u.id])
         or position(lower('@'||replace(u.name,' ','')) in lower(coalesce(l.metadata->>'body',''))) > 0))))
    ))
   )
 )
$$;
CREATE OR REPLACE FUNCTION public.workflow_parent_access_for(k text, e uuid, _actor bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists(select 1 from public.users where id = _actor and is_active) then return false; end if;
  if dashboard_private.work_leader(_actor) then
    return dashboard_private.work_parent_allowed(k, e, _actor)
      or exists (
        select 1 from public.workflow_tracks w
        join public.workflow_phases f on f.workflow_id = w.id
        join public.workflow_phase_members m on m.phase_id = f.id
        where w.entity_type = k and w.entity_id = e and m.user_id = _actor
      );
  end if;
  return (_actor is not null and (
    public.workflow_root(k, e, _actor)
    or (k = 'project' and exists (select 1 from public.project_members where project_id = e and user_id = _actor))
    or (k = 'campaign' and exists (select 1 from public.campaign_members where campaign_id = e and user_id = _actor))
    or exists (select 1 from public.workflow_tracks w join public.workflow_phases f on f.workflow_id = w.id where w.entity_type = k and w.entity_id = e and public.workflow_phase_access_for(f.id, false, _actor))
    or exists (select 1 from public.tasks t where (case when k = 'project' then t.project_id else t.campaign_id end) = e and (t.assignee_id = _actor or exists (select 1 from public.comments c where c.task_id = t.id and _actor = any(c.mentions))))
    or (k = 'project' and exists (select 1 from public.project_subtasks where project_id = e and public.workflow_old_task_access_for('project', id, false, _actor)))
    or (k = 'campaign' and exists (select 1 from public.campaign_subtasks where campaign_id = e and public.workflow_old_task_access_for('campaign', id, false, _actor)))
  ));
end $function$;

CREATE OR REPLACE FUNCTION public.workflow_task_access_for(tid uuid, editing boolean, _actor bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 select exists(
  select 1 from public.tasks t join public.users u on u.id=_actor and u.is_active
  where t.id=tid and (
    case when t.created_by is distinct from _actor
      and dashboard_private.work_sub_pic_only(_actor,t.project_id,t.campaign_id,t.workflow_phase_id)
    then not editing and dashboard_private.work_task_person_allowed(_actor,t.assignee_id,t.custom_fields,false)
    else (
   (not editing and dashboard_private.work_task_person_allowed(_actor,t.assignee_id,t.custom_fields,false))
   or case when not editing and dashboard_private.work_leader(_actor) then (
    dashboard_private.work_task_person_allowed(_actor,t.assignee_id,t.custom_fields,true)
    or t.created_by=_actor or dashboard_private.work_team_person(_actor,t.created_by)
    or exists (select 1 from public.workflow_phase_members m
      where m.phase_id=t.workflow_phase_id and m.user_id=_actor and m.role='pic')
    or dashboard_private.work_parent_allowed('project',t.project_id,_actor)
    or dashboard_private.work_parent_allowed('campaign',t.campaign_id,_actor)
    or (t.project_id is null and t.campaign_id is null and t.workflow_phase_id is null
     and t.assignee_id is null
     and not exists(select 1 from public.users creator where creator.id=t.created_by and creator.department_id is not null)
     and jsonb_array_length(case when jsonb_typeof(t.custom_fields->'assignee_ids')='array'
      then t.custom_fields->'assignee_ids' else '[]'::jsonb end)=0
     and u.department_id is not null and t.department_id=u.department_id)
    or exists(select 1 from public.comments c where c.task_id=t.id and _actor=any(c.mentions))
   ) else (
    t.created_by=u.id
    or (not editing and (dashboard_private.work_invited('project',t.project_id,_actor)
     or dashboard_private.work_invited('campaign',t.campaign_id,_actor)))
    or (t.workflow_phase_id is null and public.workflow2_global(u.id))
    or (t.workflow_phase_id is not null and (
     public.workflow_phase_access_for(t.workflow_phase_id,editing,_actor) or t.assignee_id=u.id))
    or (t.workflow_phase_id is null and (
     t.assignee_id=u.id or public.workflow_root('project',t.project_id,_actor)
     or public.workflow_root('campaign',t.campaign_id,_actor)
     or (t.department_id=u.department_id and (not editing or lower(u.role)='leader' or lower(u.employment_level)='leader'))
    ))
    or (not editing and exists(select 1 from public.comments c where c.task_id=t.id and u.id=any(c.mentions)))
   ) end
    or (editing and t.project_id is null and t.campaign_id is null and t.workflow_phase_id is null
        and dashboard_private.work_leader(_actor)
        and (dashboard_private.work_task_person_allowed(_actor,t.assignee_id,t.custom_fields,true)
             or dashboard_private.work_team_person(_actor,t.created_by)))
    ) end
  )
 )
$function$;

CREATE OR REPLACE FUNCTION public.workflow_old_task_access_for(k text, tid uuid, editing boolean, _actor bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 declare r record; mentioned boolean;
 begin
  if not exists(select 1 from public.users where id=_actor and is_active) then return false;end if;
  if k='project' then
   select project_id parent_id,assignee_id,workflow_phase_id,custom_fields into r from public.project_subtasks where id=tid;
  elsif k='campaign' then
   select campaign_id parent_id,assignee_id,workflow_phase_id,custom_fields into r from public.campaign_subtasks where id=tid;
  else return false;end if;
  if not found then return false;end if;
  if dashboard_private.work_sub_pic_only(_actor,
       case when k='project' then r.parent_id end,
       case when k='campaign' then r.parent_id end,r.workflow_phase_id) then
    return not editing and dashboard_private.work_task_person_allowed(_actor,r.assignee_id,r.custom_fields,false);
  end if;
  mentioned:=not editing and exists(
   select 1 from public.activity_log l join public.users u on u.id=_actor
   where l.entity_id=tid and l.entity_type=k||'_subtask' and l.action='comment'
    and (coalesce(l.metadata->'mentions','[]'::jsonb) @> to_jsonb(array[u.id])
     or position(lower('@'||replace(u.name,' ','')) in lower(coalesce(l.metadata->>'body',''))) > 0)
  );
  if not editing and dashboard_private.work_leader(_actor) then
   return dashboard_private.work_task_person_allowed(_actor,r.assignee_id,r.custom_fields,true)
    or dashboard_private.work_parent_allowed(k,r.parent_id,_actor) or mentioned
    or exists (select 1 from public.workflow_phase_members m
      where m.phase_id=r.workflow_phase_id and m.user_id=_actor and m.role='pic');
  end if;
  if not editing and dashboard_private.work_task_person_allowed(_actor,r.assignee_id,r.custom_fields,false) then return true;end if;
  if r.workflow_phase_id is not null then
   return coalesce(r.assignee_id=_actor,false) or public.workflow_phase_access_for(r.workflow_phase_id,editing,_actor) or mentioned;
  end if;
  return public.workflow_legacy_access_for(k,r.parent_id,r.assignee_id,editing,_actor) or mentioned;
 end
$function$;

create or replace function public.workflow_subtask_returning_visible(
  k text, e uuid, phase uuid, assignee bigint, fields jsonb
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1 from public.users actor
    where actor.id = public.workflow_actor()
      and actor.is_active
      and case
        when dashboard_private.work_sub_pic_only(actor.id,
          case when k='project' then e end, case when k='campaign' then e end, phase)
        then dashboard_private.work_task_person_allowed(actor.id, assignee, fields, false)
        when dashboard_private.work_leader(actor.id) then
          dashboard_private.work_task_person_allowed(actor.id, assignee, fields, true)
          or dashboard_private.work_parent_allowed(k, e, actor.id)
        when dashboard_private.work_task_person_allowed(actor.id, assignee, fields, false) then true
        when phase is not null then
          assignee = actor.id or public.workflow_phase_access_for(phase, false, actor.id)
        else
          assignee = actor.id
          or public.workflow_root(k, e, actor.id)
          or dashboard_private.work_invited(k, e, actor.id)
          or (
            actor.department_id is not null
            and actor.department_id = case when k = 'project'
              then (select p.department_id from public.projects p where p.id = e)
              else (select c.department_id from public.campaigns c where c.id = e)
            end
          )
      end
  )
$function$;
CREATE OR REPLACE FUNCTION dashboard_private.tracked_task_can_close(actor bigint, project uuid, campaign uuid, phase uuid, department uuid, creator bigint, assignee bigint, fields jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.users u where u.id=actor and u.is_active) and (
    creator = actor
    or (not dashboard_private.work_sub_pic_only(actor,project,campaign,phase) and (
    public.workflow2_global(actor)
    or public.workflow_root('project', project, actor)
    or public.workflow_root('campaign', campaign, actor)
    or exists (
      select 1 from public.workflow_phase_members m
      where m.phase_id = phase and m.user_id = actor and m.role = 'pic'
    )
    or (
      dashboard_private.work_leader(actor) and (
        dashboard_private.work_parent_owned_by_team('project', project, actor)
        or dashboard_private.work_parent_owned_by_team('campaign', campaign, actor)
        or (project is null and campaign is null and phase is null and (
          dashboard_private.work_task_person_allowed(actor, assignee, fields, true)
          or dashboard_private.work_team_person(actor, creator)
          or (assignee is null
            and not exists (select 1 from public.users u where u.id = creator and u.department_id is not null)
            and not exists (
              select 1 from jsonb_array_elements_text(
                case when jsonb_typeof(fields->'assignee_ids') = 'array'
                  then fields->'assignee_ids' else '[]'::jsonb end
              )
            )
            and exists (select 1 from public.users u where u.id = actor and u.department_id = department)
          )
        ))
      )
    )
    ))
  )
$function$;

CREATE OR REPLACE FUNCTION dashboard_private.guard_tracked_task_closing_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor bigint := public.workflow_actor();
  closed constant text[] := array['completed', 'complete', 'done', 'canceled', 'cancelled'];
  new_data jsonb := to_jsonb(new);
  old_data jsonb;
  scoped_row jsonb;
  status_changed boolean;
  stage_changed boolean;
  scope_changed boolean := false;
  general_editor boolean;
  project uuid;
  campaign uuid;
  creator bigint;
  department uuid;
begin
  if tg_op = 'UPDATE' then
    old_data := to_jsonb(old);
    status_changed := new.status is distinct from old.status;
    stage_changed := new.workflow_status is distinct from old.workflow_status;
    scope_changed := new.workflow_phase_id is distinct from old.workflow_phase_id
      or new_data->>'project_id' is distinct from old_data->>'project_id'
      or new_data->>'campaign_id' is distinct from old_data->>'campaign_id';
    scoped_row := old_data;
  else
    -- The same rule covers creation with an already closed state.
    status_changed := true;
    stage_changed := true;
    scoped_row := new_data;
  end if;

  project := (scoped_row->>'project_id')::uuid;
  campaign := (scoped_row->>'campaign_id')::uuid;
  creator := (scoped_row->>'created_by')::bigint;
  department := (scoped_row->>'department_id')::uuid;

  -- Only the individual assignee can send delegated work to QA. Use the
  -- previous tuple so changing assignment in the same request cannot grant access.
  if actor is not null and (tg_op='INSERT' or creator is distinct from actor)
     and dashboard_private.work_sub_pic_only(actor, project, campaign, (scoped_row->>'workflow_phase_id')::uuid)
  then
    if tg_op = 'INSERT'
       or not dashboard_private.work_task_person_allowed(actor,old.assignee_id,old_data->'custom_fields',false)
       or (new_data - array['status','workflow_status','updated_at'])
          is distinct from (old_data - array['status','workflow_status','updated_at'])
       or (status_changed and lower(trim(coalesce(new.status,''))) not in ('in_review','in_qa','review'))
       or (stage_changed and new.workflow_status is distinct from 'in_qa')
    then
      raise exception 'Sub-PIC can only send their assigned work to QA' using errcode = '42501';
    end if;
  end if;

  -- Check the submitted values before workflow_stage_bridge synchronizes
  -- status/workflow_status. The persisted phase/parent determines authority.
  if (status_changed or stage_changed or scope_changed) and (
    lower(btrim(coalesce(new.status, ''))) = any(closed)
    or lower(btrim(coalesce(old_data->>'status', ''))) = any(closed)
    or lower(btrim(coalesce(new.workflow_status, ''))) = any(closed)
    or lower(btrim(coalesce(old_data->>'workflow_status', ''))) = any(closed)
  ) then
    if dashboard_private.tracked_task_can_close(
      actor, project, campaign, (scoped_row->>'workflow_phase_id')::uuid,
      department, creator, (scoped_row->>'assignee_id')::bigint, scoped_row->'custom_fields'
    ) is not true or (scope_changed and dashboard_private.tracked_task_can_close(
      actor, (new_data->>'project_id')::uuid, (new_data->>'campaign_id')::uuid,
      new.workflow_phase_id, (new_data->>'department_id')::uuid,
      (new_data->>'created_by')::bigint, new.assignee_id, new.custom_fields
    ) is not true) then
      raise exception 'Only Admin, Manager, Leader, or Phase PIC can complete or cancel a task' using errcode = '42501';
    end if;
  end if;

  -- The supplemental UPDATE policy is for statuses only. Evaluate it on OLD
  -- so a request cannot gain rights by writing assignee or phase into NEW.
  if tg_op = 'UPDATE' and actor is not null
    and (new_data - array['status', 'workflow_status', 'updated_at'])
      is distinct from (old_data - array['status', 'workflow_status', 'updated_at'])
    and dashboard_private.tracked_task_status_write(
      project, campaign, old.workflow_phase_id, department, creator, old.assignee_id, old.custom_fields
    )
  then
    general_editor := case tg_table_name
      when 'tasks' then public.workflow_task_access_for(old.id, true, actor)
      when 'project_subtasks' then public.workflow_old_task_access_for('project', old.id, true, actor)
      when 'campaign_subtasks' then public.workflow_old_task_access_for('campaign', old.id, true, actor)
      else false end;

    if general_editor is not true then
      -- Preserve the existing RLS response for a write to unrelated columns.
      if not status_changed and not stage_changed then return null; end if;
      raise exception 'Only task status can be updated with this assignment' using errcode = '42501';
    end if;
  end if;

  return new;
end
$function$;

notify pgrst, 'reload schema';
