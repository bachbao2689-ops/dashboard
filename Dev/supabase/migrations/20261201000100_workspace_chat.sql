-- Chat for the Dashboard workspace. Resolve the signed-in identity on the server.
create function dashboard_private.chat_member(p_user bigint) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists (
   select 1 from public.users u where u.id=p_user and u.is_active and (
     exists(select 1 from public.departments d where d.id=u.department_id and d.workspace_id='9000eae0-528c-47a2-b6f3-eba019d4edca')
     or exists(select 1 from public.workspace_members m where m.user_id=u.id and m.workspace_id='9000eae0-528c-47a2-b6f3-eba019d4edca')
     or exists(select 1 from public.workspaces w where w.owner_id=u.id and w.id='9000eae0-528c-47a2-b6f3-eba019d4edca')
   ))
$$;
create function dashboard_private.chat_actor() returns bigint
language sql stable security definer set search_path='' as $$
 select u.id from public.users u where u.auth_id=auth.uid() and u.id=public.workflow_actor()
 and dashboard_private.chat_member(u.id)
$$;
revoke all on function dashboard_private.chat_member(bigint), dashboard_private.chat_actor() from public,anon,authenticated;
grant execute on function dashboard_private.chat_actor() to authenticated;

create table public.chat_channels (
 id text primary key default gen_random_uuid()::text,
 name text not null check(length(trim(name)) between 1 and 100),
 description text check(length(description)<=2000),
 creator bigint references public.users(id),
 created_at timestamptz not null default now()
);
create unique index chat_channel_name on public.chat_channels(lower(name));
create table public.chat_messages (
 id uuid primary key default gen_random_uuid(),
 channel_id text references public.chat_channels(id) on delete cascade,
 recipient_id bigint references public.users(id),
 author_id bigint not null references public.users(id),
 publish_at timestamptz not null default now(),
 item jsonb not null,
 check(num_nonnulls(channel_id,recipient_id)=1)
);
create index chat_channel_feed on public.chat_messages(channel_id,publish_at desc);
create index chat_dm_received on public.chat_messages(recipient_id,publish_at desc) where recipient_id is not null;
create index chat_dm_sent on public.chat_messages(author_id,publish_at desc) where recipient_id is not null;
alter table public.chat_channels enable row level security;
alter table public.chat_messages enable row level security;
revoke all on public.chat_channels, public.chat_messages from public,anon,authenticated;
grant select on public.chat_channels, public.chat_messages to authenticated;
create policy chat_channels_read on public.chat_channels for select to authenticated
using ((select dashboard_private.chat_actor()) is not null);
create policy chat_messages_read on public.chat_messages for select to authenticated using (
 (select dashboard_private.chat_actor()) is not null and
 (author_id=(select dashboard_private.chat_actor()) or
 (publish_at<=now() and (channel_id is not null or recipient_id=(select dashboard_private.chat_actor()))))
);
insert into public.chat_channels(id,name,description) values
 ('ch-chung','thông-báo-dashboard','Kênh trao đổi chung toàn workspace'),
 ('ch-vanhanh','van-hanh','Cập nhật tiến độ vận hành và điều phối công việc'),
 ('ch-marketing','marketing-design','Trao đổi chiến dịch và tài liệu thiết kế');

create function public.chat_channel_change(p_action text,p_id text,p_name text default null,p_description text default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor bigint:=dashboard_private.chat_actor();
begin
 if actor is null then raise insufficient_privilege; end if;
 if p_action='create' then
   insert into public.chat_channels(id,name,description,creator) values(p_id,trim(p_name),p_description,actor);
   return;
 end if;
 if not exists(select 1 from public.chat_channels c where c.id=p_id and
   (c.creator=actor or exists(select 1 from public.users where id=actor and role='admin'))) then raise insufficient_privilege; end if;
 if p_action='rename' then update public.chat_channels set name=trim(p_name) where id=p_id;
 elsif p_action='delete' then delete from public.chat_channels where id=p_id;
 else raise exception 'Unknown channel action'; end if;
end $$;

create function public.chat_write(p_action text,p_args jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
 actor bigint:=dashboard_private.chat_actor();
 msg public.chat_messages;
 ident uuid:=(p_args->>'id')::uuid;
 body text:=trim(p_args->>'body');
 peer bigint:=(p_args->>'peer')::bigint;
 ch text:=p_args->>'channel';
 due timestamptz:=coalesce((p_args->>'scheduledFor')::timestamptz,now());
 author jsonb;
 entry jsonb;
 target jsonb;
 rid text:=p_args->>'replyId';
 idx integer;
 emoji text:=p_args->>'emoji';
 reactors jsonb;
begin
 if actor is null then raise insufficient_privilege; end if;
 if p_action in ('send','reply','edit') and (body is null or length(body) not between 1 and 64000) then raise exception 'Invalid message length'; end if;
 select jsonb_build_object('authorId',u.id::text,'authorName',u.name,'authorAvatar',u.avatar_url) into author from public.users u where u.id=actor;
 if p_action='send' then
   if num_nonnulls(ch,peer)<>1 or (peer is not null and not dashboard_private.chat_member(peer)) then raise exception 'Invalid destination'; end if;
   entry:=author || jsonb_strip_nulls(jsonb_build_object('id',ident,'body',body,'createdAt',now(),'mode',case when ch is not null and p_args->>'mode'='post' then 'post' else 'message' end,'postTitle',left(p_args->>'postTitle',300),'postCategory',left(p_args->>'postCategory',80),'scheduledFor',p_args->>'scheduledFor','replies','[]'::jsonb));
   insert into public.chat_messages(id,channel_id,recipient_id,author_id,publish_at,item) values(ident,ch,peer,actor,due,entry);
   return;
 end if;
 select * into msg from public.chat_messages where id=ident and
 (author_id=actor or (publish_at<=now() and (channel_id is not null or recipient_id=actor))) for update;
 if not found then raise insufficient_privilege; end if;
 entry:=msg.item;
 if p_action='reply' then
   if msg.publish_at>now() then raise exception 'Message has not been published'; end if;
   target:=author||jsonb_build_object('id',gen_random_uuid(),'body',body,'createdAt',now());
   entry:=jsonb_set(entry,'{replies}',(entry->'replies')||jsonb_build_array(target));
   if (p_args->>'outside')::boolean then
     perform public.chat_write('send',jsonb_build_object('id',gen_random_uuid(),'body',body,'channel',msg.channel_id,'peer',case when msg.recipient_id is null then null when msg.author_id=actor then msg.recipient_id else msg.author_id end));
   end if;
 else
   target:=entry;
   if rid is not null then
     select (n-1)::int,e into idx,target from jsonb_array_elements(entry->'replies') with ordinality t(e,n) where e->>'id'=rid;
     if idx is null then raise exception 'Reply missing'; end if;
   end if;
   if p_action in ('edit','delete') and target->>'authorId'<>actor::text then raise insufficient_privilege; end if;
   if p_action='edit' then target:=target||jsonb_build_object('body',body,'editedAt',now());
   elsif p_action='delete' and rid is null then delete from public.chat_messages where id=ident;return;
   elsif p_action='delete' then target:=null;
   elsif p_action='pin' and rid is null then target:=target||jsonb_build_object('pinned',not coalesce((target->>'pinned')::boolean,false));
   elsif p_action='react' then
     if emoji is null or length(emoji) not between 1 and 32 then raise exception 'Invalid reaction';end if;
     reactors:=coalesce(target->'reactions'->emoji,'[]');
     if reactors ? actor::text then reactors:=reactors-actor::text;else reactors:=reactors||to_jsonb(actor::text);end if;
     target:=target||jsonb_build_object('reactions',coalesce(target->'reactions','{}')||jsonb_build_object(emoji,reactors));
   else raise exception 'Unknown message action'; end if;
   if rid is null then entry:=target;
   elsif target is null then entry:=entry #- array['replies',idx::text];
   else entry:=jsonb_set(entry,array['replies',idx::text],target); end if;
 end if;
 update public.chat_messages set item=entry where id=ident;
end $$;
revoke all on function public.chat_write(text,jsonb),public.chat_channel_change(text,text,text,text) from public,anon,authenticated;
grant execute on function public.chat_write(text,jsonb),public.chat_channel_change(text,text,text,text) to authenticated;
notify pgrst,'reload schema';
create function public.chat_dm_latest() returns table(peer_id bigint,item jsonb)
language sql stable security invoker set search_path='' as $$
 select distinct on (peer) peer,m.item from public.chat_messages m
 cross join lateral (select case when m.author_id=(select dashboard_private.chat_actor()) then m.recipient_id else m.author_id end as peer) p
 where m.recipient_id is not null order by peer,m.publish_at desc,m.id desc
$$;
revoke all on function public.chat_dm_latest() from public,anon;
grant execute on function public.chat_dm_latest() to authenticated;
