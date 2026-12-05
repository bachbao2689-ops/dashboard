-- Keep request identity tied to the current active Dashboard actor.
create or replace function public.dashboard_asset_borrower()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.users u where u.id = public.workflow_actor() and u.is_active
  );
$$;

-- Approvals and returns belong to Admin and the Design equipment team.
create or replace function public.dashboard_asset_approver()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    left join public.departments d on d.id = u.department_id
    where u.id = public.workflow_actor() and u.is_active
      and (lower(trim(u.role)) = 'admin'
        or (lower(trim(d.name)) = 'design' and dashboard_private.work_leader(u.id)))
  );
$$;

revoke all on function public.dashboard_asset_borrower(), public.dashboard_asset_approver() from public, anon;
grant execute on function public.dashboard_asset_borrower(), public.dashboard_asset_approver() to authenticated;

create or replace function public.dashboard_submit_asset_requests(
  p_asset_ids uuid[], p_due_date date, p_purpose text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id bigint := public.workflow_actor();
  actor_department uuid;
  request_day date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  request_purpose text := nullif(btrim(p_purpose), '');
  asset_count integer := cardinality(p_asset_ids);
  assets_found integer := 0;
  warehouse_id uuid;
  asset_row record;
begin
  if actor_id is null or not public.dashboard_asset_borrower() then
    raise exception 'Bạn không có quyền gửi yêu cầu mượn thiết bị.' using errcode = '42501';
  end if;
  if coalesce(asset_count, 0) = 0
     or asset_count <> (select count(distinct item) from unnest(p_asset_ids) as ids(item))
     or p_due_date is null or not isfinite(p_due_date)
     or p_due_date < request_day or request_purpose is null then
    raise exception 'Danh sách thiết bị, hạn trả hoặc lý do mượn không hợp lệ.' using errcode = '22023';
  end if;

  select department_id into strict actor_department from public.users where id = actor_id;

  -- Consistent lock order serializes overlapping carts and stock transitions.
  for asset_row in
    select a.id, a.workspace_id, a.status, a.is_available
    from public.assets a where a.id = any(p_asset_ids)
    order by a.id for update
  loop
    if warehouse_id is null then warehouse_id := asset_row.workspace_id; end if;
    if asset_row.workspace_id is distinct from warehouse_id then
      raise exception 'Chỉ có thể mượn các thiết bị cùng một kho.';
    end if;
    if asset_row.status is distinct from 'available' or asset_row.is_available is not true then
      raise exception 'Có thiết bị không còn sẵn sàng. Vui lòng tải lại kho.';
    end if;
    assets_found := assets_found + 1;
  end loop;

  if assets_found <> asset_count then
    raise exception 'Có thiết bị không còn trong kho. Vui lòng tải lại danh sách.';
  end if;
  if exists (
    select 1 from public.borrow_requests
    where asset_id = any(p_asset_ids) and returned_at is null
      and approval_status in ('pending', 'approved')
  ) then
    raise exception 'Có thiết bị đã có yêu cầu mượn chưa hoàn tất. Vui lòng tải lại kho.';
  end if;

  update public.assets set status = 'reserved', is_available = false
  where id = any(p_asset_ids);
  insert into public.borrow_requests (
    asset_id, requester_id, department_id, workspace_id, borrow_date, due_date, purpose, approval_status
  )
  select item, actor_id, actor_department, warehouse_id, request_day, p_due_date, request_purpose, 'pending'
  from unnest(p_asset_ids) as ids(item);
end;
$$;

create or replace function public.dashboard_transition_asset_request(p_request_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id bigint := public.workflow_actor();
  target_asset_id uuid;
  asset_status text;
  request_row public.borrow_requests%rowtype;
begin
  if actor_id is null or not public.dashboard_asset_approver() then
    raise exception 'Bạn không có quyền duyệt hoặc xác nhận trả thiết bị.' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('approve', 'reject', 'return') then
    raise exception 'Thao tác không hợp lệ.' using errcode = '22023';
  end if;
  select asset_id into target_asset_id from public.borrow_requests where id = p_request_id;
  if not found then raise exception 'Không tìm thấy yêu cầu mượn.'; end if;

  select status into asset_status from public.assets where id = target_asset_id for update;
  select * into request_row from public.borrow_requests where id = p_request_id for update;
  if not found or request_row.asset_id is distinct from target_asset_id
     or request_row.returned_at is not null then
    raise exception 'Yêu cầu đã thay đổi. Vui lòng tải lại.';
  end if;

  if p_action = 'return' then
    if request_row.approval_status is distinct from 'approved' or asset_status is distinct from 'borrowed' then
      raise exception 'Thiết bị chưa được duyệt hoặc không còn ở trạng thái đang mượn.';
    end if;
    update public.borrow_requests
    set returned_at = now(), return_confirmed_at = now(), return_confirmed_by = actor_id
    where id = p_request_id;
  else
    if request_row.approval_status is distinct from 'pending' or asset_status is distinct from 'reserved' then
      raise exception 'Yêu cầu hoặc thiết bị không còn ở trạng thái chờ duyệt.';
    end if;
    if p_action = 'approve' then
      update public.borrow_requests set approval_status = 'approved', approved_by = actor_id, approved_at = now()
      where id = p_request_id;
    else
      update public.borrow_requests set approval_status = 'rejected' where id = p_request_id;
    end if;
  end if;

  update public.assets
  set status = case when p_action = 'approve' then 'borrowed' else 'available' end,
      is_available = p_action <> 'approve'
  where id = target_asset_id;
end;
$$;

revoke all on function public.dashboard_submit_asset_requests(uuid[], date, text),
  public.dashboard_transition_asset_request(uuid, text) from public, anon, authenticated;
grant execute on function public.dashboard_submit_asset_requests(uuid[], date, text),
  public.dashboard_transition_asset_request(uuid, text) to authenticated;

notify pgrst, 'reload schema';
