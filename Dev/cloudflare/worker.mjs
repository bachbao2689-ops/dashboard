import { getActor, login, logout, session } from './session.mjs';
import { readWorkflow } from './workflow-read.mjs';
import { approvePhase } from './phase-approval.mjs';
import { readStagingWork } from './staging-work-reads.mjs';
import { readStagingPersonal, readStagingPersonalRpc } from './staging-personal-reads.mjs';

const fixturePhase = /^90000000-0000-4000-8000-0000000000[0-9a-f]{2}$/i;
const fixtureUser = id => Number.isSafeInteger(id) && id >= -9099 && id <= -9001;

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

function failure(message, status) {
  return json({ error: message, message }, status);
}

function allowedOrigin(request, url) {
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  return origin === url.origin || (origin === null && (site === null || site === 'same-origin'));
}

async function readData(request, url, db, actor) {
  const filter = url.searchParams;
  if (url.pathname === '/api/data/users') {
    if (request.method === 'PATCH' && filter.get('id') === `eq.${actor.id}`) {
      const body = await request.json();
      if (Object.keys(body ?? {}).length !== 1 || typeof body?.last_sign_in_at !== 'string') {
        return failure('Unsupported profile update', 400);
      }
      await db.prepare("UPDATE users SET last_sign_in_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
        .bind(actor.id).run();
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }
    if (request.method === 'GET' && filter.get('auth_id') === `eq.${actor.auth_id}`) {
      const row = await db.prepare(`SELECT email, avatar_url, job_title FROM users WHERE id = ?`)
        .bind(actor.id).first();
      return json([{ ...actor, ...row }]);
    }
    if (request.method === 'GET' && filter.get('is_active') === 'eq.true') {
      const { results } = await db.prepare(`
        SELECT id, name, role, employment_level, job_title, department_id, is_active
        FROM users WHERE id BETWEEN -9099 AND -9001 AND is_active = 1 ORDER BY name, id
      `).all();
      return json(results.map(person => ({ ...person, is_active: true })));
    }
  }
  if (url.pathname === '/api/data/departments' && request.method === 'GET') {
    const filterId = filter.get('id');
    const { results } = await db.prepare(`
      SELECT id, name FROM departments WHERE id GLOB '90000000-0000-4000-8000-0000000000*'
        AND (?1 IS NULL OR 'eq.' || id = ?1) ORDER BY name, id
    `).bind(filterId).all();
    return json(results);
  }
  if (url.pathname === '/api/data/activity_log' && request.method === 'GET') {
    const tracks = await readWorkflow(db, actor);
    if (tracks.length === 0) return json([]);
    const visible = new Set(tracks.map(track => `${track.entity_type}:${track.entity_id}`));
    const { results } = await db.prepare(`
      SELECT entity_type, entity_id, action, metadata, created_at FROM activity_log
      WHERE entity_id GLOB '90000000-0000-4000-8000-0000000000*'
        AND action IN ('creation_details', 'phase_permission_updated')
      ORDER BY created_at, id
    `).all();
    return json(results.filter(row => visible.has(`${row.entity_type}:${row.entity_id}`)).map(row => ({
      entity_type: row.entity_type, entity_id: row.entity_id, action: row.action, created_at: row.created_at,
      metadata: { allow_phase_creation: JSON.parse(row.metadata ?? '{}')?.allow_phase_creation },
    })));
  }
  if (request.method === 'GET') {
    const resource = url.pathname.slice('/api/data/'.length);
    const work = await readStagingWork(db, actor, resource, filter);
    const rows = work ?? await readStagingPersonal(db, actor, resource, filter);
    if (Array.isArray(rows)) {
      if (request.headers.get('Accept') === 'application/vnd.pgrst.object+json') {
        return rows.length === 1 ? json(rows[0]) : json({
          code: 'PGRST116', message: 'Expected a single row', details: null, hint: null,
        }, 406);
      }
      return json(rows);
    }
  }
  return failure('Endpoint unavailable in the D1 trial', 501);
}

async function phaseApproval(request, db, actor, rpc = false) {
  const payload = await request.json().catch(() => null);
  const phase = rpc ? payload?.p_phase : payload?.phaseId;
  const version = rpc ? payload?.p_expected : payload?.expectedVersion;
  if (typeof phase !== 'string' || !fixturePhase.test(phase)) return failure('Invalid trial phase', 400);
  try {
    const approved = await approvePhase(db, actor.id, phase, version);
    return json(rpc ? approved.phaseId : approved);
  } catch (error) {
    if (error.status) return failure(error.message, error.status);
    throw error;
  }
}

async function handleRpc(request, db, actor, name) {
  if (request.method !== 'POST') return failure('Method not allowed', 405);
  if (name === 'workflow_hub_index') return json(await readWorkflow(db, actor));
  if (name === 'workflow_advance_phase') return phaseApproval(request, db, actor, true);
  if (name === 'dashboard_push_public_config') return json({ enabled: false, publicKey: '', origins: [] });
  if (name === 'admin_preview_status') return json({ active: false });
  const args = await request.json().catch(() => null);
  const result = await readStagingPersonalRpc(db, actor, name, args);
  if (result !== undefined) return json(result);
  return failure('Endpoint unavailable in the D1 trial', 501);
}

async function handle(request, env) {
  const url = new URL(request.url);
  switch (url.pathname) {
    case '/health':
      return json({ ok: true, environment: 'cloudflare-staging', ui: env.STAGING_UI === 'full' ? 'full' : 'workflow' });
    case '/health/db':
      return json({ ok: (await env.DB.prepare('SELECT 1 ok').first())?.ok === 1 });
    case '/api/auth/login':
      return login(request, env);
    case '/api/auth/session':
      return session(request, env);
    case '/api/auth/logout':
      return logout(request, env);
  }

  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  if (!['GET', 'HEAD'].includes(request.method) && !allowedOrigin(request, url)) {
    return failure('Forbidden origin', 403);
  }

  const actor = await getActor(request, env);
  if (!actor || !fixtureUser(actor.id)) return failure('Sign-in required', 401);
  if (url.pathname === '/api/workflow' && request.method === 'GET') {
    return json({ tracks: await readWorkflow(env.DB, actor) });
  }
  if (url.pathname === '/api/workflow/approve' && request.method === 'POST') {
    return phaseApproval(request, env.DB, actor);
  }
  if (url.pathname.startsWith('/api/data/rpc/')) {
    return handleRpc(request, env.DB, actor, url.pathname.slice('/api/data/rpc/'.length));
  }
  if (url.pathname.startsWith('/api/data/')) return readData(request, url, env.DB, actor);
  return failure('Endpoint unavailable in the D1 trial', 501);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      console.error('Trial Worker request failed', request.method, new URL(request.url).pathname, error?.name);
      return failure('D1 request failed', 500);
    }
  },
};
