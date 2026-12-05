-- Reference the chat message UUID and keep conversation identifiers in metadata.
create or replace function public.notify_chat_message_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_name text;
  snippet text;
  ch_name text;
  mention_id bigint;
begin
  if new.publish_at > now() then
    return new;
  end if;

  select coalesce(nullif(trim(name), ''), 'Một thành viên')
    into sender_name
    from public.users
   where id = new.author_id;

  snippet := left(
    coalesce(
      nullif(trim(new.item->>'body'), ''),
      nullif(trim(new.item->>'text'), ''),
      nullif(trim(new.item->>'postTitle'), ''),
      nullif(trim(new.item->>'title'), ''),
      'Đã gửi một tin nhắn mới'
    ),
    180
  );

  if new.recipient_id is not null and new.recipient_id <> new.author_id then
    insert into public.notifications (user_id, type, message, entity_type, entity_id, metadata)
    values (
      new.recipient_id,
      'chat_dm',
      snippet,
      'chat_message',
      new.id,
      jsonb_build_object(
        'actor_name', sender_name,
        'chat_title', sender_name,
        'dm_id', new.author_id::text
      )
    );
    return new;
  end if;

  if new.channel_id is not null and jsonb_typeof(new.item->'mentions') = 'array' then
    select coalesce(nullif(trim(name), ''), new.channel_id)
      into ch_name
      from public.chat_channels
     where id = new.channel_id;

    for mention_id in
      select distinct (elem->>'id')::bigint
      from jsonb_array_elements(new.item->'mentions') as elem
      where coalesce(elem->>'id', '') ~ '^[0-9]+$'
    loop
      if mention_id <> new.author_id then
        insert into public.notifications (user_id, type, message, entity_type, entity_id, metadata)
        values (
          mention_id,
          'chat_mention',
          sender_name || ': ' || snippet,
          'chat_message',
          new.id,
          jsonb_build_object(
            'actor_name', sender_name,
            'channel_id', new.channel_id,
            'channel_name', ch_name
          )
        );
      end if;
    end loop;
  end if;

  return new;
end;
$$;

-- Dashboard work notifications may be visible to supervisors. Private chat
-- notifications must only expose their contents to their recipient.
create policy chat_notifications_recipient_read on public.notifications
  as restrictive for select to authenticated
  using (
    entity_type is distinct from 'chat_message'
    or user_id = (select public.workflow_actor())
  );
