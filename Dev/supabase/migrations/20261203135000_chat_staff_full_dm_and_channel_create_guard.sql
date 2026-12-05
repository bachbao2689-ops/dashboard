-- Allow all active workspace staff (including authorized Dev Tools scope sessions via workflow_actor())
-- full chat messaging/DM/channel participation, while restricting channel creation to Admin/Manager/Leader.

create or replace function dashboard_private.chat_actor() returns bigint
language sql stable security definer set search_path = '' as $$
 select u.id
 from public.users u
 where u.id = public.workflow_actor()
   and dashboard_private.chat_member(u.id)
$$;

create or replace function public.chat_channel_change(
  p_action text,
  p_id text,
  p_name text default null,
  p_description text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare actor bigint := dashboard_private.chat_actor();
begin
 if actor is null then raise insufficient_privilege; end if;
 if p_action = 'create' then
   if not exists (
     select 1 from public.users u
     where u.id = actor
       and (
         lower(coalesce(u.role, '')) in ('admin', 'manager', 'leader')
         or lower(coalesce(u.employment_level, '')) in ('admin', 'manager', 'leader')
       )
   ) then
     raise insufficient_privilege;
   end if;
   insert into public.chat_channels(id, name, description, creator)
   values (p_id, trim(p_name), p_description, actor);
   return;
 end if;
 if not exists (
   select 1 from public.chat_channels c
   where c.id = p_id
     and (
       c.creator = actor
       or exists (select 1 from public.users where id = actor and role = 'admin')
     )
 ) then
   raise insufficient_privilege;
 end if;
 if p_action = 'rename' then
   update public.chat_channels set name = trim(p_name) where id = p_id;
 elsif p_action = 'delete' then
   delete from public.chat_channels where id = p_id;
 else
   raise exception 'Unknown channel action';
 end if;
end $$;

notify pgrst, 'reload schema';
