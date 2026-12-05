insert into storage.buckets(id,name,public,file_size_limit)
values ('dashboard-chat','dashboard-chat',false,20971520);
-- Object keys: actor/message UUID/randomized filename. The message's SELECT
-- policy controls access after send, including scheduled messages and DMs.
create function dashboard_private.chat_file_read(p_name text) returns boolean
language sql stable security invoker set search_path='' as $$
 select dashboard_private.chat_actor() is not null and (
 split_part(p_name,'/',1)=dashboard_private.chat_actor()::text or
 exists(select 1 from public.chat_messages m where m.id=case when split_part(p_name,'/',2) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then split_part(p_name,'/',2)::uuid end
 and strpos(m.item::text,'chat-file:'||p_name||')')>0))
$$;
revoke all on function dashboard_private.chat_file_read(text) from public,anon;
grant execute on function dashboard_private.chat_file_read(text) to authenticated;
create policy chat_file_read on storage.objects for select to authenticated using
(bucket_id='dashboard-chat' and dashboard_private.chat_file_read(name));
create policy chat_file_insert on storage.objects for insert to authenticated with check
(bucket_id='dashboard-chat' and split_part(name,'/',1)=dashboard_private.chat_actor()::text);
-- Also constrain this bucket if a permissive policy exists for other application uploads.
create policy chat_file_read_guard on storage.objects as restrictive for select to authenticated using
(bucket_id<>'dashboard-chat' or dashboard_private.chat_file_read(name));
create policy chat_file_insert_guard on storage.objects as restrictive for insert to authenticated with check
(bucket_id<>'dashboard-chat' or split_part(name,'/',1)=dashboard_private.chat_actor()::text);
create policy chat_file_no_anon on storage.objects as restrictive for all to anon using (bucket_id<>'dashboard-chat') with check(bucket_id<>'dashboard-chat');
create policy chat_file_no_replace on storage.objects as restrictive for update to authenticated using(bucket_id<>'dashboard-chat') with check(bucket_id<>'dashboard-chat');
create policy chat_file_no_delete on storage.objects as restrictive for delete to authenticated using(bucket_id<>'dashboard-chat');
