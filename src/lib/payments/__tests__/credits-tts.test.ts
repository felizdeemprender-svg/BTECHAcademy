import { describe, expect, it, vi, beforeEach } from 'vitest';

let mockPricingData: Record<string, any> = {};

vi.mock('@/firebase/admin', () => ({
  adminDb: {
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue({
        get: vi.fn().mockImplementation(async () => ({
          data: () => mockPricingData,
        })),
      }),
    }),
    batch: vi.fn().mockReturnValue({
      set: vi.fn(),
      update: vi.fn(),
      commit: vi.fn().mockResolvedValue([]),
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: vi.fn((val: number) => val),
    serverTimestamp: vi.fn(() => new Date()),
  },
}));

import { calculateTTSCost } from '../credits';

describe('Gobernanza y Cobro Proporcional de TTS (Edge-TTS vs Comerciales)', () => {
  beforeEach(() => {
    mockPricingData = {};
  });

  it('1. Calcula proporcional de infraestructura para voz Edge-TTS con valores por defecto ($2.00 base + 50% markup)', async () => {
    // 10.000 caracteres con voz 'mateo' (Edge Neural)
    const cost = await calculateTTSCost(10000, 'mateo');

    // 10.000 / 1.000.000 * 2.00 = 0.02 USD (costo de infraestructura/servidor)
    expect(cost.providerCost).toBe(0.02);
    // 0.02 * (1 + 50/100) = 0.03 USD facturados al tutor (0.03 créditos)
    expect(cost.billedCost).toBe(0.03);
  });

  it('2. Reconoce voces neuronales con sufijo Neural o guion como Edge-TTS y aplica proporcional', async () => {
    const cost = await calculateTTSCost(50000, 'es-AR-TomasNeural');

    // 50.000 / 1.000.000 * 2.00 = 0.10 USD
    expect(cost.providerCost).toBe(0.1);
    // 0.10 * 1.50 = 0.15 USD
    expect(cost.billedCost).toBe(0.15);
  });

  it('3. Permite sobreescribir la tarifa proporcional de Edge-TTS desde Firestore (config/ai_pricing)', async () => {
    mockPricingData = {
      edgeTtsPricePerMillionChars: 1.00, // $1.00 USD base
      edgeTtsMarkupPercentage: 100, // 100% markup
    };

    const cost = await calculateTTSCost(20000, 'tomas');

    // 20.000 / 1.000.000 * 1.00 = 0.02 USD
    expect(cost.providerCost).toBe(0.02);
    // 0.02 * (1 + 100/100) = 0.04 USD
    expect(cost.billedCost).toBe(0.04);
  });

  it('4. Voces externas comerciales (ElevenLabs/Google) aplican la tarifa de proveedor comercial ($15 USD + 40% markup)', async () => {
    const cost = await calculateTTSCost(10000, 'rachel_elevenlabs', 'elevenlabs');

    // 10.000 / 1.000.000 * 15.00 = 0.15 USD
    expect(cost.providerCost).toBe(0.15);
    // 0.15 * (1 + 40/100) = 0.21 USD
    expect(cost.billedCost).toBe(0.21);
  });
});
