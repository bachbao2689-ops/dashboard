-- A parent can be created for another requesting department. Ownership and
-- visibility still follow the creator and explicit assignments.
create or replace function dashboard_private.work_parent_assignment_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id bigint := public.workflow_actor();
  actor_department uuid;
begin
  if current_setting('role', true) not in ('anon', 'authenticated')
     or not dashboard_private.work_leader(actor_id) then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.department_id is distinct from old.department_id then
    select department_id into actor_department from public.users where id = actor_id;
    if new.department_id is distinct from actor_department then
      raise exception 'Leader may only move a parent to their own department'
        using errcode = '42501';
    end if;
  end if;

  if tg_table_name = 'campaigns' then
    if tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id then
      if new.lead_id is not null
         and not dashboard_private.work_invitee_allowed(actor_id, new.lead_id) then
        raise exception 'PIC must be own department or another department Leader'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;

alter policy workflow_create on public.projects with check (
  created_by = (select public.workflow_actor())
  and exists (
    select 1 from public.users as actor
    where actor.id = (select public.workflow_actor())
      and actor.is_active
      and (
        public.workflow2_global(actor.id)
        or (
          actor.department_id is not null
          and (lower(actor.role) = 'leader' or lower(actor.employment_level) = 'leader')
        )
      )
  )
);

alter policy workflow_create on public.campaigns with check (
  created_by = (select public.workflow_actor())
  and exists (
    select 1 from public.users as actor
    where actor.id = (select public.workflow_actor())
      and actor.is_active
      and (
        public.workflow2_global(actor.id)
        or (
          actor.department_id is not null
          and (lower(actor.role) = 'leader' or lower(actor.employment_level) = 'leader')
        )
      )
  )
);
