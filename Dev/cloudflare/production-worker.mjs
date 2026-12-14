import { memberAdmin } from './production-member-admin.mjs';
import { googleSignIn, googleSignInConfigured } from './production-google.mjs';
import { handleProductionAuth, productionActor } from './production-auth.mjs';
import { handleAdminPreviewRpc, resolveEffectiveActor } from './production-admin-preview.mjs';
import { readProductionPersonal } from './production-personal-reads.mjs';
import { readProductionReference } from './production-reference-reads.mjs';
import { readProductionBusiness } from './production-reads.mjs';
import { invalidateActorWorkScope } from './production-work-scope.mjs';
import { handleProductionChatWrites } from './production-chat-writes.mjs';
import { handleProductionRpcs } from './production-rpcs.mjs';
import { handleProductionWrites } from './production-writes.mjs';
import { sendWebPushToUsers } from './production-push-sender.mjs';
import { notifyForMutation } from './production-notifications.mjs';

const json = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

function respondPostgrest(request, result) {
  if (result.error) {
    return json({ message: result.error, ...(result.code ? { code: result.code } : {}) }, result.status || 400);
  }
  if (result.count !== undefined) {
    return new Response(null, { headers: { 'Cache-Control': 'no-store', 'Content-Range': '*/' + result.count } });
  }
  const accept = request.headers.get('Accept') || '';
  const wantsObject = accept.includes('application/vnd.pgrst.object+json');
  const status = result.status || 200;
  if (wantsObject && Array.isArray(result.data)) {
    if (result.data.length === 1) return json(result.data[0], status);
    return json(
      { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
      406
    );
  }
  return json(result.data, status);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isLocal = env.LOCAL_DEV === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (!isLocal && url.origin !== 'https://psc-dashboard-main.pscdashboard.workers.dev') return json({ error: 'Không tìm thấy.' }, 404);
    if (url.pathname === '/health') return json({ ok: true, environment: 'cloudflare-main', businessApi: 'scoped-read-write' });
    if (url.pathname === '/health/db') {
      const result = await env.PRODUCTION_DB.prepare('SELECT 1 AS ok FROM dashboard_auth_accounts LIMIT 1').first();
      return json({ ok: result?.ok === 1 }, result?.ok === 1 ? 200 : 503);
    }
    if (url.pathname === '/staff-activation') {
      return new Response(null, { status: 302, headers: { Location: '/members', 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/api/admin/enrollments') return json({ message: 'Không tìm thấy.' }, 404);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (url.pathname === '/api/auth/google/status' && request.method === 'GET') {
        return json({ enabled: googleSignInConfigured(env) });
      }
      if (url.pathname === '/api/auth/google/start' || url.pathname === '/api/auth/google/callback') return await googleSignIn(request, env, url);
      if (url.pathname.startsWith('/api/auth/')) return await handleProductionAuth(request, env);
      const realActor = await productionActor(request, env);
      if (!realActor) return json({ message: 'Cần đăng nhập.' }, 401);

      if (url.pathname === '/api/data/epoch' && request.method === 'GET') {
        const epRow = await env.PRODUCTION_DB.prepare('SELECT epoch FROM scope_epoch WHERE id = 1').first().catch(() => null);
        return json({ epoch: Number(epRow?.epoch ?? 1) });
      }

      const previewRpc = await handleAdminPreviewRpc(request, env, realActor, url);
      if (previewRpc) return respondPostgrest(request, previewRpc);

      if (url.pathname === '/api/data/users' && request.method === 'PATCH' &&
          url.searchParams.get('id') === 'eq.' + realActor.id) {
        if (request.headers.get('Origin') !== url.origin) return json({ message: 'Yêu cầu không hợp lệ.' }, 403);
        const body = await request.json().catch(() => null);
        if (!body || Object.keys(body).length !== 1 || typeof body.last_sign_in_at !== 'string') {
          return json({ message: 'Cập nhật không hợp lệ.' }, 400);
        }
        await env.PRODUCTION_DB.prepare(
          "UPDATE users SET last_sign_in_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id=? AND is_active=1"
        ).bind(realActor.id).run();
        return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
      }
      if (url.pathname === '/api/data/users' && url.searchParams.get('auth_id') === 'eq.' + realActor.auth_id) {
        const db = env.PRODUCTION_DB;
        if (request.method === 'PATCH') {
          if (request.headers.get('Origin') !== url.origin) return json({ message: 'Yêu cầu không hợp lệ.' }, 403);
          const body = await request.json().catch(() => null);
          const name = typeof body?.name === 'string' ? body.name.trim() : '';
          if (!name || name.length > 200 || Object.keys(body).some(key => key !== 'name' && key !== 'initials')) {
            return json({ message: 'Tên hồ sơ không hợp lệ.' }, 400);
          }
          const initials = name.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase().slice(0, 4);
          const profile = await db.prepare(`UPDATE users SET name=?,initials=? WHERE id=? AND auth_id=? AND is_active=1
            RETURNING id,auth_id,email,name,avatar_url,role,department_id,employment_level,job_title,is_active,
              (SELECT d.name FROM departments d WHERE d.id=users.department_id) AS department_name`)
            .bind(name, initials, realActor.id, realActor.auth_id).first();
          return respondPostgrest(request, { data: profile ? [{ ...profile, is_active: true }] : [] });
        }
        if (request.method === 'GET') {
          const profile = await db.prepare(`SELECT u.email,u.avatar_url,u.job_title,d.name AS department_name
            FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.id=? AND u.is_active=1`)
            .bind(realActor.id).first();
          return respondPostgrest(request, { data: profile ? [{ ...realActor, ...profile }] : [] });
        }
      }

      const resolvedActor = await resolveEffectiveActor(request, env, realActor);
      const actor = resolvedActor ? { ...resolvedActor, _verifiedByWorker: true } : resolvedActor;
      const memberAction = await memberAdmin(request, env.PRODUCTION_DB, actor, url);
      if (memberAction) return memberAction;

      if (url.pathname === '/api/push/test' && request.method === 'POST') {
        if (request.headers.get('Origin') !== url.origin) return json({ message: 'Yêu cầu không hợp lệ.' }, 403);
        const result = await sendWebPushToUsers(env.PRODUCTION_DB, [actor.id], {
          title: '[Hệ thống] Phuc Sinh Consumers',
          body: 'Thiết bị đã kết nối thông báo thành công. Bấm để mở Dashboard.',
          url: '/home',
          tag: 'push-test-' + Date.now(),
        });
        return json({ queued: result.sent > 0, ...result });
      }

      if (url.pathname.startsWith('/api/data/')) {
        const readResult = await readProductionPersonal(request, env, actor, url)
          ?? await readProductionReference(request, env, actor, url)
          ?? await readProductionBusiness(request, env, actor, url);
        if (readResult) return respondPostgrest(request, readResult);

        const shouldNotify = ['POST', 'PATCH'].includes(request.method) && !url.pathname.endsWith('/rpc/workflow_task_comment_counts') && !url.pathname.endsWith('/rpc/dashboard_push_public_config');
        const clonedForNotify = shouldNotify ? request.clone() : null;
        const writeResult = await handleProductionChatWrites(request, env, actor, url)
          ?? await handleProductionRpcs(request, env, actor, url)
          ?? await handleProductionWrites(request, env, actor, url);
        if (writeResult) {
          const nonScopePaths = new Set([
            '/api/data/rpc/workflow_task_comment_counts',
            '/api/data/rpc/dashboard_push_public_config',
            '/api/data/rpc/dashboard_set_ui_preference',
            '/api/data/rpc/mark_notifications_read',
            '/api/data/user_preferences',
            '/api/data/notifications',
            '/api/data/push_subscriptions',
            '/api/data/assets',
            '/api/data/borrow_requests',
          ]);
          const isChatPath = url.pathname.startsWith('/api/data/chat_') || url.pathname.startsWith('/api/data/rpc/chat_');
          if (!writeResult.error && !nonScopePaths.has(url.pathname) && !isChatPath) {
            invalidateActorWorkScope(null, env.PRODUCTION_DB);
          }
          if (!writeResult.error && clonedForNotify) {
            const job = clonedForNotify.json().catch(() => null).then(reqBody =>
              notifyForMutation(env.PRODUCTION_DB, actor, {
                method: request.method,
                pathname: url.pathname,
                reqBody,
                writeData: writeResult.data,
              })
            ).catch(() => {});
            ctx?.waitUntil?.(job);
          }
          return respondPostgrest(request, writeResult);
        }
      }
      return json({ message: 'API nghiệp vụ đang được chuyển sang D1.' }, 503);
    } catch (error) {
      console.error('Dashboard Main request failed', error?.name, error?.message);
      return json({ message: 'Dashboard chưa xử lý được yêu cầu.' }, 503);
    }
  },
};
