-- Include active workspace admins (who may not have department_id set) in chat_member.
create or replace function dashboard_private.chat_member(p_user bigint) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists (
   select 1 from public.users u where u.id=p_user and u.is_active and (
     u.role = 'admin'
     or exists(select 1 from public.departments d where d.id=u.department_id and d.workspace_id='9000eae0-528c-47a2-b6f3-eba019d4edca')
     or exists(select 1 from public.workspace_members m where m.user_id=u.id and m.workspace_id='9000eae0-528c-47a2-b6f3-eba019d4edca')
     or exists(select 1 from public.workspaces w where w.owner_id=u.id and w.id='9000eae0-528c-47a2-b6f3-eba019d4edca')
   ))
$$;
