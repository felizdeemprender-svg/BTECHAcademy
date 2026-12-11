/**
 * Cache en memoria con TTL corto y deduplicacion de solicitudes concurrentes (stampede guard)
 * para endpoints de lectura intensiva en servidor (ej. /api/marketplace, /api/adns).
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function getOrLoadServerCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  nowMs: number = Date.now(),
): Promise<{ value: T; hit: boolean }> {
  const existing = store.get(key);
  if (existing && existing.expiresAt > nowMs) {
    return { value: existing.value as T, hit: true };
  }

  const pending = inflight.get(key);
  if (pending) {
    const value = (await pending) as T;
    return { value, hit: false };
  }

  const loadPromise = loader()
    .then((value) => {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, loadPromise);
  const value = await loadPromise;
  return { value, hit: false };
}

export function invalidateServerCache(key?: string): void {
  if (typeof key === 'string') {
    store.delete(key);
    return;
  }
  store.clear();
}
