import { sessionDigest } from './production-auth.mjs';
import { isAdmin } from './production-role-scope.mjs';

const PREVIEW_TTL_SECONDS = 30 * 60;
const nowSec = () => Math.floor(Date.now() / 1000);

async function loadStaffProfile(db, userId) {
  const row = await db.prepare(`
    SELECT u.id, u.auth_id, u.email, u.name, u.avatar_url, u.role, u.department_id,
           u.employment_level, u.job_title, u.is_active,
           (SELECT d.name FROM departments d WHERE d.id = u.department_id) AS department_name
      FROM users u
     WHERE u.id = ?1 AND u.is_active = 1
  `).bind(userId).first();
  if (!row) return null;
  return {
    ...row,
    role: row.role?.trim().toLowerCase(),
    employment_level: row.employment_level?.trim() ?? null,
    is_active: true,
  };
}

export async function resolveEffectiveActor(request, env, realActor) {
  if (!realActor || !isAdmin(realActor)) return realActor;
  const reqUrl = new URL(request.url);
  const isLocal = env.LOCAL_DEV === '1' && (reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1');
  const token = await sessionDigest(request, isLocal);
  if (!token) return realActor;
  try {
    const row = await env.PRODUCTION_DB.prepare(
      'SELECT admin_user_id, target_user_id, expires_at FROM dashboard_admin_preview_sessions WHERE token_digest = ?1'
    ).bind(token).first();
    if (!row) return realActor;
    if (row.admin_user_id !== realActor.id || row.expires_at <= nowSec()) {
      await env.PRODUCTION_DB.prepare('DELETE FROM dashboard_admin_preview_sessions WHERE token_digest = ?1').bind(token).run();
      return realActor;
    }
    const target = await loadStaffProfile(env.PRODUCTION_DB, row.target_user_id);
    if (!target) {
      await env.PRODUCTION_DB.prepare('DELETE FROM dashboard_admin_preview_sessions WHERE token_digest = ?1').bind(token).run();
      return realActor;
    }
    return target;
  } catch {
    return realActor;
  }
}

export async function handleAdminPreviewRpc(request, env, realActor, url) {
  if (request.method !== 'POST') return null;
  const path = url.pathname;
  if (!['/api/data/rpc/admin_preview_status', '/api/data/rpc/admin_preview_start', '/api/data/rpc/admin_preview_stop'].includes(path)) {
    return null;
  }
  if (request.headers.get('Origin') !== url.origin) return { error: 'Yêu cầu không hợp lệ.', status: 403 };
  const reqUrl = new URL(request.url);
  const isLocal = env.LOCAL_DEV === '1' && (reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1');
  const token = await sessionDigest(request, isLocal);
  if (!token) return { error: 'Cần đăng nhập.', status: 401 };
  const db = env.PRODUCTION_DB;

  if (path === '/api/data/rpc/admin_preview_status') {
    try {
      const row = await db.prepare(
        'SELECT admin_user_id, target_user_id, started_at, expires_at FROM dashboard_admin_preview_sessions WHERE token_digest = ?1'
      ).bind(token).first();
      if (!row) return { data: { active: false } };
      if (!isAdmin(realActor) || row.admin_user_id !== realActor.id || row.expires_at <= nowSec()) {
        await db.prepare('DELETE FROM dashboard_admin_preview_sessions WHERE token_digest = ?1').bind(token).run();
        return { data: { active: false, requires_reset: true } };
      }
      const target = await loadStaffProfile(db, row.target_user_id);
      if (!target) {
        await db.prepare('DELETE FROM dashboard_admin_preview_sessions WHERE token_digest = ?1').bind(token).run();
        return { data: { active: false, requires_reset: true } };
      }
      return {
        data: {
          active: true,
          actor: target,
          started_at: row.started_at,
          expires_at: new Date(row.expires_at * 1000).toISOString(),
        },
      };
    } catch {
      return { data: { active: false } };
    }
  }

  if (path === '/api/data/rpc/admin_preview_stop') {
    try {
      await db.prepare('DELETE FROM dashboard_admin_preview_sessions WHERE token_digest = ?1').bind(token).run();
    } catch {}
    return { data: { active: false } };
  }

  // admin_preview_start
  if (!isAdmin(realActor)) {
    return { error: 'Chỉ Admin đăng nhập thật được bật chế độ thử cấp bậc.', status: 403, code: '42501' };
  }
  const body = await request.json().catch(() => null);
  const targetId = Number(body?.p_actor);
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    return { error: 'Chọn tài khoản đang hoạt động.', status: 400 };
  }
  const target = await loadStaffProfile(db, targetId);
  if (!target) {
    return { error: 'Không tìm thấy tài khoản đang hoạt động.', status: 404 };
  }
  const startedAt = new Date().toISOString();
  const expiresAtSec = nowSec() + PREVIEW_TTL_SECONDS;
  await db.prepare(`
    INSERT INTO dashboard_admin_preview_sessions (token_digest, admin_user_id, target_user_id, started_at, expires_at)
    VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (token_digest) DO UPDATE SET
      admin_user_id = excluded.admin_user_id,
      target_user_id = excluded.target_user_id,
      started_at = excluded.started_at,
      expires_at = excluded.expires_at
  `).bind(token, realActor.id, targetId, startedAt, expiresAtSec).run();

  return {
    data: {
      active: true,
      actor: target,
      started_at: startedAt,
      expires_at: new Date(expiresAtSec * 1000).toISOString(),
    },
  };
}
