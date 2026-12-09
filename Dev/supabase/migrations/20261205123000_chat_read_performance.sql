-- Fetch the latest DM item only after selecting the winning message for each peer.
create or replace function public.chat_dm_latest()
returns table(peer_id bigint, item jsonb)
language sql stable security invoker set search_path = '' as $$
  with actor as materialized (
    select dashboard_private.chat_actor() as id
  ),
  latest as (
    select distinct on (messages.peer_id) messages.peer_id, messages.id
      from actor
      cross join lateral (
        select m.recipient_id as peer_id, m.id, m.publish_at
          from public.chat_messages m
          where m.author_id = actor.id and m.recipient_id is not null
        union all
        select m.author_id as peer_id, m.id, m.publish_at
          from public.chat_messages m
          where m.recipient_id = actor.id and m.author_id <> actor.id and m.publish_at <= now()
      ) messages
      order by messages.peer_id, messages.publish_at desc, messages.id desc
  )
  select latest.peer_id, m.item
    from latest
    join public.chat_messages m on m.id = latest.id
    order by latest.peer_id;
$$;

-- Let the unread feed take the newest channel rows without scanning unrelated DMs.
create index if not exists chat_channel_recent
  on public.chat_messages (publish_at desc, id desc)
  where channel_id is not null;

create function public.chat_unread_feed()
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

revoke all on function public.chat_unread_feed() from public, anon;
grant execute on function public.chat_unread_feed() to authenticated;

notify pgrst, 'reload schema';
