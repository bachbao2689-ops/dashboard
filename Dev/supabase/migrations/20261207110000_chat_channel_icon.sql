-- Add custom Dashboard Lucide icon support on chat_channels
alter table public.chat_channels
  add column if not exists icon text;

drop function if exists public.chat_channel_change(text, text, text, text, boolean, boolean, bigint[]);
create or replace function public.chat_channel_change(
  p_action text,
  p_id text,
  p_name text default null,
  p_description text default null,
  p_is_private boolean default null,
  p_is_locked boolean default null,
  p_member_ids bigint[] default null,
  p_icon text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor bigint := dashboard_private.chat_actor();
  v_private boolean := coalesce(p_is_private, false);
  v_locked boolean := coalesce(p_is_locked, false);
  v_icon text := nullif(trim(coalesce(p_icon, '')), '');
  v_ch public.chat_channels;
  v_uid bigint;
begin
  if actor is null then raise insufficient_privilege; end if;

  if p_action = 'create' then
    if not v_private then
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
    end if;

    insert into public.chat_channels(id, name, description, creator, is_private, is_locked, icon)
    values (p_id, trim(p_name), p_description, actor, v_private, v_locked, left(v_icon, 60));

    insert into public.chat_channel_members(channel_id, user_id, role, added_by)
    values (p_id, actor, 'host', actor)
    on conflict (channel_id, user_id) do update set role = 'host';

    if p_member_ids is not null then
      foreach v_uid in array p_member_ids loop
        if v_uid is not null and v_uid <> actor and dashboard_private.chat_member(v_uid) then
          insert into public.chat_channel_members(channel_id, user_id, role, added_by)
          values (p_id, v_uid, 'member', actor)
          on conflict (channel_id, user_id) do nothing;
        end if;
      end loop;
    end if;
    return;
  end if;

  select * into v_ch from public.chat_channels where id = p_id;
  if not found then raise exception 'Channel not found'; end if;

  if p_action = 'add_members' then
    if not dashboard_private.chat_can_access_channel(p_id, actor) then
      raise insufficient_privilege;
    end if;
    if v_ch.is_locked and not dashboard_private.chat_is_channel_host(p_id, actor) then
      raise insufficient_privilege;
    end if;
    if p_member_ids is not null then
      foreach v_uid in array p_member_ids loop
        if v_uid is not null and dashboard_private.chat_member(v_uid) then
          insert into public.chat_channel_members(channel_id, user_id, role, added_by)
          values (p_id, v_uid, 'member', actor)
          on conflict (channel_id, user_id) do nothing;
        end if;
      end loop;
    end if;
    return;
  end if;

  if p_action = 'remove_member' then
    if p_member_ids is null or array_length(p_member_ids, 1) is null then
      raise exception 'Member id required';
    end if;
    v_uid := p_member_ids[1];
    if v_uid = v_ch.creator then
      raise exception 'Cannot remove channel creator';
    end if;
    if v_uid <> actor and not dashboard_private.chat_is_channel_host(p_id, actor) then
      raise insufficient_privilege;
    end if;
    delete from public.chat_channel_members where channel_id = p_id and user_id = v_uid;
    return;
  end if;

  if not dashboard_private.chat_is_channel_host(p_id, actor) then
    raise insufficient_privilege;
  end if;

  if p_action = 'rename' then
    update public.chat_channels set name = trim(p_name) where id = p_id;
  elsif p_action = 'toggle_lock' then
    update public.chat_channels
    set is_locked = coalesce(p_is_locked, not is_locked)
    where id = p_id;
  elsif p_action = 'set_icon' then
    update public.chat_channels
    set icon = left(v_icon, 60)
    where id = p_id;
  elsif p_action = 'delete' then
    delete from public.chat_channels where id = p_id;
  else
    raise exception 'Unknown channel action';
  end if;
end $$;

revoke all on function public.chat_channel_change(text, text, text, text, boolean, boolean, bigint[], text) from public, anon;
grant execute on function public.chat_channel_change(text, text, text, text, boolean, boolean, bigint[], text) to authenticated;

notify pgrst, 'reload schema';
