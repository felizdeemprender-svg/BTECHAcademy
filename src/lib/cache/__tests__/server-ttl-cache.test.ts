import { describe, expect, it, beforeEach } from 'vitest';
import { getOrLoadServerCache, invalidateServerCache } from '../server-ttl-cache';

describe('server-ttl-cache', () => {
  beforeEach(() => {
    invalidateServerCache();
  });

  it('devuelve cache HIT dentro del TTL y recarga al invalidar o vencer', async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { count: calls };
    };

    const first = await getOrLoadServerCache('test:key', 60_000, loader);
    expect(first).toEqual({ value: { count: 1 }, hit: false });

    const second = await getOrLoadServerCache('test:key', 60_000, loader);
    expect(second).toEqual({ value: { count: 1 }, hit: true });
    expect(calls).toBe(1);

    invalidateServerCache('test:key');
    const third = await getOrLoadServerCache('test:key', 60_000, loader);
    expect(third).toEqual({ value: { count: 2 }, hit: false });
    expect(calls).toBe(2);
  });

  it('deduplica solicitudes concurrentes en vuelo (stampede guard)', async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return 'shared-result';
    };

    const [a, b, c] = await Promise.all([
      getOrLoadServerCache('test:concurrent', 60_000, loader),
      getOrLoadServerCache('test:concurrent', 60_000, loader),
      getOrLoadServerCache('test:concurrent', 60_000, loader),
    ]);

    expect(calls).toBe(1);
    expect(a.value).toBe('shared-result');
    expect(b.value).toBe('shared-result');
    expect(c.value).toBe('shared-result');
  });
});
