export const BACKEND_RETRY_MS = 3000;
export const AUTH_DEADLINE_MS = 25000;
export const BACKEND_BUSY_MESSAGE = 'Máy chủ dữ liệu đang phản hồi chậm. Vui lòng thử lại.';
export const SESSION_EXPIRED_MESSAGE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

export type BackendService = 'auth' | 'data' | 'storage' | 'realtime' | 'functions' | 'other';
export type BackendFetch = typeof fetch & { resetCooldown: (services?: BackendService[]) => void };

export async function withDeadline<T>(operation: PromiseLike<T>, milliseconds = AUTH_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(operation),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(BACKEND_BUSY_MESSAGE)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function backendRoute(url: string): { service: BackendService; route: string } {
  let pathname = '';
  try {
    pathname = new URL(url).pathname.replace(/^\/_local-supabase(?=\/)/, '');
  } catch {
    // Relative/invalid URLs use the isolated fallback bucket.
  }
  if (pathname.startsWith('/auth/v1/')) return { service: 'auth', route: pathname };
  if (pathname.startsWith('/rest/v1/') || pathname.startsWith('/graphql/v1/')) {
    return { service: 'data', route: pathname };
  }
  if (pathname.startsWith('/storage/v1/')) return { service: 'storage', route: '' };
  if (pathname.startsWith('/realtime/v1/')) return { service: 'realtime', route: '' };
  if (pathname.startsWith('/functions/v1/')) return { service: 'functions', route: pathname };
  return { service: 'other', route: '' };
}

function retryAfterMilliseconds(response: Response, now: number): number {
  const value = response.headers.get('Retry-After');
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}

/** Bound requests and limit repeated failures on the affected route. Never replay a write. */
export function createBackendFetch(
  fetcher: typeof fetch = fetch,
  { timeoutMs = 20000, retryMs = BACKEND_RETRY_MS, now = Date.now } = {},
): BackendFetch {
  const unavailableUntil = new Map<string, number>();
  const cooldownEpoch = new Map<BackendService, number>();
  const request = (async (input, init) => {
    const original = typeof Request !== 'undefined' && input instanceof Request ? input : undefined;
    const { service, route } = backendRoute(String(original?.url ?? input));
    const method = (init?.method ?? original?.method ?? 'GET').toUpperCase();
    const key = `${service}:${route}:${method}`;
    const started = now();
    if (started < (unavailableUntil.get(key) ?? 0)) throw new Error(BACKEND_BUSY_MESSAGE);
    unavailableUntil.delete(key);
    const epoch = cooldownEpoch.get(service) ?? 0;
    const sameEpoch = () => (cooldownEpoch.get(service) ?? 0) === epoch;
    const throttle = (delay = retryMs) => {
      if (sameEpoch()) {
        unavailableUntil.set(key, Math.max(unavailableUntil.get(key) ?? 0, now() + delay));
      }
    };

    const controller = new AbortController();
    const upstream = init?.signal ?? original?.signal;
    const abort = () => controller.abort(upstream?.reason);
    if (upstream?.aborted) abort();
    else upstream?.addEventListener('abort', abort, { once: true });
    const budget = service === 'storage' ? Math.max(timeoutMs, 120000) : timeoutMs;
    const timer = setTimeout(() => controller.abort(new Error(BACKEND_BUSY_MESSAGE)), budget);

    try {
      const response = await fetcher(input, { ...init, signal: controller.signal });
      if (!upstream?.aborted && (response.status >= 500 || response.status === 429)) {
        throttle(Math.max(retryMs, retryAfterMilliseconds(response, now())));
      } else if (response.ok && sameEpoch()) {
        unavailableUntil.delete(key);
      }
      return response;
    } catch (error) {
      if (!upstream?.aborted) throttle();
      throw error;
    } finally {
      clearTimeout(timer);
      upstream?.removeEventListener('abort', abort);
    }
  }) as BackendFetch;
  request.resetCooldown = (services) => {
    const targets: BackendService[] = services ?? ['auth', 'data', 'storage', 'realtime', 'functions', 'other'];
    for (const service of targets) {
      for (const key of unavailableUntil.keys()) {
        if (key.startsWith(service + ':')) unavailableUntil.delete(key);
      }
      cooldownEpoch.set(service, (cooldownEpoch.get(service) ?? 0) + 1);
    }
  };
  return request;
}

type BackendError = { status?: number; code?: string; message?: string; name?: string };

export function isInvalidAuthSession(error: unknown): boolean {
  const value = error as BackendError | null;
  if (!value) return false;
  if (value.name === 'AuthSessionMissingError') return true;
  if (['session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt', 'PGRST301']
    .includes(value.code ?? '')) return true;
  return value.code === '42501' && value.message === 'A real signed-in session is required';
}

export function authFailureMessage(error: unknown): string {
  const value = error as BackendError | null;
  if (value?.code === 'invalid_credentials') return 'Email hoặc mật khẩu không đúng.';
  if (isInvalidAuthSession(error)) return SESSION_EXPIRED_MESSAGE;
  if ((value?.status && (value.status >= 500 || value.status === 429))
    || value?.name === 'AbortError'
    || /timeout|deadline|fetch|network|connection|máy chủ dữ liệu/i.test(value?.message ?? '')) {
    return BACKEND_BUSY_MESSAGE;
  }
  return value?.message || 'Chưa xác nhận được tài khoản. Vui lòng thử lại.';
}
