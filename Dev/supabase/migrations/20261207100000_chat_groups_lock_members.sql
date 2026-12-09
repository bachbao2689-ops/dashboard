-- Chat groups (private channels with explicit members), host-only locked channels/groups,
-- member management, and thread file/link media log RPC.

alter table public.chat_channels
  add column if not exists is_private boolean not null default false,
  add column if not exists is_locked boolean not null default false;

create table if not exists public.chat_channel_members (
  channel_id text not null references public.chat_channels(id) on delete cascade,
  user_id bigint not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('host', 'member')),
  added_by bigint references public.users(id),
  added_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create index if not exists chat_channel_members_user_idx
  on public.chat_channel_members(user_id, channel_id);

alter table public.chat_channel_members enable row level security;
revoke all on public.chat_channel_members from public, anon, authenticated;
grant select on public.chat_channel_members to authenticated;

create or replace function dashboard_private.chat_is_admin(p_user bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users u
    where u.id = p_user and u.is_active and lower(coalesce(u.role, '')) = 'admin'
  )
$$;

create or replace function dashboard_private.chat_is_channel_host(p_channel_id text, p_user bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = p_channel_id
      and (
        c.creator = p_user
        or dashboard_private.chat_is_admin(p_user)
        or exists (
          select 1 from public.chat_channel_members m
          where m.channel_id = c.id and m.user_id = p_user and m.role = 'host'
        )
      )
  )
$$;

create or replace function dashboard_private.chat_can_access_channel(p_channel_id text, p_user bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = p_channel_id
      and (
        not c.is_private
        or c.creator = p_user
        or dashboard_private.chat_is_admin(p_user)
        or exists (
          select 1 from public.chat_channel_members m
          where m.channel_id = c.id and m.user_id = p_user
        )
      )
  )
$$;

create or replace function dashboard_private.chat_can_post_channel(p_channel_id text, p_user bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = p_channel_id
      and dashboard_private.chat_can_access_channel(c.id, p_user)
      and (
        not c.is_locked
        or dashboard_private.chat_is_channel_host(c.id, p_user)
      )
  )
$$;

revoke all on function
  dashboard_private.chat_is_admin(bigint),
  dashboard_private.chat_is_channel_host(text, bigint),
  dashboard_private.chat_can_access_channel(text, bigint),
  dashboard_private.chat_can_post_channel(text, bigint)
from public, anon, authenticated;

grant execute on function
  dashboard_private.chat_can_access_channel(text, bigint),
  dashboard_private.chat_can_post_channel(text, bigint)
to authenticated;

-- Update RLS on chat_channels, chat_messages, and chat_channel_members
drop policy if exists chat_channels_read on public.chat_channels;
create policy chat_channels_read on public.chat_channels for select to authenticated
using (
  (select dashboard_private.chat_actor()) is not null
  and dashboard_private.chat_can_access_channel(id, (select dashboard_private.chat_actor()))
);

drop policy if exists chat_messages_read on public.chat_messages;
create policy chat_messages_read on public.chat_messages for select to authenticated
using (
  (select dashboard_private.chat_actor()) is not null
  and (
    author_id = (select dashboard_private.chat_actor())
    or (
      publish_at <= now()
      and (
        (channel_id is not null and dashboard_private.chat_can_access_channel(channel_id, (select dashboard_private.chat_actor())))
        or recipient_id = (select dashboard_private.chat_actor())
      )
    )
  )
);

drop policy if exists chat_channel_members_read on public.chat_channel_members;
create policy chat_channel_members_read on public.chat_channel_members for select to authenticated
using (
  (select dashboard_private.chat_actor()) is not null
  and dashboard_private.chat_can_access_channel(channel_id, (select dashboard_private.chat_actor()))
);

-- Seed creator into chat_channel_members as host for existing channels that have a creator
insert into public.chat_channel_members(channel_id, user_id, role, added_by)
select id, creator, 'host', creator
from public.chat_channels
where creator is not null
on conflict (channel_id, user_id) do nothing;

-- Replace chat_channel_change with backward-compatible signature + new optional args
drop function if exists public.chat_channel_change(text, text, text, text);
create or replace function public.chat_channel_change(
  p_action text,
  p_id text,
  p_name text default null,
  p_description text default null,
  p_is_private boolean default null,
  p_is_locked boolean default null,
  p_member_ids bigint[] default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor bigint := dashboard_private.chat_actor();
  v_private boolean := coalesce(p_is_private, false);
  v_locked boolean := coalesce(p_is_locked, false);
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

    insert into public.chat_channels(id, name, description, creator, is_private, is_locked)
    values (p_id, trim(p_name), p_description, actor, v_private, v_locked);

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
  elsif p_action = 'delete' then
    delete from public.chat_channels where id = p_id;
  else
    raise exception 'Unknown channel action';
  end if;
end $$;

revoke all on function public.chat_channel_change(text, text, text, text, boolean, boolean, bigint[]) from public, anon;
grant execute on function public.chat_channel_change(text, text, text, text, boolean, boolean, bigint[]) to authenticated;

-- Enforce channel access & host-only lock inside chat_write
create or replace function public.chat_write(p_action text, p_args jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor bigint := dashboard_private.chat_actor();
  msg public.chat_messages;
  ident uuid := (p_args->>'id')::uuid;
  body text := trim(p_args->>'body');
  peer bigint := (p_args->>'peer')::bigint;
  ch text := p_args->>'channel';
  due timestamptz := coalesce((p_args->>'scheduledFor')::timestamptz, now());
  author jsonb;
  entry jsonb;
  target jsonb;
  rid text := p_args->>'replyId';
  idx integer;
  emoji text := p_args->>'emoji';
  reactors jsonb;
  reply_to jsonb;
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_action in ('send', 'reply', 'edit') and (body is null or length(body) not between 1 and 64000) then
    raise exception 'Invalid message length';
  end if;
  select jsonb_build_object('authorId', u.id::text, 'authorName', u.name, 'authorAvatar', u.avatar_url)
    into author from public.users u where u.id = actor;

  if p_action = 'send' then
    if num_nonnulls(ch, peer) <> 1 or (peer is not null and not dashboard_private.chat_member(peer)) then
      raise exception 'Invalid destination';
    end if;
    if ch is not null and not dashboard_private.chat_can_post_channel(ch, actor) then
      raise exception 'Kênh/nhóm đang khóa — chỉ chủ phòng mới được gửi tin nhắn.';
    end if;
    if jsonb_typeof(p_args->'replyTo') = 'object' and nullif(trim(p_args->'replyTo'->>'id'), '') is not null then
      reply_to := jsonb_build_object(
        'id', p_args->'replyTo'->>'id',
        'authorName', left(coalesce(p_args->'replyTo'->>'authorName', ''), 120),
        'body', left(coalesce(p_args->'replyTo'->>'body', ''), 240)
      );
    else
      reply_to := null;
    end if;
    entry := author || jsonb_strip_nulls(jsonb_build_object(
      'id', ident,
      'body', body,
      'createdAt', now(),
      'mode', case when ch is not null and p_args->>'mode' = 'post' then 'post' else 'message' end,
      'postTitle', left(p_args->>'postTitle', 300),
      'postCategory', left(p_args->>'postCategory', 80),
      'scheduledFor', p_args->>'scheduledFor',
      'replyTo', reply_to,
      'replies', '[]'::jsonb
    ));
    insert into public.chat_messages(id, channel_id, recipient_id, author_id, publish_at, item)
    values (ident, ch, peer, actor, due, entry);
    return;
  end if;

  select * into msg from public.chat_messages
  where id = ident
    and (
      author_id = actor
      or (
        publish_at <= now()
        and (
          (channel_id is not null and dashboard_private.chat_can_access_channel(channel_id, actor))
          or recipient_id = actor
        )
      )
    )
  for update;
  if not found then raise insufficient_privilege; end if;

  entry := msg.item;
  if p_action = 'reply' then
    if msg.publish_at > now() then raise exception 'Message has not been published'; end if;
    if msg.channel_id is not null and not dashboard_private.chat_can_post_channel(msg.channel_id, actor) then
      raise exception 'Kênh/nhóm đang khóa — chỉ chủ phòng mới được trả lời.';
    end if;
    target := author || jsonb_build_object('id', gen_random_uuid(), 'body', body, 'createdAt', now());
    entry := jsonb_set(entry, '{replies}', (entry->'replies') || jsonb_build_array(target));
    if (p_args->>'outside')::boolean then
      perform public.chat_write('send', jsonb_build_object(
        'id', gen_random_uuid(),
        'body', body,
        'channel', msg.channel_id,
        'peer', case when msg.recipient_id is null then null when msg.author_id = actor then msg.recipient_id else msg.author_id end
      ));
    end if;
  else
    target := entry;
    if rid is not null then
      select (n - 1)::int, e into idx, target
      from jsonb_array_elements(entry->'replies') with ordinality t(e, n)
      where e->>'id' = rid;
      if idx is null then raise exception 'Reply missing'; end if;
    end if;
    if p_action in ('edit', 'delete') and target->>'authorId' <> actor::text then
      raise insufficient_privilege;
    end if;
    if p_action = 'edit' then
      target := target || jsonb_build_object('body', body, 'editedAt', now());
    elsif p_action = 'delete' and rid is null then
      delete from public.chat_messages where id = ident;
      return;
    elsif p_action = 'delete' then
      target := null;
    elsif p_action = 'pin' and rid is null then
      target := target || jsonb_build_object('pinned', not coalesce((target->>'pinned')::boolean, false));
    elsif p_action = 'react' then
      if emoji is null or length(emoji) not between 1 and 32 then raise exception 'Invalid reaction'; end if;
      reactors := coalesce(target->'reactions'->emoji, '[]');
      if reactors ? actor::text then reactors := reactors - actor::text; else reactors := reactors || to_jsonb(actor::text); end if;
      target := target || jsonb_build_object('reactions', coalesce(target->'reactions', '{}') || jsonb_build_object(emoji, reactors));
    else
      raise exception 'Unknown message action';
    end if;
    if rid is null then entry := target;
    elsif target is null then entry := entry #- array['replies', idx::text];
    else entry := jsonb_set(entry, array['replies', idx::text], target); end if;
  end if;
  update public.chat_messages set item = entry where id = ident;
end $$;

-- Update chat_unread_feed so private channels respect chat_can_access_channel
create or replace function public.chat_unread_feed()
returns table(channel_id text, author_id bigint, publish_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with actor as materialized (
    select dashboard_private.chat_actor() as id
  )
  select recent.channel_id, recent.author_id, recent.publish_at
    from actor
    cross join lateral (
      (select m.channel_id, m.author_id, m.publish_at, m.id
         from public.chat_messages m
         where actor.id is not null and m.channel_id is not null
           and m.author_id <> actor.id and m.publish_at <= now()
           and dashboard_private.chat_can_access_channel(m.channel_id, actor.id)
         order by m.publish_at desc, m.id desc
         limit 500)
      union all
      (select m.channel_id, m.author_id, m.publish_at, m.id
         from public.chat_messages m
         where m.recipient_id = actor.id and m.author_id <> actor.id and m.publish_at <= now()
         order by m.publish_at desc, m.id desc
         limit 500)
    ) recent
    order by recent.publish_at desc, recent.id desc
    limit 500;
$$;

-- Media & Link tracking RPC across full thread history (RLS enforced via security invoker)
create or replace function public.chat_thread_media_log(
  p_channel_id text default null,
  p_peer_id bigint default null
)
returns table(id uuid, publish_at timestamptz, item jsonb)
language sql stable security invoker set search_path = '' as $$
  with actor as materialized (
    select dashboard_private.chat_actor() as id
  )
  select m.id, m.publish_at, m.item
  from public.chat_messages m, actor
  where actor.id is not null
    and (
      (p_channel_id is not null and m.channel_id = p_channel_id)
      or (
        p_channel_id is null and p_peer_id is not null
        and (
          (m.author_id = actor.id and m.recipient_id = p_peer_id)
          or (m.author_id = p_peer_id and m.recipient_id = actor.id)
        )
      )
    )
    and (
      m.item::text ilike '%http://%'
      or m.item::text ilike '%https://%'
      or m.item::text ilike '%](%'
      or m.item::text ilike '%chat-files%'
    )
  order by m.publish_at desc, m.id desc
  limit 200;
$$;

revoke all on function public.chat_thread_media_log(text, bigint) from public, anon;
grant execute on function public.chat_thread_media_log(text, bigint) to authenticated;

notify pgrst, 'reload schema';
