import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockVerifyIdToken = vi.fn();

// Almacén en memoria para adminDb usado por los route handlers reales
let dbStore: Record<string, Map<string, Record<string, any>>> = {};

function getStoreCol(name: string) {
  if (!dbStore[name]) dbStore[name] = new Map();
  return dbStore[name];
}

function makeQuery(colName: string, filters: Array<{ field: string; op: string; value: any }> = []) {
  return {
    where(field: string, op: string, value: any) {
      return makeQuery(colName, [...filters, { field, op, value }]);
    },
    limit(n: number) {
      return {
        async get() {
          const res = await makeQuery(colName, filters).get();
          return {
            empty: res.docs.slice(0, n).length === 0,
            docs: res.docs.slice(0, n),
          };
        },
      };
    },
    async get() {
      const col = getStoreCol(colName);
      const docs: any[] = [];
      for (const [id, data] of col.entries()) {
        const matches = filters.every((f) => {
          if (f.op === '==') return data[f.field] === f.value;
          if (f.op === 'in' && Array.isArray(f.value)) return f.value.includes(data[f.field]);
          return true;
        });
        if (matches) {
          docs.push({
            id,
            exists: true,
            data: () => data,
            ref: {
              update: async (patch: Record<string, any>) => {
                col.set(id, { ...data, ...patch });
              },
            },
          });
        }
      }
      return { empty: docs.length === 0, docs };
    },
  };
}

vi.mock('@/firebase/admin', () => ({
  getAdminAuth: () => ({
    verifyIdToken: mockVerifyIdToken,
  }),
  adminDb: {
    collection: (colName: string) => ({
      doc: (docId: string) => ({
        async get() {
          const data = getStoreCol(colName).get(docId);
          return {
            id: docId,
            exists: !!data,
            data: () => data,
          };
        },
        async update(patch: Record<string, any>) {
          const prev = getStoreCol(colName).get(docId) ?? {};
          getStoreCol(colName).set(docId, { ...prev, ...patch });
        },
      }),
      add: async (data: Record<string, any>) => {
        const newId = `lead_auto_${getStoreCol(colName).size + 1}`;
        getStoreCol(colName).set(newId, { id: newId, ...data });
        return { id: newId };
      },
      where: (field: string, op: string, value: any) => makeQuery(colName, [{ field, op, value }]),
      limit: (n: number) => makeQuery(colName, []).limit(n),
    }),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        update: (ref: any, patch: Record<string, any>) => {
          ops.push(async () => {
            await ref.update(patch);
          });
        },
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
  },
}));

const mockGateway = {
  getDoc: vi.fn(),
  listSubDocs: vi.fn(),
  createDoc: vi.fn(),
  updateDoc: vi.fn(),
  queryByField: vi.fn(),
  queryByTwoFields: vi.fn(),
  serverTimestamp: () => new Date(),
};

vi.mock('@/lib/api/gateway', () => ({
  resolveGateway: async () => mockGateway,
}));

describe('API Routes reales /api/payments/link/*', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbStore = {};
  });

  describe('GET /api/payments/link/leads', () => {
    it('devuelve 401 si no envía Bearer token o si el token es inválido', async () => {
      const { GET } = await import('../leads/route');

      const noAuthRes = await GET(new NextRequest('http://localhost:9002/api/payments/link/leads'));
      expect(noAuthRes.status).toBe(401);

      mockVerifyIdToken.mockRejectedValueOnce(new Error('invalid token'));
      const badAuthRes = await GET(
        new NextRequest('http://localhost:9002/api/payments/link/leads', {
          headers: { Authorization: 'Bearer invalid_tok' },
        }),
      );
      expect(badAuthRes.status).toBe(401);
    });

    it('retorna SOLO leads con paymentIntentMethod="payment_link" no convertidos ni ya inscriptos', async () => {
      const tutorUid = 'tutor_ariana';
      mockVerifyIdToken.mockResolvedValueOnce({ uid: tutorUid, role: 'mentor' });

      getStoreCol('users').set(tutorUid, { roles: ['mentor'] });
      getStoreCol('salesPages').set('landing_p32', {
        id: 'landing_p32',
        mentorId: tutorUid,
        title: 'p32',
        courseId: 'course_lanzar',
        productId: 'course_lanzar',
        price: 49900,
        currency: 'ARS',
        pricing: {
          pricesByGateway: {
            payment_link: {
              gatewayId: 'payment_link',
              amount: 1000000,
              currency: 'ARS',
              paymentUrl: 'https://www.globalgetnet.com/get-link-and-pay/abc',
              providerLabel: 'Getnet Link & Pay',
            },
          },
        },
      });
      getStoreCol('salesPages').set('landing_vieja', {
        id: 'landing_vieja',
        mentorId: tutorUid,
        title: 'Landing Histórica',
        courseId: 'course_viejo',
        price: 30000,
        currency: 'ARS',
      });

      // 1) Lead histórico SIN paymentIntentMethod (NO debe aparecer)
      getStoreCol('leads').set('lead_hist', {
        landingId: 'landing_vieja',
        studentEmail: 'historico@gmail.com',
        studentName: 'Lead Histórico',
        status: 'pending',
        createdAt: '2026-09-16T10:00:00Z',
      });

      // 2) Lead de Link de Pago YA convertido (NO debe aparecer)
      getStoreCol('leads').set('lead_conv', {
        landingId: 'landing_p32',
        studentEmail: 'convertido@gmail.com',
        studentName: 'Ya Convertido',
        status: 'converted',
        paymentIntentMethod: 'payment_link',
      });

      // 3) Lead de Link de Pago que YA tiene inscripción activa en course_lanzar (NO debe aparecer)
      getStoreCol('leads').set('lead_ya_alumno', {
        landingId: 'landing_p32',
        studentEmail: 'alumno@gmail.com',
        studentName: 'Ya Es Alumno',
        status: 'pending',
        paymentIntentMethod: 'payment_link',
      });
      getStoreCol('enrollments').set('enroll_1', {
        mentorId: tutorUid,
        inviteEmail: 'alumno@gmail.com',
        courseId: 'course_lanzar',
        productId: 'course_lanzar',
        status: 'active',
      });

      // 4) Lead legítimo de Link de Pago pendiente (SÍ debe aparecer)
      getStoreCol('leads').set('lead_valido', {
        landingId: 'landing_p32',
        studentEmail: 'compradora@gmail.com',
        studentName: 'Ariana Belotti',
        status: 'pending',
        paymentIntentMethod: 'payment_link',
        paymentLinkInitiatedAt: '2026-12-01T19:07:49.074Z',
      });

      const { GET } = await import('../leads/route');
      const res = await GET(
        new NextRequest('http://localhost:9002/api/payments/link/leads', {
          headers: { Authorization: 'Bearer valid_tok' },
        }),
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({
        leadId: 'lead_valido',
        landingId: 'landing_p32',
        landingTitle: 'p32',
        studentEmail: 'compradora@gmail.com',
        studentName: 'Ariana Belotti',
        amount: 1000000,
        currency: 'ARS',
        providerLabel: 'Getnet Link & Pay',
      });
    });
  });

  describe('POST /api/payments/link/initiate', () => {
    it('marca automáticamente el lead existente con paymentIntentMethod="payment_link" al iniciar el flujo', async () => {
      const mentorId = 'tutor_1';
      mockGateway.getDoc.mockImplementation(async (col: string, id: string) => {
        if (col === 'salesPages' && id === 'landing_p32') {
          return {
            id: 'landing_p32',
            exists: true,
            data: () => ({
              mentorId,
              title: 'p32',
              courseId: 'course_lanzar',
              price: 49900,
              currency: 'ARS',
              status: 'activa',
              isActive: true,
              pricing: {
                pricesByGateway: {
                  payment_link: {
                    gatewayId: 'payment_link',
                    amount: 1000000,
                    currency: 'ARS',
                    paymentUrl: 'https://www.globalgetnet.com/get-link-and-pay/abc',
                    providerLabel: 'Getnet Link & Pay',
                  },
                },
              },
            }),
          };
        }
        if (col === 'users' && id === mentorId) {
          return {
            id: mentorId,
            exists: true,
            data: () => ({
              email: 'tutor@fastoria.com',
              profile: { socials: { whatsapp: '+5491157448819' } },
            }),
          };
        }
        return null;
      });
      mockGateway.listSubDocs.mockResolvedValueOnce({
        docs: [
          {
            id: 'pm_link',
            data: () => ({ type: 'payment_link', isActive: true, name: 'Link Getnet', config: {} }),
          },
        ],
      });

      // Lead previo sin paymentIntentMethod
      getStoreCol('leads').set('lead_prev', {
        studentEmail: 'bprocessmailing@gmail.com',
        landingId: 'landing_p32',
        studentName: 'Ariana Belotti',
        status: 'pending',
      });

      const { POST } = await import('../initiate/route');
      const res = await POST(
        new NextRequest('http://localhost:9002/api/payments/link/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pageId: 'landing_p32',
            studentEmail: 'bprocessmailing@gmail.com',
            studentName: 'Ariana Belotti',
          }),
        }),
      );

      expect(res.status).toBe(200);
      const updatedLead = getStoreCol('leads').get('lead_prev');
      expect(updatedLead?.paymentIntentMethod).toBe('payment_link');
      expect(typeof updatedLead?.paymentLinkInitiatedAt).toBe('string');
    });
  });

  describe('POST /api/payments/link/activate-lead', () => {
    it('devuelve 401 si no envía Bearer token o si el token es inválido', async () => {
      const { POST } = await import('../activate-lead/route');

      const noAuth = await POST(
        new NextRequest('http://localhost:9002/api/payments/link/activate-lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ landingId: 'l1' }),
        }),
      );
      expect(noAuth.status).toBe(401);

      mockVerifyIdToken.mockRejectedValueOnce(new Error('expired'));
      const badAuth = await POST(
        new NextRequest('http://localhost:9002/api/payments/link/activate-lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer bad' },
          body: JSON.stringify({ landingId: 'l1' }),
        }),
      );
      expect(badAuth.status).toBe(401);
    });
  });
});
