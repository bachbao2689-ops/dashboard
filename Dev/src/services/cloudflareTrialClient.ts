import type { AuthChangeEvent, Session, SupabaseClient, User } from '@supabase/supabase-js';
import { PostgrestClient } from '@supabase/postgrest-js';

type Actor = { auth_id: string; name: string; email?: string };
type Listener = (event: AuthChangeEvent, session: Session | null) => void;

const listeners = new Set<Listener>();
const rest = new PostgrestClient(`${window.location.origin}/api/data`, {
  fetch: (input, init) => fetch(input, { ...init, credentials: 'same-origin' }),
});

// This value satisfies the existing UI contract. The Worker authenticates the
// HttpOnly cookie and never takes authorization from this object.
function uiSession(actor: Actor): Session {
  const user: User = {
    id: actor.auth_id,
    email: actor.email,
    app_metadata: {},
    user_metadata: { full_name: actor.name },
    aud: 'authenticated',
    created_at: '',
  };
  return { user, access_token: 'staging-cookie', refresh_token: '', expires_in: 0, token_type: 'bearer' };
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<{ data: T | null; error: Error | null }> {
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(15_000),
      ...(body === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    const payload = response.status === 204 ? null : await response.json();
    if (!response.ok) {
      return { data: null, error: Object.assign(new Error(payload?.message ?? payload?.error ?? 'Worker request failed'), { status: response.status }) };
    }
    return { data: payload as T, error: null };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error : new Error('Worker request failed') };
  }
}

export async function readTrialWorkflow() {
  const result = await request<{ tracks: import('../lib/workflowHub').HubTrack[] }>('/api/workflow');
  if (result.error) throw result.error;
  if (!result.data) throw new Error('Workflow response missing');
  return result.data;
}

async function getSession() {
  const result = await request<{ actor: Actor }>('/api/auth/session');
  const session = result.data ? uiSession(result.data.actor) : null;
  return { data: { session }, error: (result.error as (Error & { status?: number }) | null)?.status === 401 ? null : result.error };
}

const auth = {
  getSession,
  refreshSession: getSession,
  signUp: async () => unsupported(),
  updateUser: async () => unsupported(),
  async signInWithPassword(credentials: { email: string; password: string }) {
    const result = await request<{ actor: Actor }>('/api/auth/login', 'POST', credentials);
    const session = result.data ? uiSession(result.data.actor) : null;
    return { data: { session, user: session?.user ?? null }, error: result.error };
  },
  async signOut() {
    const result = await request('/api/auth/logout', 'POST');
    if (!result.error) listeners.forEach(listener => listener('SIGNED_OUT', null));
    return { error: result.error };
  },
  onAuthStateChange(listener: Listener) {
    listeners.add(listener);
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
  },
};

const unsupported = () => ({
  data: null,
  error: new Error('Chức năng này chưa có trong bản thử Cloudflare.'),
});

const realtime = {
  on() { return realtime; },
  subscribe() { return realtime; },
};

export const supabase = {
  auth,
  from: rest.from.bind(rest),
  rpc: rest.rpc.bind(rest),
  channel: () => realtime,
  removeChannel: async () => 'ok',
  functions: {
    invoke: async (name: string, options?: { body?: Record<string, unknown> }) => {
      if (name === 'dashboard-push' && options?.body?.action === 'test') {
        return request<{ queued: boolean; sent: number; failed: number }>('/api/push/test', 'POST', options.body);
      }
      return unsupported();
    },
  },
  storage: { from: () => ({
    getPublicUrl: () => ({ data: { publicUrl: '' } }),
    upload: async () => unsupported(),
    remove: async () => unsupported(),
    createSignedUrl: async () => unsupported(),
  }) },
} as unknown as SupabaseClient;

export const backendMode = 'local';
export const resetSupabaseRecoveryCooldown = () => {};
