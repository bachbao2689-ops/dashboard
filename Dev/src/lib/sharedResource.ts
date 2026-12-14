export type ResourceState<T> = { data?: T; error: string | null; loading: boolean; updatedAt: number };
export type SharedResourcePersistOptions = {
  name: string;
  checkEpoch?: () => Promise<{ supported: boolean; epoch: number | null; changed: boolean }>;
  getKnownEpoch?: () => number | null;
};

const CACHE_PREFIX = 'kcoffee_ws_cache_v1:';

function readPersistedSnapshot<T>(name: string, scopeKey: string): { data: T; updatedAt: number; epoch: number | null } | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CACHE_PREFIX + name);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { scopeKey?: string; epoch?: number | null; updatedAt?: number; data?: T };
    if (!parsed || parsed.scopeKey !== scopeKey || parsed.data === undefined) return null;
    return {
      data: parsed.data,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      epoch: typeof parsed.epoch === 'number' ? parsed.epoch : null,
    };
  } catch {
    return null;
  }
}

function writePersistedSnapshot<T>(name: string, scopeKey: string, epoch: number | null, updatedAt: number, data: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CACHE_PREFIX + name, JSON.stringify({ scopeKey, epoch, updatedAt, data }));
  } catch {
    // Ignore storage quota or serialization errors
  }
}

function clearPersistedSnapshot(name: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(CACHE_PREFIX + name);
  } catch {
    // Ignore storage access errors
  }
}

// Requests and snapshots are shared only within one explicit Auth/permission scope.
export function createSharedResource<T>(
  load: (key: string) => Promise<T>,
  ttl = 15000,
  persist?: SharedResourcePersistOptions,
) {
  type Entry = {
    state: ResourceState<T>;
    listeners: Set<() => void>;
    promise?: Promise<void>;
    dirty: boolean;
    revision?: number;
    generation: number;
    failures: number;
    retryAt: number;
    cachedEpoch: number | null;
    sessionSynced: boolean;
    expires?: ReturnType<typeof setTimeout>;
  };
  const entries = new Map<string, Entry>();
  const entry = (key: string) => {
    let value = entries.get(key);
    if (!value) {
      const persisted = persist?.name ? readPersistedSnapshot<T>(persist.name, key) : null;
      value = {
        state: persisted
          ? { data: persisted.data, error: null, loading: false, updatedAt: persisted.updatedAt }
          : { error: null, loading: true, updatedAt: 0 },
        listeners: new Set(),
        dirty: false,
        generation: 0,
        failures: 0,
        retryAt: 0,
        cachedEpoch: persisted?.epoch ?? null,
        sessionSynced: false,
      };
      entries.set(key, value);
    }
    return value;
  };
  const notify = (value: Entry) => value.listeners.forEach(fn => fn());
  const refresh = (key: string, force = true): Promise<void> => {
    const value = entry(key);
    if (value.promise) return value.promise;
    if (!force && Date.now() < value.retryAt) return Promise.resolve();
    const generation = value.generation;
    value.dirty = false;
    value.sessionSynced = true;
    value.state = { ...value.state, loading: value.state.data === undefined, error: null };
    notify(value);
    value.promise = Promise.resolve()
      .then(async () => {
        const [data, epochInfo] = await Promise.all([
          load(key),
          persist?.checkEpoch && (persist.getKnownEpoch?.() ?? null) === null
            ? persist.checkEpoch().catch(() => null)
            : Promise.resolve(null),
        ]);
        return { data, epoch: epochInfo?.epoch ?? persist?.getKnownEpoch?.() ?? null };
      })
      .then(({ data, epoch }) => {
        if (generation === value.generation) {
          const updatedAt = Date.now();
          value.failures = 0;
          value.retryAt = 0;
          value.cachedEpoch = epoch;
          value.state = { data, error: null, loading: false, updatedAt };
          if (persist?.name) writePersistedSnapshot(persist.name, key, epoch, updatedAt, data);
          notify(value);
        }
      })
      .catch(error => {
        if (generation === value.generation) {
          value.retryAt = Date.now() + Math.min(300000, 5000 * 2 ** Math.min(6, value.failures++));
          value.state = {
            ...value.state,
            loading: false,
            error: error instanceof Error ? error.message : String(error?.message || 'Chưa tải được dữ liệu.'),
          };
          notify(value);
        }
      })
      .finally(() => {
        if (generation !== value.generation) return;
        value.promise = undefined;
        if (value.dirty && value.listeners.size) void refresh(key, false);
      });
    return value.promise;
  };
  return {
    getSnapshot: (key: string) => entry(key).state,
    subscribe: (key: string, listener: () => void) => {
      const value = entry(key);
      clearTimeout(value.expires);
      value.listeners.add(listener);
      if (!value.state.updatedAt || (Number.isFinite(ttl) && Date.now() - value.state.updatedAt > ttl)) {
        void refresh(key, false);
      } else if (!value.sessionSynced) {
        value.sessionSynced = true;
        if (persist?.checkEpoch) {
          const gen = value.generation;
          void persist.checkEpoch().then(({ supported, epoch }) => {
            if (gen !== value.generation || !value.listeners.size) return;
            if (supported) {
              if (epoch !== null && value.cachedEpoch !== epoch) {
                void refresh(key, false);
              }
            } else {
              // On Supabase/Vercel (no /api/data/epoch), sync once on initial page load/F5
              void refresh(key, false);
            }
          });
        }
      }
      return () => {
        value.listeners.delete(listener);
        if (!value.listeners.size) {
          value.expires = setTimeout(() => {
            if (!value.listeners.size) {
              value.generation++;
              entries.delete(key);
            }
          }, 60000);
        }
      };
    },
    refresh,
    invalidate: (key: string, revision?: number) => {
      const value = entry(key);
      if (revision !== undefined && value.revision === revision) return;
      value.revision = revision;
      if (value.promise) {
        value.dirty = true;
        return;
      }
      void refresh(key, false);
    },
    reset: () => {
      if (persist?.name) clearPersistedSnapshot(persist.name);
      for (const value of entries.values()) {
        clearTimeout(value.expires);
        value.generation++;
        value.promise = undefined;
        value.dirty = false;
        value.failures = 0;
        value.retryAt = 0;
        value.cachedEpoch = null;
        value.sessionSynced = false;
        value.state = { error: null, loading: true, updatedAt: 0 };
        notify(value);
      }
      for (const [key, value] of entries) {
        if (!value.listeners.size) entries.delete(key);
      }
    },
  };
}
