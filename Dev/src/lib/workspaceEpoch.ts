let knownEpoch: number | null = null;
let epochSupported: boolean | null = null;
let lastCheckedAt = 0;
let inFlightCheck: Promise<{ supported: boolean; epoch: number | null; changed: boolean }> | null = null;

export function getKnownServerEpoch(): number | null {
  return knownEpoch;
}

export function setKnownServerEpoch(epoch: number | null | undefined): void {
  if (typeof epoch === 'number' && Number.isFinite(epoch)) {
    knownEpoch = epoch;
  }
}

export function resetKnownServerEpoch(): void {
  knownEpoch = null;
  lastCheckedAt = 0;
}

export async function checkServerEpoch(minIntervalMs = 2500): Promise<{
  supported: boolean;
  epoch: number | null;
  changed: boolean;
}> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return { supported: false, epoch: null, changed: false };
  }
  if (epochSupported === false) {
    return { supported: false, epoch: null, changed: false };
  }
  const now = Date.now();
  if (inFlightCheck) return inFlightCheck;
  if (knownEpoch !== null && now - lastCheckedAt < minIntervalMs) {
    return { supported: true, epoch: knownEpoch, changed: false };
  }

  inFlightCheck = (async () => {
    try {
      const res = await fetch('/api/data/epoch', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        if (res.status === 404 || !ct.includes('application/json')) {
          epochSupported = false;
        }
        return { supported: false, epoch: null, changed: false };
      }
      const payload = (await res.json()) as { epoch?: unknown };
      if (typeof payload?.epoch !== 'number' || !Number.isFinite(payload.epoch)) {
        epochSupported = false;
        return { supported: false, epoch: null, changed: false };
      }
      epochSupported = true;
      lastCheckedAt = Date.now();
      const changed = knownEpoch !== null && payload.epoch !== knownEpoch;
      knownEpoch = payload.epoch;
      return { supported: true, epoch: payload.epoch, changed };
    } catch {
      return { supported: epochSupported === true, epoch: knownEpoch, changed: false };
    } finally {
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}
