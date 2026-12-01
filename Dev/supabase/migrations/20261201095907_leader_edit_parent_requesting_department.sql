-- department_id is a requesting department label. The existing UPDATE and
-- SELECT policies still decide which Project or Campaign the actor may edit.
create or replace function dashboard_private.work_parent_assignment_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id bigint := public.workflow_actor();
begin
  if current_setting('role', true) not in ('anon', 'authenticated')
     or not dashboard_private.work_leader(actor_id) then
    return new;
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
