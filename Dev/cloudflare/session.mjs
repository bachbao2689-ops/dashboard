const STAGING_HOST = 'psc-dashboard-staging.bachbao2689.workers.dev';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const COOKIE_NAME = 'psc_staging_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const MAX_LOGIN_BODY_BYTES = 4096;
const FIXTURE_EMAIL = /^[^@\s]+@dashboard-fixture\.invalid$/;
const HEX_TOKEN = /^[0-9a-f]{64}$/;
// Fixed-format credentials for generated staging fixtures only.
const PBKDF2_ITERATIONS = 100_000;
const DUMMY_SALT = new Uint8Array(16);
const DUMMY_HASH = new Uint8Array(32);
const encoder = new TextEncoder();
const ACTOR_COLUMNS = 'u.id, u.auth_id, u.name, u.role, u.employment_level, u.department_id, u.is_active';

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function stagingAuthEnabled(request, env) {
  const { hostname, protocol } = new URL(request.url);
  return env.STAGING_AUTH_ENABLED === 'true' &&
    (LOOPBACK_HOSTS.has(hostname) || (hostname === STAGING_HOST && protocol === 'https:'));
}

function allowsWriteOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin !== null) return origin === new URL(request.url).origin;
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  return fetchSite === null || fetchSite === 'same-origin';
}

function checkEndpoint(request, env, method) {
  if (!stagingAuthEnabled(request, env)) return json({ error: 'Not found' }, 404);
  if (request.method !== method) return json({ error: 'Method not allowed' }, 405, { Allow: method });
  if (method === 'POST' && !allowsWriteOrigin(request)) return json({ error: 'Forbidden origin' }, 403);
  return null;
}

function cookieName(request) {
  return new URL(request.url).protocol === 'https:' ? '__Host-' + COOKIE_NAME : COOKIE_NAME;
}

function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName(request)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function toHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  return Uint8Array.from(hex.match(/../g), byte => Number.parseInt(byte, 16));
}

function unixSeconds() {
  return Math.floor(Date.now() / 1000);
}

async function digestToken(token) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token))));
}

async function requestSessionHash(request) {
  const key = cookieName(request) + '=';
  const cookie = request.headers.get('Cookie')?.split(';')
    .map(item => item.trim())
    .find(item => item.startsWith(key));
  const token = cookie?.slice(key.length);
  return token && HEX_TOKEN.test(token) ? digestToken(token) : null;
}

async function readLoginBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) {
    return null;
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let content = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_LOGIN_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      content += decoder.decode(value, { stream: true });
    }
    return JSON.parse(content + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function matchesPassword(password, credential) {
  const salt = credential ? fromHex(credential.password_salt) : DUMMY_SALT;
  const expected = credential ? fromHex(credential.password_hash) : DUMMY_HASH;
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const actual = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return crypto.subtle.timingSafeEqual(actual, expected);
}

function actorProfile(row) {
  const { id, auth_id, name, role, employment_level, department_id } = row;
  return { id, auth_id, name, role, employment_level, department_id, is_active: true };
}

export async function getActor(request, env) {
  if (!stagingAuthEnabled(request, env)) return null;

  const tokenHash = await requestSessionHash(request);
  if (!tokenHash) return null;

  const row = await env.DB.prepare(`
    select ${ACTOR_COLUMNS}
      from staging_sessions s
      join staging_credentials c on c.user_id = s.user_id
      join users u on u.id = c.user_id
     where s.token_hash = ? and s.expires_at > ? and u.is_active = 1
       and u.auth_id is not null and u.auth_id <> ''
  `).bind(tokenHash, unixSeconds()).first();
  return row ? actorProfile(row) : null;
}

export async function login(request, env) {
  const rejection = checkEndpoint(request, env, 'POST');
  if (rejection) return rejection;

  const input = await readLoginBody(request);
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = input?.password;
  if (email.length > 254 || typeof password !== 'string' || password.length === 0 || password.length > 1024) {
    return json({ error: 'Invalid email or password' }, 401);
  }

  const credential = FIXTURE_EMAIL.test(email) ? await env.DB.prepare(`
    select ${ACTOR_COLUMNS}, c.password_salt, c.password_hash
      from staging_credentials c
      join users u on u.id = c.user_id
     where c.email = ? and u.is_active = 1
       and u.auth_id is not null and u.auth_id <> ''
  `).bind(email).first() : null;
  if (!await matchesPassword(password, credential) || !credential) {
    return json({ error: 'Invalid email or password' }, 401);
  }

  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const now = unixSeconds();
  const [tokenHash, oldTokenHash] = await Promise.all([digestToken(token), requestSessionHash(request)]);
  // The credential and profile may change while Web Crypto is verifying the password.
  const [created] = await env.DB.batch([
    env.DB.prepare(`
      insert into staging_sessions (token_hash, user_id, expires_at)
      select ?, u.id, ?
        from staging_credentials c
        join users u on u.id = c.user_id
       where c.user_id = ? and c.password_hash = ? and c.password_salt = ? and u.is_active = 1
         and u.auth_id is not null and u.auth_id <> ''
    `).bind(tokenHash, now + SESSION_TTL_SECONDS, credential.id, credential.password_hash, credential.password_salt),
    env.DB.prepare(`
      delete from staging_sessions
       where expires_at <= ?
          or (token_hash = ? and exists (select 1 from staging_sessions where token_hash = ?))
    `).bind(now, oldTokenHash, tokenHash),
  ]);
  if (created.meta.changes !== 1) return json({ error: 'Invalid email or password' }, 401);

  return json({ actor: actorProfile(credential) }, 200, {
    'Set-Cookie': sessionCookie(request, token, SESSION_TTL_SECONDS),
  });
}

export async function session(request, env) {
  const rejection = checkEndpoint(request, env, 'GET');
  if (rejection) return rejection;

  const actor = await getActor(request, env);
  return actor ? json({ actor }) : json({ error: 'Sign-in required' }, 401);
}

export async function logout(request, env) {
  const rejection = checkEndpoint(request, env, 'POST');
  if (rejection) return rejection;

  const tokenHash = await requestSessionHash(request);
  if (tokenHash) {
    await env.DB.prepare('delete from staging_sessions where token_hash = ?').bind(tokenHash).run();
  }
  return new Response(null, {
    status: 204,
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie(request, '', 0),
    },
  });
}
