-- Support optional quoted replyTo metadata on chat messages.
create or replace function public.chat_write(p_action text,p_args jsonb)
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
 reply_to jsonb;
begin
 if actor is null then raise insufficient_privilege; end if;
 if p_action in ('send','reply','edit') and (body is null or length(body) not between 1 and 64000) then raise exception 'Invalid message length'; end if;
 select jsonb_build_object('authorId',u.id::text,'authorName',u.name,'authorAvatar',u.avatar_url) into author from public.users u where u.id=actor;
 if p_action='send' then
   if num_nonnulls(ch,peer)<>1 or (peer is not null and not dashboard_private.chat_member(peer)) then raise exception 'Invalid destination'; end if;
   if jsonb_typeof(p_args->'replyTo')='object' and nullif(trim(p_args->'replyTo'->>'id'),'') is not null then
     reply_to:=jsonb_build_object(
       'id',p_args->'replyTo'->>'id',
       'authorName',left(coalesce(p_args->'replyTo'->>'authorName',''),120),
       'body',left(coalesce(p_args->'replyTo'->>'body',''),240)
     );
   else
     reply_to:=null;
   end if;
   entry:=author || jsonb_strip_nulls(jsonb_build_object('id',ident,'body',body,'createdAt',now(),'mode',case when ch is not null and p_args->>'mode'='post' then 'post' else 'message' end,'postTitle',left(p_args->>'postTitle',300),'postCategory',left(p_args->>'postCategory',80),'scheduledFor',p_args->>'scheduledFor','replyTo',reply_to,'replies','[]'::jsonb));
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
