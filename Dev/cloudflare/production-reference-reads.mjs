import { isGlobalManager } from './production-role-scope.mjs';
import { narrowRows } from './staging-work-reads.mjs';

// Active accounts can read the organization directory and reference tables.
const reads = new Map([
  ['users', `SELECT id,name,avatar_url,role,employment_level,job_title,department_id,is_active
    FROM users WHERE is_active=1`],
  ['departments', 'SELECT id,workspace_id,name,code,head_id,created_at FROM departments'],
  ['columns', 'SELECT id,workspace_id,name,color,position,is_default FROM columns'],
  ['asset_categories', 'SELECT id,workspace_id,name,icon,created_at FROM asset_categories'],
  ['assets', `SELECT a.id,a.asset_code,a.name,a.category_id,a.condition,a.location,a.status,a.is_available,
    a.maintenance_notes,a.serial_number,a.created_at,
    (SELECT json_object('name',c.name,'icon',c.icon) FROM asset_categories c WHERE c.id=a.category_id) AS category
    FROM assets a`],
  ['workspaces', 'SELECT id,name,slug,logo_url,tagline,owner_id,created_at FROM workspaces'],
]);

export async function readProductionReference(request, env, actor, url) {
  if (actor.is_active !== true || isGlobalManager(actor)) return null;
  if (!['GET', 'HEAD'].includes(request.method)) return null;
  const sql = reads.get(url.pathname.slice('/api/data/'.length));
  if (!sql) return null;
  const { results } = await env.PRODUCTION_DB.prepare(sql).all();
  const rows = results.map(row => {
    for (const field of ['is_active', 'is_default', 'is_available']) {
      if (row[field] != null) row[field] = Boolean(row[field]);
    }
    if (typeof row.role === 'string') row.role = row.role.trim().toLowerCase();
    if (typeof row.category === 'string') row.category = JSON.parse(row.category);
    return row;
  });
  const data = narrowRows(rows, url.searchParams);
  if (data === null) return { error: 'Bộ lọc này chưa được hỗ trợ trên D1.', status: 400 };
  return request.method === 'HEAD' ? { count: data.length } : { data };
}
