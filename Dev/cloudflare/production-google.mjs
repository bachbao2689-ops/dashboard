import { createGoogleSession } from './production-auth.mjs';

const cookie = '__Host-psc_google_flow';
const format = /^[0-9a-f]{64}$/;
const callback = '/api/auth/google/callback';
const onSite = 'Path=/; Secure; HttpOnly; SameSite=Lax';
const bytes = value => new TextEncoder().encode(value);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,'0')).join('');
const flowCookie = (value, seconds, isLocal = false) => isLocal ? `psc_local_google_flow=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}` : `${cookie}=${value}; ${onSite}; Max-Age=${seconds}`;
const failSignIn = (code, isLocal = false) => redirect('/login?google_error=' + code, [flowCookie('', 0, isLocal)]);
export const googleSignInConfigured = env => Boolean(env.GOOGLE_CLIENT_SECRET && env.GOOGLE_CLIENT_ID);
function redirect(location, cookies) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers });
}

export async function googleSignIn(request, env, url) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const isLocal = env.LOCAL_DEV === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (!googleSignInConfigured(env)) return failSignIn('unavailable', isLocal);
  const redirectUri = url.origin + callback;
  if (url.pathname === '/api/auth/google/start') {
    const state = random(), verifier = random();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    google.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, scope: 'openid email',
      response_type: 'code', state, code_challenge: challenge, code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return redirect(google.href, [flowCookie(state + '.' + verifier, 600, isLocal)]);
  }
  const flowName = isLocal ? 'psc_local_google_flow' : cookie;
  const flow = request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(flowName + '='))?.slice(flowName.length + 1);
  const [state, verifier] = flow?.split('.') ?? [];
  const code = url.searchParams.get('code');
  const validState = format.test(state ?? '') && state === url.searchParams.get('state');
  if (validState && url.searchParams.get('error') === 'access_denied') return failSignIn('cancelled', isLocal);
  if (!validState ||
      !format.test(verifier ?? '') || !code || code.length > 2048) {
    return failSignIn('retry', isLocal);
  }

  // Handle non-2xx responses without forwarding OAuth credentials through redirects.
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        code, redirect_uri: redirectUri, code_verifier: verifier, grant_type: 'authorization_code',
      }),
    });
    if (!tokenResponse.ok) return failSignIn('retry', isLocal);
    const tokens = await tokenResponse.json();
    if (typeof tokens.access_token !== 'string') return failSignIn('retry', isLocal);
    const userInfo = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + tokens.access_token }, redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
    if (!userInfo.ok) return failSignIn('retry', isLocal);
    const identity = await userInfo.json();
    const email = typeof identity.email === 'string' ? identity.email.toLowerCase().trim() : '';
    if (identity.email_verified !== true || !email.endsWith('@gmail.com') ||
        typeof identity.sub !== 'string' || !/^[0-9]{1,64}$/.test(identity.sub)) {
      return failSignIn('account', isLocal);
    }
    const session = await createGoogleSession(request, env.PRODUCTION_DB, email, identity.sub, isLocal);
    if (!session) return failSignIn('account', isLocal);
    return redirect('/home', [flowCookie('', 0, isLocal), session]);
  } catch (error) {
    console.warn('Google OAuth callback failed', error?.name);
    return failSignIn('retry', isLocal);
  }
}
