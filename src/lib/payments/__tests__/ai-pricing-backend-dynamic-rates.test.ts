import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── ESTADO EN MEMORIA PARA SIMULAR FIRESTORE ──
let firestoreDb: {
  config: Record<string, any>;
  users: Record<string, any>;
  ai_audit_logs: any[];
  dailyUsage: Record<string, any>;
} = {
  config: {},
  users: {},
  ai_audit_logs: [],
  dailyUsage: {},
};

// ── MOCKS DE FIREBASE ADMIN ──
vi.mock('@/firebase/admin', () => {
  const getAdminFirestoreMock = () => ({
    collection: (collName: string) => ({
      doc: (docId?: string) => ({
        get: vi.fn(async () => {
          if (collName === 'config' && docId === 'ai_pricing') {
            return {
              exists: Object.keys(firestoreDb.config).length > 0,
              data: () => firestoreDb.config,
            };
          }
          if (collName === 'users' && docId) {
            return {
              exists: !!firestoreDb.users[docId],
              data: () => firestoreDb.users[docId],
            };
          }
          return { exists: false, data: () => ({}) };
        }),
        set: vi.fn(async (data: any, options?: { merge?: boolean }) => {
          if (collName === 'config' && docId === 'ai_pricing') {
            firestoreDb.config = options?.merge ? { ...firestoreDb.config, ...data } : data;
          }
        }),
        collection: (subCollName: string) => ({
          doc: (subDocId?: string) => ({
            set: vi.fn(),
          }),
        }),
      }),
      orderBy: vi.fn(() => ({
        get: vi.fn(async () => {
          return {
            forEach: (cb: (doc: any) => void) => {
              firestoreDb.ai_audit_logs.forEach((log, idx) => {
                cb({
                  id: `log_${idx}`,
                  data: () => log,
                });
              });
            },
          };
        }),
      })),
      where: vi.fn(() => ({
        get: vi.fn(async () => {
          return {
            forEach: (cb: (doc: any) => void) => {
              firestoreDb.ai_audit_logs.forEach((log, idx) => {
                cb({
                  id: `log_${idx}`,
                  data: () => log,
                });
              });
            },
          };
        }),
      })),
    }),
    doc: (docPath: string) => {
      const parts = docPath.split('/');
      const coll = parts[0];
      const docId = parts[1];
      return {
        get: vi.fn(async () => {
          if (coll === 'config' && docId === 'ai_pricing') {
            return {
              exists: Object.keys(firestoreDb.config).length > 0,
              data: () => firestoreDb.config,
            };
          }
          return { exists: false, data: () => ({}) };
        }),
        set: vi.fn(async (data: any, options?: { merge?: boolean }) => {
          if (coll === 'config' && docId === 'ai_pricing') {
            firestoreDb.config = options?.merge ? { ...firestoreDb.config, ...data } : data;
          }
        }),
      };
    },
    batch: () => {
      const operations: Array<() => void> = [];
      return {
        set: (docRef: any, data: any) => {
          operations.push(() => {
            // Solo logs de auditoría global contienen 'profit' y 'targetUid'
            if (data.profit !== undefined && data.targetUid !== undefined) {
              firestoreDb.ai_audit_logs.push(data);
            }
          });
        },
        update: (docRef: any, data: any) => {
          operations.push(() => {
            // Simular actualización del usuario
            for (const [key, value] of Object.entries(data)) {
              if (key === 'subscription.aiQuotas.usedCredits') {
                const user = firestoreDb.users['tutor_target_1'];
                if (user?.subscription?.aiQuotas) {
                  user.subscription.aiQuotas.usedCredits += value as number;
                }
              }
              if (key === 'credits.balance') {
                const user = firestoreDb.users['tutor_target_1'];
                if (user?.credits) {
                  user.credits.balance += value as number;
                }
              }
            }
          });
        },
        commit: vi.fn(async () => {
          operations.forEach(op => op());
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
    serverTimestamp: vi.fn(() => ({ toDate: () => new Date('2026-11-30T15:00:00Z') })),
  },
}));

import {
  calculateGeminiCost,
  calculateTTSCost,
  calculateVideoCost,
  calculateImageCost,
  deductCredits,
  checkSufficientCredits,
} from '../credits';
import { saveAiPricingConfig, getAiConsumptionData, getAiConsumption24h } from '@/app/admin/ai-pricing/actions';

describe('Suite de Pruebas: Modificación Dinámica de Valores de IA y Comportamiento del Backend', () => {
  beforeEach(() => {
    firestoreDb = {
      config: {},
      users: {
        tutor_target_1: {
          uid: 'tutor_target_1',
          roles: ['mentor'],
          subscription: {
            planId: 'plan_pro',
            status: 'active',
            aiQuotas: {
              totalCredits: 100,
              usedCredits: 0,
            },
          },
          credits: {
            balance: 50,
          },
        },
      },
      ai_audit_logs: [],
      dailyUsage: {},
    };
  });

  it('1. Backend calcula correctamente tarifas base por defecto cuando no hay configuración previa en Firestore', async () => {
    // Texto (Gemini): $0.30 base + 30% markup = $0.39 por 1M tokens
    const geminiDefault = await calculateGeminiCost(1000000);
    expect(geminiDefault.providerCost).toBe(0.3);
    expect(geminiDefault.billedCost).toBe(0.39);

    // Audio (Edge-TTS): $2.00 base + 50% markup = $3.00 por 1M caracteres
    const ttsDefault = await calculateTTSCost(1000000, 'es-AR-TomasNeural');
    expect(ttsDefault.providerCost).toBe(2.0);
    expect(ttsDefault.billedCost).toBe(3.0);

    // Video (FFmpeg): $0.60 base + 50% markup = $0.90 por minuto (60s)
    const ffmpegDefault = await calculateVideoCost(60, 'ffmpeg');
    expect(ffmpegDefault.providerCost).toBe(0.6);
    expect(ffmpegDefault.billedCost).toBe(0.9);

    // Video (Omni): ($1.00 base * 1.10) + ($0.60 * 1.50) = 1.10 + 0.90 = $2.00 por minuto (60s)
    const omniDefault = await calculateVideoCost(60, 'omni');
    expect(omniDefault.providerCost).toBe(1.6);
    expect(omniDefault.billedCost).toBe(2.0);

    // Imagen (SDXL/Google): $3.00 base + 50% markup = $4.50 por 100 imágenes
    const imageDefault = await calculateImageCost(100);
    expect(imageDefault.providerCost).toBe(3.0);
    expect(imageDefault.billedCost).toBe(4.5);
  });

  it('2. Al modificar los valores de IA desde el Administrador (saveAiPricingConfig), el backend recalcula inmediatamente todas las tarifas', async () => {
    // El administrador aplica una nueva estructura de costos y márgenes en el panel
    const newConfig = {
      geminiPricePerMillionTokens: 0.50, // sube de 0.30 a 0.50
      geminiMarkupPercentage: 20, // 20% de margen -> $0.60
      edgeTtsPricePerMillionChars: 1.50, // baja base de 2.00 a 1.50
      edgeTtsMarkupPercentage: 100, // 100% de margen -> $3.00
      videoPricePerMinute: 0.80, // FFmpeg sube a 0.80
      videoMarkupPercentage: 25, // 25% margen -> $1.00
      omniPricePerMinute: 1.50, // Omni sube a 1.50
      omniMarkupPercentage: 20, // 20% margen -> $1.80 + FFmpeg($1.00) = $2.80
      imagePricePerHundred: 4.00, // Imagen sube a 4.00
      imageMarkupPercentage: 25, // 25% margen -> $5.00
    };

    const saveResult = await saveAiPricingConfig(newConfig);
    expect(saveResult.success).toBe(true);

    // Verificación 2.1: Texto (Gemini) con nueva tarifa
    const geminiUpdated = await calculateGeminiCost(1000000);
    expect(geminiUpdated.providerCost).toBe(0.5);
    expect(geminiUpdated.billedCost).toBe(0.6);

    // Verificación 2.2: Audio (Edge-TTS) con nueva tarifa
    const ttsUpdated = await calculateTTSCost(500000, 'mateo'); // 500k caracteres
    // 500.000 / 1.000.000 * 1.50 = 0.75 USD proveedor
    expect(ttsUpdated.providerCost).toBe(0.75);
    // 0.75 * (1 + 100/100) = 1.50 USD tutor
    expect(ttsUpdated.billedCost).toBe(1.5);

    // Verificación 2.3: Video FFmpeg con nueva tarifa
    const ffmpegUpdated = await calculateVideoCost(120, 'ffmpeg'); // 2 minutos
    // 2 min * 0.80 = 1.60 USD proveedor | 2 min * 1.00 = 2.00 USD tutor
    expect(ffmpegUpdated.providerCost).toBe(1.6);
    expect(ffmpegUpdated.billedCost).toBe(2.0);

    // Verificación 2.4: Video Omni con nueva tarifa
    const omniUpdated = await calculateVideoCost(60, 'omni'); // 1 minuto
    // Proveedor: 1.50 (Omni) + 0.80 (FFmpeg) = 2.30 USD
    expect(omniUpdated.providerCost).toBe(2.3);
    // Tutor: (1.50 * 1.20) + (0.80 * 1.25) = 1.80 + 1.00 = 2.80 USD
    expect(omniUpdated.billedCost).toBe(2.8);

    // Verificación 2.5: Imágenes con nueva tarifa
    const imageUpdated = await calculateImageCost(50); // 50 imágenes
    // 50 / 100 * 4.00 = 2.00 USD proveedor | 50 / 100 * 5.00 = 2.50 USD tutor
    expect(imageUpdated.providerCost).toBe(2.0);
    expect(imageUpdated.billedCost).toBe(2.5);
  });

  it('3. Deducción real de créditos aplica exactamente la tarifa recalculada y registra auditoría con margen correcto', async () => {
    // Establecer tarifa de TTS personalizada
    await saveAiPricingConfig({
      edgeTtsPricePerMillionChars: 2.00,
      edgeTtsMarkupPercentage: 50,
    });

    // Sintetizar 200.000 caracteres de guion de curso
    const ttsCost = await calculateTTSCost(200000, 'tomas');
    // 200k / 1M * 2.00 = 0.40 proveedor | 0.40 * 1.50 = 0.60 tutor
    expect(ttsCost.providerCost).toBe(0.4);
    expect(ttsCost.billedCost).toBe(0.6);

    // Ejecutar deducción en el backend
    const deductOk = await deductCredits('tutor_target_1', ttsCost, 'tts_edge_audio_generation', 'mentor');
    expect(deductOk).toBe(true);

    // Verificación de saldo del tutor: los créditos de suscripción deben haber disminuido en 0.60
    const tutorState = firestoreDb.users['tutor_target_1'];
    expect(tutorState.subscription.aiQuotas.usedCredits).toBe(0.6);

    // Verificación del log de auditoría (ai_audit_logs)
    expect(firestoreDb.ai_audit_logs).toHaveLength(1);
    const log = firestoreDb.ai_audit_logs[0];
    expect(log.action).toBe('tts_edge_audio_generation');
    expect(log.amount).toBe(0.6); // cobrado al tutor
    expect(log.providerCost).toBe(0.4); // costo servidor
    expect(log.profit).toBeCloseTo(0.2, 5); // margen de ganancia de plataforma
    expect(log.role).toBe('mentor');
  });

  it('4. Guard-rails de saldo (checkSufficientCredits) responden al incremento de tarifas bloqueando la acción si el saldo no alcanza', async () => {
    // Configurar usuario con saldo limitado: 2 créditos disponibles
    firestoreDb.users['tutor_limited'] = {
      uid: 'tutor_limited',
      subscription: {
        aiQuotas: {
          totalCredits: 2,
          usedCredits: 0,
        },
      },
      credits: { balance: 0 },
    };

    // Caso A: Con tarifa estándar de Omni ($2.00 por minuto), el tutor TIENE saldo para 1 minuto
    await saveAiPricingConfig({
      omniPricePerMinute: 1.00,
      omniMarkupPercentage: 10,
      videoPricePerMinute: 0.60,
      videoMarkupPercentage: 50,
    });
    const costBefore = await calculateVideoCost(60, 'omni');
    expect(costBefore.billedCost).toBe(2.0);

    const checkBefore = await checkSufficientCredits('tutor_limited', costBefore.billedCost);
    expect(checkBefore.ok).toBe(true);
    expect(checkBefore.balance).toBe(2);

    // Caso B: El administrador incrementa la tarifa de Omni a $2.80 por minuto
    await saveAiPricingConfig({
      omniPricePerMinute: 1.50,
      omniMarkupPercentage: 20,
      videoPricePerMinute: 0.80,
      videoMarkupPercentage: 25,
    });
    const costAfter = await calculateVideoCost(60, 'omni');
    expect(costAfter.billedCost).toBe(2.8);

    // El guard-rail evalúa contra la nueva tarifa y BLOQUEA de inmediato la generación
    const checkAfter = await checkSufficientCredits('tutor_limited', costAfter.billedCost);
    expect(checkAfter.ok).toBe(false);
    expect(checkAfter.balance).toBe(2);
  });

  it('5. Reportes administrativos agrupan adecuadamente el consumo registrado bajo las nuevas categorías (Audio TTS, etc.)', async () => {
    // Inyectar 3 transacciones simuladas en ai_audit_logs con fecha
    const fakeTimestamp = { toDate: () => new Date('2026-11-30T14:00:00Z') };
    firestoreDb.ai_audit_logs = [
      { action: 'ai_text_generation', amount: 0.50, timestamp: fakeTimestamp },
      { action: 'tts_edge_audio_generation', amount: 0.30, timestamp: fakeTimestamp },
      { action: 'video_omni_render', amount: 2.80, timestamp: fakeTimestamp },
    ];

    // Consulta de agregación diaria
    const dailyReport = await getAiConsumptionData();
    expect(dailyReport.success).toBe(true);
    expect(dailyReport.data).toBeDefined();

    const dayGroup = dailyReport.data?.find((d: any) => d.date === '2026-11-30');
    expect(dayGroup).toBeDefined();
    expect(dayGroup!['Texto (Gemini)']).toBe(0.5);
    expect(dayGroup!['Audio (TTS)']).toBe(0.3);
    expect(dayGroup!['Video (Omni)']).toBe(2.8);
    expect(dayGroup!['Total']).toBeCloseTo(3.6, 5);

    // Consulta de agregación en las últimas 24 horas
    const report24h = await getAiConsumption24h();
    expect(report24h.success).toBe(true);
    expect(report24h.data).toBeDefined();
    expect(report24h.data!['Texto (Gemini)']).toBe(0.5);
    expect(report24h.data!['Audio (TTS)']).toBe(0.3);
    expect(report24h.data!['Video (Omni)']).toBe(2.8);
    expect(report24h.data!['Total']).toBeCloseTo(3.6, 5);
  });
});
