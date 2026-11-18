-- Ver 1.03: authorize closed task transitions independently of general task editing.
create or replace function dashboard_private.tracked_task_can_close(
  actor bigint, project uuid, campaign uuid, phase uuid, department uuid,
  creator bigint, assignee bigint, fields jsonb
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select actor is not null and (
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
  )
$$;

create or replace function dashboard_private.tracked_task_status_write(
  project uuid, campaign uuid, phase uuid, department uuid, creator bigint, assignee bigint, fields jsonb
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select actor.id is not null and (
    creator = actor.id
    or dashboard_private.work_task_person_allowed(actor.id, assignee, fields, false)
    or exists (
      select 1 from public.workflow_phase_members m
      where m.phase_id = phase and m.user_id = actor.id and m.role in ('pic', 'sub_pic')
    )
    or dashboard_private.tracked_task_can_close(actor.id, project, campaign, phase, department, creator, assignee, fields)
  )
  from (select public.workflow_actor() as id) actor
$$;

create or replace function dashboard_private.guard_tracked_task_closing_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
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
$$;

revoke all on function dashboard_private.tracked_task_can_close(bigint,uuid,uuid,uuid,uuid,bigint,bigint,jsonb)
  from public, anon, authenticated;
revoke all on function dashboard_private.tracked_task_status_write(uuid,uuid,uuid,uuid,bigint,bigint,jsonb)
  from public, anon;
grant execute on function dashboard_private.tracked_task_status_write(uuid,uuid,uuid,uuid,bigint,bigint,jsonb)
  to authenticated;
revoke all on function dashboard_private.guard_tracked_task_closing_status() from public, anon, authenticated;

-- The older subtask triggers checked only status and allowed ordinary assignees.
drop trigger if exists dashboard_project_subtask_completion_pic on public.project_subtasks;
drop trigger if exists dashboard_campaign_subtask_completion_pic on public.campaign_subtasks;
drop trigger if exists dashboard_task_completion_pic on public.tasks;
create or replace trigger dashboard_guard_tracked_task_status before insert or update on public.tasks
for each row execute function dashboard_private.guard_tracked_task_closing_status();
create or replace trigger dashboard_guard_tracked_task_status before insert or update on public.project_subtasks
for each row execute function dashboard_private.guard_tracked_task_closing_status();
create or replace trigger dashboard_guard_tracked_task_status before insert or update on public.campaign_subtasks
for each row execute function dashboard_private.guard_tracked_task_closing_status();

-- Keep existing general editor/SELECT policies. This policy adds just the
-- direct status path for assignees, co-assignees, phase members and scoped closers.
drop policy if exists dashboard_status_write on public.tasks;
create policy dashboard_status_write on public.tasks for update to authenticated
using (dashboard_private.tracked_task_status_write(project_id,campaign_id,workflow_phase_id,department_id,created_by,assignee_id,custom_fields))
with check (dashboard_private.tracked_task_status_write(project_id,campaign_id,workflow_phase_id,department_id,created_by,assignee_id,custom_fields));
drop policy if exists dashboard_status_write on public.project_subtasks;
create policy dashboard_status_write on public.project_subtasks for update to authenticated
using (dashboard_private.tracked_task_status_write(project_id,null,workflow_phase_id,null,null,assignee_id,custom_fields))
with check (dashboard_private.tracked_task_status_write(project_id,null,workflow_phase_id,null,null,assignee_id,custom_fields));
drop policy if exists dashboard_status_write on public.campaign_subtasks;
create policy dashboard_status_write on public.campaign_subtasks for update to authenticated
using (dashboard_private.tracked_task_status_write(null,campaign_id,workflow_phase_id,null,null,assignee_id,custom_fields))
with check (dashboard_private.tracked_task_status_write(null,campaign_id,workflow_phase_id,null,null,assignee_id,custom_fields));

-- Single-task and batch completion share the same authority predicate.
create or replace function public.can_complete_tracked_task(p_kind text, p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_kind
    when 'task' then exists (
      select 1 from public.tasks t where t.id = p_id
        and dashboard_private.tracked_task_can_close(public.workflow_actor(), t.project_id, t.campaign_id,
          t.workflow_phase_id, t.department_id, t.created_by, t.assignee_id, t.custom_fields)
    )
    when 'project_subtask' then exists (
      select 1 from public.project_subtasks t where t.id = p_id
        and dashboard_private.tracked_task_can_close(public.workflow_actor(), t.project_id, null,
          t.workflow_phase_id, null, null, t.assignee_id, t.custom_fields)
    )
    when 'campaign_subtask' then exists (
      select 1 from public.campaign_subtasks t where t.id = p_id
        and dashboard_private.tracked_task_can_close(public.workflow_actor(), null, t.campaign_id,
          t.workflow_phase_id, null, null, t.assignee_id, t.custom_fields)
    )
    else false
  end
$$;

create or replace function public.complete_tracked_task(p_kind text, p_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  table_name text;
  changed integer;
begin
  if not public.can_complete_tracked_task(p_kind, p_id) then
    raise exception 'Only Admin, Manager, Leader, or Phase PIC can complete or cancel a task' using errcode = '42501';
  end if;
  table_name := case p_kind when 'task' then 'tasks'
    when 'project_subtask' then 'project_subtasks' when 'campaign_subtask' then 'campaign_subtasks' end;
  execute format(
    'update public.%I set status = $1 where id = $2 and lower(coalesce(status, '''')) not in (''done'', ''complete'', ''completed'', ''deleted'', ''archived'', ''canceled'', ''cancelled'')', table_name
  ) using (case when p_kind = 'task' then 'done' else 'completed' end), p_id;
  get diagnostics changed = row_count;
  if changed <> 1 then
    raise exception 'Task is already completed or unavailable' using errcode = 'P0002';
  end if;
  return true;
end
$$;

create or replace function public.complete_tracked_tasks(p_items jsonb)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  item jsonb;
  kind text;
  table_name text;
  tid uuid;
  changed integer;
  total integer := 0;
begin
  if public.workflow_actor() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Select 1 to 200 tasks';
  end if;
  if jsonb_array_length(p_items) not between 1 and 200 then
    raise exception 'Select 1 to 200 tasks';
  end if;

  for item in select value from jsonb_array_elements(p_items) order by value->>'kind',value->>'id' loop
    kind := item->>'kind';
    table_name := case kind when 'task' then 'tasks' when 'project_subtask' then 'project_subtasks'
      when 'campaign_subtask' then 'campaign_subtasks' end;
    if table_name is null then raise exception 'Invalid task kind'; end if;
    tid := (item->>'id')::uuid;
    if not public.can_complete_tracked_task(kind, tid) then
      raise exception 'Only Admin, Manager, Leader, or Phase PIC can complete or cancel a task' using errcode = '42501';
    end if;
    execute format(
      'update public.%I set status = ''done'' where id = $1 and lower(coalesce(status, '''')) not in (''archived'', ''deleted'', ''cancelled'', ''canceled'')',
      table_name
    ) using tid;
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'Cannot complete task: unavailable or update denied' using errcode = '42501';
    end if;
    total := total + 1;
  end loop;
  return total;
end
$$;

revoke execute on function public.workflow_advance_phase(uuid,integer) from public, anon;
revoke execute on function public.can_complete_tracked_task(text,uuid) from public, anon;
revoke execute on function public.complete_tracked_task(text,uuid) from public, anon;
revoke execute on function public.complete_tracked_tasks(jsonb) from public, anon;
grant execute on function public.workflow_advance_phase(uuid,integer),
  public.can_complete_tracked_task(text,uuid), public.complete_tracked_task(text,uuid),
  public.complete_tracked_tasks(jsonb) to authenticated;
