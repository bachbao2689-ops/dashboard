const host = 'psc-dashboard-main.pscdashboard.workers.dev';
const cookie = '__Host-psc_session';
const lifetime = 8 * 3600;
const iterations = 100_000;
const legacyIterations = 600_000;
const hexToken = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g), byte => Number.parseInt(byte, 16));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const now = () => Math.floor(Date.now() / 1000);
const reply = (body, status = 200, extra = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', ...extra },
});
const actorColumns = 'u.id, u.auth_id, u.email, u.name, u.role, u.employment_level, u.department_id, u.is_active';
const sessions = `SELECT token_digest,user_id,expires_at FROM dashboard_auth_sessions
  UNION ALL SELECT token_digest,user_id,expires_at FROM dashboard_auth_google_sessions`;
const eligible = "(a.source_email_verified = 1 OR EXISTS (SELECT 1 FROM dashboard_auth_local_profiles local WHERE local.user_id=a.user_id)) AND a.provisioning_status <> 'blocked' AND u.is_active = 1 AND u.auth_id = a.source_subject";

async function derive(password, salt, rounds = iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, key, 256);
}

function actor(row) {
  const { id, auth_id, email, name, role, employment_level, department_id } = row;
  return {
    id, auth_id, email, name, role: role?.trim().toLowerCase(),
    employment_level: employment_level?.trim(), department_id, is_active: true,
  };
}

export async function sessionDigest(request, isLocal = false) {
  const name = isLocal ? 'psc_local_session' : cookie;
  const value = request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1);
  return value && hexToken.test(value) ? digest(value) : null;
}

function setCookie(value, age, isLocal = false) {
  return isLocal
    ? `psc_local_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}`
    : `${cookie}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
}

export async function productionActor(request, env) {
  const url = new URL(request.url);
  const isLocal = env.LOCAL_DEV === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  const token = await sessionDigest(request, isLocal);
  if (!token) return null;
  const row = await env.PRODUCTION_DB.prepare(`
    SELECT ${actorColumns} FROM (${sessions}) s
    JOIN dashboard_auth_accounts a ON a.user_id = s.user_id
    JOIN users u ON u.id = a.user_id
    WHERE s.token_digest = ? AND s.expires_at > ? AND ${eligible}
  `).bind(token, now()).first();
  return row ? actor(row) : null;
}

async function passwordVerifier(password) {
  const salt = random();
  return 'v2:' + salt + ':' + hex(await derive(password, unhex(salt)));
}

async function verifyPassword(password, verifier) {
  const parts = verifier?.split(':') ?? [];
  const legacy = parts.length === 2;
  const pair = legacy ? parts : parts[0] === 'v2' ? parts.slice(1) : [];
  const valid = pair.length === 2 && pair.every(value => hexToken.test(value));
  const actual = await derive(password, unhex(valid ? pair[0] : '0'.repeat(64)), legacy ? legacyIterations : iterations);
  const expected = unhex(valid ? pair[1] : '0'.repeat(64));
  return crypto.subtle.timingSafeEqual(actual, expected) && valid;
}

async function enroll(db, input) {
  if (typeof input.token !== 'string' || !hexToken.test(input.token) ||
      typeof input.password !== 'string' || input.password.length < 12 || input.password.length > 128) {
    return reply({ error: 'Liên kết hoặc mật khẩu chưa hợp lệ.' }, 400);
  }
  const token = await digest(input.token);
  const account = await db.prepare(`
    SELECT e.user_id FROM dashboard_auth_enrollments e
    JOIN dashboard_auth_accounts a ON a.user_id = e.user_id
    JOIN users u ON u.id = a.user_id
    WHERE e.token_digest = ? AND e.expires_at > ? AND ${eligible}
  `).bind(token, now()).first();
  if (!account) return reply({ error: 'Liên kết hết hạn hoặc đã được dùng.' }, 400);
  const verifier = await passwordVerifier(input.password);
  const timestamp = now();
  const [claimed] = await db.batch([
    db.prepare(`INSERT INTO dashboard_auth_passwords (user_id, password_verifier, updated_at)
      SELECT e.user_id, ?, ? FROM dashboard_auth_enrollments e
      JOIN dashboard_auth_accounts a ON a.user_id = e.user_id JOIN users u ON u.id = a.user_id
      WHERE e.token_digest = ? AND e.expires_at > ? AND e.user_id = ? AND ${eligible}
      ON CONFLICT(user_id) DO UPDATE SET password_verifier=excluded.password_verifier, updated_at=excluded.updated_at`)
      .bind(verifier, timestamp, token, timestamp, account.user_id),
    db.prepare(`DELETE FROM dashboard_auth_sessions WHERE user_id = ?
      AND EXISTS (SELECT 1 FROM dashboard_auth_passwords WHERE user_id = ? AND password_verifier = ?)`)
      .bind(account.user_id, account.user_id, verifier),
    db.prepare(`DELETE FROM dashboard_auth_google_sessions WHERE user_id = ?
      AND EXISTS (SELECT 1 FROM dashboard_auth_passwords WHERE user_id = ? AND password_verifier = ?)`)
      .bind(account.user_id, account.user_id, verifier),
    db.prepare('DELETE FROM dashboard_auth_enrollments WHERE token_digest = ?').bind(token),
  ]);
  return claimed.meta.changes === 1 ? reply({ ok: true }) : reply({ error: 'Liên kết hết hạn hoặc đã được dùng.' }, 400);
}

async function login(request, db, input, isLocal = false) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || typeof input.password !== 'string' || input.password.length > 128) {
    return reply({ error: 'Email hoặc mật khẩu chưa đúng.' }, 401);
  }
  const row = await db.prepare(`
    SELECT ${actorColumns}, p.password_verifier FROM dashboard_auth_passwords p
    JOIN dashboard_auth_accounts a ON a.user_id = p.user_id
    JOIN users u ON u.id = a.user_id WHERE lower(trim(u.email)) = ? AND ${eligible} LIMIT 2
  `).bind(email).all();
  const account = row.results.length === 1 ? row.results[0] : null;
  if (!(await verifyPassword(input.password, account?.password_verifier))) {
    return reply({ error: 'Email hoặc mật khẩu chưa đúng.' }, 401);
  }
  const token = random();
  const [hashed, previous] = await Promise.all([digest(token), sessionDigest(request, isLocal)]);
  const timestamp = now();
  const [created] = await db.batch([
    db.prepare(`INSERT INTO dashboard_auth_sessions SELECT ?, p.user_id, ?
      FROM dashboard_auth_passwords p JOIN dashboard_auth_accounts a ON a.user_id = p.user_id
      JOIN users u ON u.id = a.user_id WHERE p.user_id = ? AND p.password_verifier = ? AND ${eligible}`)
      .bind(hashed, timestamp + lifetime, account.id, account.password_verifier),
    db.prepare('DELETE FROM dashboard_auth_sessions WHERE expires_at <= ? OR token_digest = ?').bind(timestamp, previous),
  ]);
  return created.meta.changes === 1
    ? reply({ actor: actor(account) }, 200, { 'Set-Cookie': setCookie(token, lifetime, isLocal) })
    : reply({ error: 'Email hoặc mật khẩu chưa đúng.' }, 401);
}

export async function handleProductionAuth(request, env) {
  const url = new URL(request.url);
  const isLocal = env.LOCAL_DEV === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  const localPreview = isLocal || (env.AUTH_LOCAL_PREVIEW === 'true' && url.origin === 'http://127.0.0.1:8790');
  if ((!localPreview && url.origin !== 'https://' + host) || !env.PRODUCTION_DB || !env.AUTH_LIMITER) return reply({ error: 'Auth chưa được bật.' }, 503);
  const path = url.pathname;
  if (!['/api/auth/session', '/api/auth/logout', '/api/auth/enroll', '/api/auth/login'].includes(path)) {
    return reply({ error: 'Không tìm thấy.' }, 404);
  }
  if (path === '/api/auth/session' && request.method === 'GET') {
    const profile = await productionActor(request, env);
    return profile ? reply({ actor: profile }) : reply({ error: 'Cần đăng nhập.' }, 401);
  }
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return reply({ error: 'Yêu cầu không hợp lệ.' }, 403);
  if (path === '/api/auth/logout') {
    const token = await sessionDigest(request, isLocal);
    if (token) await env.PRODUCTION_DB.batch([
      env.PRODUCTION_DB.prepare('DELETE FROM dashboard_auth_sessions WHERE token_digest = ?').bind(token),
      env.PRODUCTION_DB.prepare('DELETE FROM dashboard_auth_google_sessions WHERE token_digest = ?').bind(token),
    ]);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'Set-Cookie': setCookie('', 0, isLocal) } });
  }
  if (path === '/api/auth/session') return reply({ error: 'Yêu cầu không hợp lệ.' }, 405);
  const key = localPreview ? 'loopback' : request.headers.get('CF-Connecting-IP');
  if (!key || !(await env.AUTH_LIMITER.limit({ key })).success) return reply({ error: 'Vui lòng thử lại sau.' }, 429);
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: 'Yêu cầu không hợp lệ.' }, 400);
  let size = 0;
  let raw = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return reply({ error: 'Yêu cầu quá lớn.' }, 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  try { raw = JSON.parse(raw + decoder.decode()); } catch { return reply({ error: 'Yêu cầu không hợp lệ.' }, 400); }
  if (!raw || typeof raw !== 'object') return reply({ error: 'Yêu cầu không hợp lệ.' }, 400);
  return path === '/api/auth/enroll' ? enroll(env.PRODUCTION_DB, raw) : login(request, env.PRODUCTION_DB, raw, isLocal);
}

export async function createGoogleSession(request, db, email, subject, isLocal = false) {
  const value = random();
  const [hashed, previous] = await Promise.all([digest(value), sessionDigest(request, isLocal)]);
  const timestamp = now();
  const [_, created] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO dashboard_auth_google (user_id,google_subject,linked_at)
      SELECT min(u.id),?,? FROM dashboard_auth_accounts a JOIN users u ON u.id=a.user_id
      WHERE lower(trim(u.email))=? AND a.source_email_verified=1 AND ${eligible} HAVING count(*)=1`).bind(subject,timestamp,email),
    db.prepare(`INSERT INTO dashboard_auth_google_sessions
      SELECT ?,g.user_id,? FROM dashboard_auth_google g
      JOIN dashboard_auth_accounts a ON a.user_id=g.user_id JOIN users u ON u.id=a.user_id
      WHERE g.google_subject=? AND lower(trim(u.email))=? AND ${eligible}`)
      .bind(hashed,timestamp+lifetime,subject,email),
    db.prepare(`UPDATE users SET last_sign_in_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(
      SELECT user_id FROM dashboard_auth_google_sessions WHERE token_digest=?)`).bind(hashed),
    db.prepare(`DELETE FROM dashboard_auth_google_sessions WHERE expires_at<=?
      OR (token_digest=? AND EXISTS (SELECT 1 FROM dashboard_auth_google_sessions WHERE token_digest=?))`)
      .bind(timestamp,previous,hashed),
    db.prepare(`DELETE FROM dashboard_auth_sessions WHERE token_digest=?
      AND EXISTS (SELECT 1 FROM dashboard_auth_google_sessions WHERE token_digest=?)`).bind(previous,hashed),
  ]);
  return created.meta.changes === 1 ? setCookie(value, lifetime, isLocal) : null;
}
