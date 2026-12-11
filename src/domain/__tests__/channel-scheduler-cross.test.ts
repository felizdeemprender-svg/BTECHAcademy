/**
 * Cross-test del Scheduler de Canales (handleRunScheduler -> MetaGraphPublisher):
 * Verifica publicación real de Instagram vía Graph API v19.0 (fetch mockeado),
 * manejo de fallos externos y garantía de idempotencia en re-ejecuciones del cron.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { FirestoreGateway, QuerySnapshotLike } from '@/data/firestore/gateway';
import type { RawDoc } from '@/data/firestore/mappers';
import { handleRunScheduler } from '@/lib/api/scheduler-handler';

class SchedulerMemoryGateway implements FirestoreGateway {
  constructor(readonly store: Record<string, Record<string, RawDoc>>) {}

  async getDoc(col: string, id: string) {
    const raw = this.store[col]?.[id];
    return raw ? { exists: true as const, id, data: () => ({ ...raw }) } : null;
  }

  async queryByField(col: string, field: string, value: unknown): Promise<QuerySnapshotLike> {
    const docs = Object.entries(this.store[col] ?? {})
      .filter(([, raw]) => raw[field] === value)
      .map(([id, raw]) => ({ exists: true as const, id, data: () => ({ ...raw }) }));
    return { docs };
  }

  async listDocs(col: string): Promise<QuerySnapshotLike> {
    const docs = Object.entries(this.store[col] ?? {}).map(([id, raw]) => ({
      exists: true as const,
      id,
      data: () => ({ ...raw }),
    }));
    return { docs };
  }

  async listSubDocs(parent: string, id: string, sub: string) {
    return this.listDocs(`${parent}/${id}/${sub}`);
  }

  async createDoc(col: string, id: string, data: Record<string, unknown>) {
    if (!this.store[col]) this.store[col] = {};
    this.store[col][id] = { ...(data as RawDoc) };
  }

  async updateDoc(col: string, id: string, data: Record<string, unknown>) {
    if (!this.store[col]) this.store[col] = {};
    this.store[col][id] = { ...(this.store[col][id] || {}), ...(data as RawDoc) };
  }

  async deleteDoc(col: string, id: string) {
    delete this.store[col]?.[id];
  }

  async createSubDoc() {}
  async updateSubDoc() {}
  async deleteSubDoc() {}
  async countSubDocs() { return 0; }
  serverTimestamp() { return new Date().toISOString(); }
  arrayUnion(...elements: unknown[]) { return elements; }
}

function buildCampaignStore() {
  return {
    campaigns: {
      'camp-ig-1': {
        title: 'Campaña Reels IG',
        mentorId: 'tutor-1',
        status: 'active',
        isActive: true,
        autoPilot: true,
        startDate: '2026-12-01',
        strategy: {
          timeline: [
            {
              day: 1,
              phase: 'Captación',
              variantIndex: 0,
              action: 'Publicar Reel de gancho',
              channels: ['Social'],
              socialSchedule: {
                instagram: [
                  {
                    time: '08:00',
                    videoName: 'Reel Día 1',
                    format: 'reel',
                  },
                ],
              },
            },
          ],
        },
        videoSkeletons: [
          {
            platform: 'instagram',
            marketingName: 'Reel Día 1',
            format: 'reel',
            caption: 'Descubrí el método completo en el link de la bio.',
            production_notes: {
              video_url: 'https://storage.googleapis.com/bucket/reel-1.mp4',
            },
          },
        ],
        executionLogs: [],
      },
    },
    users: {
      'tutor-1': {
        marketingCredentials: {
          meta_social: {
            mode: 'production',
            apiKey: 'EAAB-real-meta-token-123456',
            accountId: '17841400000000001',
          },
        },
      },
    },
  };
}

describe('Cross-test: Scheduler de Canales -> MetaGraphPublisher (Instagram)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('publica un Reel real en Instagram vía Meta Graph API y en una segunda corrida es idempotente (0 duplicados)', async () => {
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      cb: (...args: unknown[]) => void,
    ) => {
      cb();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('fields=instagram_business_account')) {
        return {
          ok: true,
          json: async () => ({ instagram_business_account: { id: 'ig_biz_999' } }),
        } as Response;
      }
      if (url.includes('/ig_biz_999/media') && !url.includes('media_publish')) {
        return { ok: true, json: async () => ({ id: 'container_123' }) } as Response;
      }
      if (url.includes('/container_123')) {
        return { ok: true, json: async () => ({ status_code: 'FINISHED' }) } as Response;
      }
      if (url.includes('/media_publish')) {
        return { ok: true, json: async () => ({ id: 'ig_post_777' }) } as Response;
      }
      if (url.includes('/ig_post_777')) {
        return { ok: true, json: async () => ({ permalink_url: 'https://instagram.com/reel/abc' }) } as Response;
      }
      return { ok: true, json: async () => ({}) } as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      const gateway = new SchedulerMemoryGateway(buildCampaignStore());
      const now = new Date('2026-12-01T15:00:00.000Z'); // 12:00 AR (posterior a 08:00)

      const res1 = await handleRunScheduler(gateway, now);
      expect(res1.status).toBe(200);
      const body1 = (await res1.json()) as { dispatchesExecuted: number; details: Array<{ status: string; feedback: string }> };
      expect(body1.dispatchesExecuted).toBe(1);
      expect(body1.details[0].status).toBe('success');
      expect(body1.details[0].feedback).toContain('https://instagram.com/reel/abc');

      // Segunda ejecución el mismo día: idempotencia estricta (no re-publica)
      const callsAfterFirst = fetchMock.mock.calls.length;
      const res2 = await handleRunScheduler(gateway, now);
      expect(res2.status).toBe(200);
      const body2 = (await res2.json()) as { dispatchesExecuted: number };
      expect(body2.dispatchesExecuted).toBe(0);
      expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it('registra status failed limpio en executionLogs cuando Meta Graph API rechaza la publicación', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('fields=instagram_business_account')) {
        return {
          ok: true,
          json: async () => ({ instagram_business_account: { id: 'ig_biz_999' } }),
        } as Response;
      }
      return {
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'Invalid OAuth access token' } }),
      } as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const gateway = new SchedulerMemoryGateway(buildCampaignStore());
    const res = await handleRunScheduler(gateway, new Date('2026-12-01T15:00:00.000Z'));

    expect(res.status).toBe(200);
    const body = (await res.json()) as { details: Array<{ status: string; feedback: string }> };
    expect(body.details[0].status).toBe('failed');
    expect(body.details[0].feedback).toContain('Invalid OAuth access token');
  });
});
