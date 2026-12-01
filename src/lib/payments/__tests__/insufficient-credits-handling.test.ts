import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── ESTADO SIMULADO EN MEMORIA ──
interface MockUserData {
  uid: string;
  email?: string;
  roles?: string[];
  companyId?: string;
  companyRole?: 'owner' | 'tutor';
  isEnterprise?: boolean;
  subscription?: {
    status: 'active' | 'trial' | 'past_due' | 'canceled';
    aiQuotas?: {
      totalCredits: number;
      usedCredits: number;
    };
  };
  credits?: {
    balance: number;
    lastUsed?: any;
  };
}

let mockUsers: Record<string, MockUserData> = {};
let mockCompanies: Record<string, { id: string; ownerId: string; name?: string }> = {};
let mockCampaigns: Record<string, any> = {};
let mockAuditLogs: any[] = [];

vi.mock('@/firebase/admin', () => {
  const getAdminFirestoreMock = () => ({
    collection: (collName: string) => ({
      doc: (docId?: string) => ({
        _collName: collName,
        _docId: docId,
        get: vi.fn(async () => {
          if (collName === 'users' && docId) {
            return {
              exists: !!mockUsers[docId],
              data: () => mockUsers[docId],
            };
          }
          if (collName === 'companies' && docId) {
            return {
              exists: !!mockCompanies[docId],
              data: () => mockCompanies[docId],
            };
          }
          if (collName === 'campaigns' && docId) {
            return {
              exists: !!mockCampaigns[docId],
              data: () => mockCampaigns[docId],
            };
          }
          if (collName === 'config' && docId === 'ai_pricing') {
            return {
              exists: true,
              data: () => ({
                geminiPricePerMillionTokens: 0.30,
                geminiMarkupPercentage: 30,
                edgeTtsPricePerMillionChars: 2.00,
                edgeTtsMarkupPercentage: 50,
                videoPricePerMinute: 0.60,
                videoMarkupPercentage: 50,
                omniPricePerMinute: 1.00,
                omniMarkupPercentage: 10,
              }),
            };
          }
          return { exists: false, data: () => ({}) };
        }),
        update: vi.fn(async (data: any) => {
          if (collName === 'campaigns' && docId) {
            mockCampaigns[docId] = { ...(mockCampaigns[docId] || {}), ...data };
          }
          if (collName === 'users' && docId) {
            mockUsers[docId] = { ...(mockUsers[docId] || {}), ...data };
          }
        }),
        set: vi.fn(async (data: any) => {
          if (collName === 'campaigns' && docId) {
            mockCampaigns[docId] = data;
          }
        }),
        collection: (subCollName: string) => ({
          doc: () => ({
            set: vi.fn(),
          }),
        }),
      }),
    }),
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        set: (docRef: any, data: any) => {
          ops.push(() => {
            if (data.profit !== undefined && data.targetUid !== undefined) {
              mockAuditLogs.push(data);
            }
          });
        },
        update: (docRef: any, data: any) => {
          ops.push(() => {
            const targetUid = docRef?._docId;
            const user = targetUid ? mockUsers[targetUid] : undefined;
            if (!user) return;
            if (data['subscription.aiQuotas.usedCredits']) {
              if (user.subscription?.aiQuotas) {
                user.subscription.aiQuotas.usedCredits += data['subscription.aiQuotas.usedCredits'];
              }
            }
            if (data['credits.balance']) {
              if (!user.credits) user.credits = { balance: 0 };
              user.credits.balance += data['credits.balance'];
            }
          });
        },
        commit: vi.fn(async () => {
          ops.forEach(op => op());
          return [];
        }),
      };
    },
  });

  return {
    adminDb: getAdminFirestoreMock(),
    getAdminFirestore: getAdminFirestoreMock,
  };
});

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: vi.fn((val: number) => val),
    serverTimestamp: vi.fn(() => new Date()),
  },
}));

import { checkSufficientCredits, deductCredits } from '../credits';

describe('Suite de Pruebas: Manejo Exhaustivo de Falta de Créditos (Insufficient Credits)', () => {
  beforeEach(() => {
    mockUsers = {};
    mockCompanies = {};
    mockCampaigns = {};
    mockAuditLogs = [];
  });

  describe('1. Verificación de Saldo (checkSufficientCredits)', () => {
    it('1.1 Bloquea si el usuario no tiene suscripción ni saldo extra (0 créditos totales)', async () => {
      mockUsers['tutor_sin_saldo'] = {
        uid: 'tutor_sin_saldo',
        roles: ['mentor'],
        credits: { balance: 0 },
      };

      const result = await checkSufficientCredits('tutor_sin_saldo', 0.001);
      expect(result.ok).toBe(false);
      expect(result.balance).toBe(0);
    });

    it('1.2 Bloquea si la cuota mensual de la suscripción está 100% consumida y no hay saldo extra', async () => {
      mockUsers['tutor_cuota_agotada'] = {
        uid: 'tutor_cuota_agotada',
        roles: ['mentor'],
        subscription: {
          status: 'active',
          aiQuotas: {
            totalCredits: 50,
            usedCredits: 50, // Agotada
          },
        },
        credits: { balance: 0 },
      };

      const result = await checkSufficientCredits('tutor_cuota_agotada', 1.0);
      expect(result.ok).toBe(false);
      expect(result.balance).toBe(0);
    });

    it('1.3 Bloquea cuando el saldo total es positivo pero inferior al requerido por la operación', async () => {
      mockUsers['tutor_saldo_insuficiente'] = {
        uid: 'tutor_saldo_insuficiente',
        roles: ['mentor'],
        subscription: {
          status: 'active',
          aiQuotas: {
            totalCredits: 10,
            usedCredits: 8.5, // Quedan 1.5
          },
        },
        credits: { balance: 0.5 }, // Total: 1.5 + 0.5 = 2.0
      };

      // Se requieren 2.5 créditos (por ejemplo, para generar un video o varias imágenes)
      const result = await checkSufficientCredits('tutor_saldo_insuficiente', 2.5);
      expect(result.ok).toBe(false);
      expect(result.balance).toBe(2.0);
    });

    it('1.4 Aprueba cuando el saldo suma exactamente lo requerido combinando cuota y saldo extra', async () => {
      mockUsers['tutor_saldo_exacto'] = {
        uid: 'tutor_saldo_exacto',
        roles: ['mentor'],
        subscription: {
          status: 'active',
          aiQuotas: {
            totalCredits: 20,
            usedCredits: 18.8, // Quedan 1.2
          },
        },
        credits: { balance: 0.8 }, // Total: 1.2 + 0.8 = 2.0
      };

      const result = await checkSufficientCredits('tutor_saldo_exacto', 2.0);
      expect(result.ok).toBe(true);
      expect(result.balance).toBe(2.0);
    });
  });

  describe('2. Intercepción en Capa de Inteligencia Artificial (Genkit / LLM)', () => {
    it('2.1 Simulación de Genkit: lanza excepción SALDO_INSUFICIENTE con mensaje guiado al tutor', async () => {
      mockUsers['tutor_genkit_fail'] = {
        uid: 'tutor_genkit_fail',
        roles: ['mentor'],
        credits: { balance: 0 },
      };

      // Réplica exacta de la guarda de genkit.ts (líneas 138-145)
      async function invokeAiWithCreditGate(targetUid: string, role: string) {
        const minRequired = 0.001;
        const { ok, balance } = await checkSufficientCredits(targetUid, minRequired, role);
        if (!ok) {
          throw new Error(`SALDO_INSUFICIENTE: Tu cuenta (o la del tutor) se ha quedado sin créditos de IA (Saldo actual: ${balance}). Por favor, dirígete a la pestaña "Suscripción" en el panel lateral para recargar saldo y continuar.`);
        }
        return { text: 'Respuesta generada por IA' };
      }

      await expect(
        invokeAiWithCreditGate('tutor_genkit_fail', 'mentor')
      ).rejects.toThrowError(/SALDO_INSUFICIENTE.*Saldo actual: 0/);
    });

    it('2.2 Alumno interactuando con bot de curso: se bloquea delegando al tutor si el tutor no tiene saldo', async () => {
      const tutorUid = 'tutor_patrocinador';
      mockUsers[tutorUid] = {
        uid: tutorUid,
        roles: ['mentor'],
        credits: { balance: 0 },
      };

      // Cuando un alumno invoca la IA, targetUidToCheck = ownerUid (el tutor)
      async function invokeDelegatedAi(alumnoUid: string, ownerUid: string) {
        const targetUidToCheck = ownerUid || alumnoUid;
        const roleToCheck = ownerUid ? 'mentor' : 'alumno';
        const minRequired = 0.001;

        const { ok, balance } = await checkSufficientCredits(targetUidToCheck, minRequired, roleToCheck);
        if (!ok) {
          throw new Error(`SALDO_INSUFICIENTE: Tu cuenta (o la del tutor) se ha quedado sin créditos de IA (Saldo actual: ${balance}).`);
        }
        return { success: true };
      }

      await expect(
        invokeDelegatedAi('alumno_1', tutorUid)
      ).rejects.toThrowError(/SALDO_INSUFICIENTE/);
    });
  });

  describe('3. Pausa Elegante en Worker de Video ante Agotamiento de Saldo (VideoWorker)', () => {
    it('3.1 Detiene el procesamiento por lotes cuando se agotan los créditos a mitad de la campaña', async () => {
      const campaignId = 'camp_batch_insufficient';
      const tutorUid = 'tutor_video_worker';

      // Tutor solo tiene saldo para 2 piezas (0.15 cada una = 0.30)
      mockUsers[tutorUid] = {
        uid: tutorUid,
        roles: ['mentor'],
        credits: { balance: 0.30 },
      };

      mockCampaigns[campaignId] = {
        id: campaignId,
        mentorId: tutorUid,
        campaignStatus: 'processing',
        videoSkeletons: [
          { id: 'p1', marketingName: 'Pieza 1' },
          { id: 'p2', marketingName: 'Pieza 2' },
          { id: 'p3', marketingName: 'Pieza 3' },
          { id: 'p4', marketingName: 'Pieza 4' },
        ],
      };

      // Simulación del bucle de video worker (src/app/api/video/worker/route.ts L261-L279)
      const socials = mockCampaigns[campaignId].videoSkeletons;
      const completedPieces: string[] = [];
      let wasPausedForCredits = false;

      for (let i = 0; i < socials.length; i++) {
        const estimatedPieceCost = 0.15;
        const creditStatus = await checkSufficientCredits(tutorUid, estimatedPieceCost, 'mentor');

        if (!creditStatus.ok) {
          wasPausedForCredits = true;
          mockCampaigns[campaignId].campaignStatus = 'paused_insufficient_credits';
          mockCampaigns[campaignId].statusMessage = `Campaña pausada: créditos insuficientes en pieza ${i + 1} de ${socials.length}. Recarga saldo para continuar.`;
          break;
        }

        // Se procesa la pieza y se deduce el crédito
        completedPieces.push(socials[i].id);
        mockUsers[tutorUid].credits!.balance -= estimatedPieceCost;
      }

      // Verificaciones del comportamiento resiliente:
      expect(wasPausedForCredits).toBe(true);
      // Solo se procesaron las 2 primeras piezas
      expect(completedPieces).toEqual(['p1', 'p2']);
      // La campaña quedó formalmente en paused_insufficient_credits
      expect(mockCampaigns[campaignId].campaignStatus).toBe('paused_insufficient_credits');
      expect(mockCampaigns[campaignId].statusMessage).toContain('pieza 3 de 4');
      // El saldo no quedó en negativo
      expect(mockUsers[tutorUid].credits?.balance).toBeCloseTo(0, 5);
    });
  });

  describe('4. Deducción y Registro en ai_audit_logs ante Saldo Cero', () => {
    it('4.1 Si el usuario tiene saldo cero, deductCredits no corrompe y audita el consumo', async () => {
      mockUsers['tutor_audit_check'] = {
        uid: 'tutor_audit_check',
        roles: ['mentor'],
        credits: { balance: 0 },
      };

      const cost = { providerCost: 0.05, billedCost: 0.08 };
      const success = await deductCredits('tutor_audit_check', cost, 'emergency_ai_generation', 'mentor');

      expect(success).toBe(true);
      expect(mockAuditLogs).toHaveLength(1);
      expect(mockAuditLogs[0].action).toBe('emergency_ai_generation');
      expect(mockAuditLogs[0].amount).toBe(0.08);
      expect(mockAuditLogs[0].providerCost).toBe(0.05);
      expect(mockAuditLogs[0].profit).toBeCloseTo(0.03, 5);
    });
  });

  describe('5. Aislamiento Estricto: Tutor de Empresa usa Créditos de la Empresa (no individuales)', () => {
    it('5.1 Tutor corporativo con 0 créditos individuales usa los créditos de la empresa titular y descuenta de la empresa', async () => {
      const companyId = 'comp_acme';
      const ownerUid = 'empresa_owner_1';
      const tutorUid = 'tutor_corp_1';

      mockCompanies[companyId] = { id: companyId, ownerId: ownerUid, name: 'Academia ACME' };
      mockUsers[ownerUid] = {
        uid: ownerUid,
        roles: ['empresa', 'mentor'],
        companyId,
        companyRole: 'owner',
        subscription: {
          status: 'active',
          aiQuotas: { totalCredits: 2000, usedCredits: 10 },
        },
      };
      mockUsers[tutorUid] = {
        uid: tutorUid,
        roles: ['mentor', 'marketing'],
        companyId,
        companyRole: 'tutor',
        // Sin créditos ni suscripción propios
      };

      const check = await checkSufficientCredits(tutorUid, 0.001, 'mentor');
      expect(check.ok).toBe(true);
      expect(check.balance).toBe(1990);
      expect(check.billingUid).toBe(ownerUid);
      expect(check.isCorporateTutor).toBe(true);

      const deducted = await deductCredits(tutorUid, { providerCost: 0.1, billedCost: 0.15 }, 'generate_tutor_profile', 'mentor');
      expect(deducted).toBe(true);
      // Descontó de la empresa titular, NO del tutor individual
      expect(mockUsers[ownerUid].subscription?.aiQuotas?.usedCredits).toBeCloseTo(10.15, 5);
      expect(mockUsers[tutorUid].credits).toBeUndefined();
      // Auditoría trazable: actor = tutor, target = empresa, companyId presente
      expect(mockAuditLogs[0].actorUid).toBe(tutorUid);
      expect(mockAuditLogs[0].targetUid).toBe(ownerUid);
      expect(mockAuditLogs[0].companyId).toBe(companyId);
      expect(mockAuditLogs[0].isCorporateBilling).toBe(true);
    });

    it('5.2 Nunca mezcla saldos: si la empresa tiene 0 créditos, bloquea aunque el tutor tuviera saldo residual propio', async () => {
      const companyId = 'comp_empty';
      const ownerUid = 'empresa_sin_saldo';
      const tutorUid = 'tutor_corp_con_residual';

      mockCompanies[companyId] = { id: companyId, ownerId: ownerUid };
      mockUsers[ownerUid] = {
        uid: ownerUid,
        roles: ['empresa'],
        companyId,
        companyRole: 'owner',
        subscription: { status: 'active', aiQuotas: { totalCredits: 100, usedCredits: 100 } },
        credits: { balance: 0 },
      };
      mockUsers[tutorUid] = {
        uid: tutorUid,
        roles: ['mentor'],
        companyId,
        companyRole: 'tutor',
        credits: { balance: 500 }, // Residual que NO debe mezclarse
      };

      const check = await checkSufficientCredits(tutorUid, 0.001, 'mentor');
      expect(check.ok).toBe(false);
      expect(check.balance).toBe(0);
      expect(check.isCorporateTutor).toBe(true);
    });

    it('5.3 Alumno de un tutor corporativo escala la verificación y el cobro hasta la empresa titular', async () => {
      const companyId = 'comp_scale';
      const ownerUid = 'empresa_owner_scale';
      const tutorUid = 'tutor_corp_scale';
      const studentUid = 'alumno_corp_1';

      mockCompanies[companyId] = { id: companyId, ownerId: ownerUid };
      mockUsers[ownerUid] = {
        uid: ownerUid,
        roles: ['empresa', 'mentor'],
        companyId,
        companyRole: 'owner',
        subscription: { status: 'active', aiQuotas: { totalCredits: 50, usedCredits: 0 } },
      };
      mockUsers[tutorUid] = {
        uid: tutorUid,
        roles: ['mentor'],
        companyId,
        companyRole: 'tutor',
      };

      // En genkit.ts cuando un alumno llama con ownerUid = tutorUid:
      const check = await checkSufficientCredits(tutorUid, 1.0, 'mentor');
      expect(check.ok).toBe(true);
      expect(check.billingUid).toBe(ownerUid);

      const deducted = await deductCredits(studentUid, { providerCost: 0.2, billedCost: 0.3 }, 'student_chat', 'alumno', tutorUid);
      expect(deducted).toBe(true);
      expect(mockUsers[ownerUid].subscription?.aiQuotas?.usedCredits).toBeCloseTo(0.3, 5);
      expect(mockAuditLogs[0].actorUid).toBe(studentUid);
      expect(mockAuditLogs[0].targetUid).toBe(ownerUid);
    });
  });
});
