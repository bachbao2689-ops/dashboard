import { handleProductionAuth, productionActor } from './production-auth.mjs';
import { readStagingWork } from './staging-work-reads.mjs';
import { readWorkflow } from './workflow-read.mjs';

const allowed = id => [1, 2].includes(id);
const prefix = '90000000-0000-4000-8000-0000000000';
const json = (body, status = 200, extra = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', ...extra },
});

async function projectHistory(db, actor, resource, filter) {
  const tracks = await readWorkflow(db, actor);
  if (resource === 'project_comments') {
    const projects = new Set(tracks.filter(track => track.entity_type === 'project').map(track => track.entity_id));
    const { results } = await db.prepare(`
      SELECT c.*, u.name AS author_name FROM project_comments c LEFT JOIN users u ON u.id=c.author_id
      WHERE substr(c.id,1,34)=? AND (?2 IS NULL OR 'eq.' || c.project_id=?2) ORDER BY c.created_at, c.id
    `).bind(prefix, filter.get('project_id')).all();
    return results.filter(row => projects.has(row.project_id)).map(({ author_name, ...row }) => ({
      ...row, author: author_name ? { name: author_name, avatar_url: null } : null,
    }));
  }
  const scope = new Set(tracks.map(track => track.entity_type + ':' + track.entity_id));
  for (const entity of ['project', 'campaign']) {
    const rows = await readStagingWork(db, actor, entity + '_subtasks', new URLSearchParams(), allowed);
    for (const row of rows) scope.add(entity + '_subtask:' + row.id);
  }
  const { results } = await db.prepare(`
    SELECT l.id,l.entity_type,l.entity_id,l.action,l.metadata,l.created_at,u.name AS author_name
    FROM activity_log l LEFT JOIN users u ON u.id=l.user_id WHERE substr(l.id,1,34)=?
    AND (?2 IS NULL OR 'eq.' || l.entity_type=?2)
    AND (?3 IS NULL OR 'eq.' || l.action=?3)
    ORDER BY l.created_at DESC,l.id DESC
  `).bind(prefix, filter.get('entity_type')?.startsWith('eq.') ? filter.get('entity_type') : null,
    filter.get('action')?.startsWith('eq.') ? filter.get('action') : null).all();
  const entity = filter.get('entity_id');
  const ids = entity?.startsWith('in.(') ? new Set(entity.slice(4,-1).split(',')) : null;
  return results.filter(row => scope.has(row.entity_type + ':' + row.entity_id) &&
    (!entity || (ids ? ids.has(row.entity_id) : entity === 'eq.' + row.entity_id)))
    .map(({ author_name, ...row }) => ({
      ...row, metadata: JSON.parse(row.metadata ?? '{}'),
      user: author_name ? { name: author_name, avatar_url: null } : null,
    }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.origin !== 'http://127.0.0.1:8790') return new Response('Local preview only', { status: 404 });
    if (url.pathname.startsWith('/api/auth/')) {
      return handleProductionAuth(request, { ...env, AUTH_LIMITER: { limit: async () => ({ success: true }) } });
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const actor = await productionActor(request, env);
    if (!allowed(actor?.id)) return json({ message: 'Cần đăng nhập.' }, 401);
    const db = env.PRODUCTION_DB;
    const resource = url.pathname.replace(/^\/api\/data\//, '');
    if (request.method === 'POST' && resource === 'rpc/workflow_hub_index') return json(await readWorkflow(db, actor));
    if (request.method === 'POST' && resource === 'rpc/workflow_root') {
      const input = await request.json().catch(() => null);
      return json((await readWorkflow(db, actor)).some(track => track.entity_type === input?.k && track.entity_id === input?.e && track.root));
    }
    if (resource === 'users' && request.method === 'PATCH') return new Response(null, { status: 204 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ message: 'Bản thử chỉ đọc dữ liệu nghiệp vụ.' }, 501);
    const filter = url.searchParams;
    let rows = null;
    if (resource === 'users') {
      if (filter.get('is_active') === 'eq.true') {
        rows = (await db.prepare('SELECT id,name,role,employment_level,department_id FROM users WHERE id IN (1,2) AND is_active=1').all()).results;
      } else {
        const profile = await db.prepare('SELECT email, avatar_url FROM users WHERE id=?').bind(actor.id).first();
        rows = filter.get('auth_id') === 'eq.' + actor.auth_id ? [{ ...actor, ...profile }] : [];
      }
    } else if (resource === 'departments' || resource === 'notifications') {
      rows = [];
    } else if (resource === 'project_comments' || resource === 'activity_log') {
      rows = await projectHistory(db, actor, resource, filter);
    } else {
      rows = await readStagingWork(db, actor, resource, filter, allowed);
    }
    if (!rows) return json({ message: 'Bản thử chưa hỗ trợ API này.' }, 501);
    if (request.method === 'HEAD') {
      return new Response(null, { headers: { 'Cache-Control': 'no-store', 'Content-Range': '*/' + rows.length } });
    }
    return json(rows);
  },
};
