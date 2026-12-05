-- Apply after the web client uses the asset lifecycle RPCs.
set local lock_timeout = '3s';
set local statement_timeout = '10s';

revoke all on table public.asset_categories, public.assets, public.columns,
  public.departments, public.workspace_members, public.workspaces, public.borrow_requests
  from public, anon, authenticated;

alter table public.asset_categories enable row level security;
alter table public.assets enable row level security;
alter table public.columns enable row level security;
alter table public.departments enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspaces enable row level security;

-- These reads support the single organization directory, task defaults and
-- inventory. Account activation and Dev Tools scope come from workflow_actor().
grant select on public.asset_categories, public.columns, public.departments,
  public.workspaces, public.borrow_requests to authenticated;
grant select (id, asset_code, name, category_id, condition, location, status,
  is_available, maintenance_notes, serial_number, created_at) on public.assets to authenticated;
grant insert (asset_code, name, category_id, condition, location, purchase_date,
  purchase_price, serial_number, description, status, workspace_id, added_by)
  on public.assets to authenticated;

create policy dashboard_asset_category_read on public.asset_categories
  for select to authenticated using ((select public.workflow_actor()) is not null);
create policy dashboard_asset_read on public.assets
  for select to authenticated using ((select public.workflow_actor()) is not null);
create policy dashboard_columns_read on public.columns
  for select to authenticated using ((select public.workflow_actor()) is not null);
create policy dashboard_departments_read on public.departments
  for select to authenticated using ((select public.workflow_actor()) is not null);
create policy dashboard_workspaces_read on public.workspaces
  for select to authenticated using ((select public.workflow_actor()) is not null);

create policy dashboard_asset_inventory_insert on public.assets
  for insert to authenticated with check (
    status = 'available' and is_available is true
    and added_by = (select public.workflow_actor())
    and exists (
      select 1 from public.users u where u.id = (select public.workflow_actor()) and u.is_active
        and (lower(trim(u.role)) in ('admin', 'manager', 'leader')
          or lower(trim(u.employment_level)) in ('admin', 'manager', 'leader'))
    )
    and (category_id is null or exists (
      select 1 from public.asset_categories c
      where c.id = category_id and c.workspace_id = assets.workspace_id
    ))
  );

-- Workspace memberships have no browser caller. Stock mutations go through
-- the transactional RPCs, so the read policies for borrow history are enough.
drop policy if exists dashboard_borrow_insert on public.borrow_requests;
drop policy if exists dashboard_borrow_update on public.borrow_requests;

notify pgrst, 'reload schema';
