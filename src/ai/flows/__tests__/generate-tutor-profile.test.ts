import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockAiGenerate = vi.fn();
const mockValidateApiKey = vi.fn();

vi.mock('../../genkit', () => ({
  ai: { generate: (...args: unknown[]) => mockAiGenerate(...args) },
  validateApiKey: () => mockValidateApiKey(),
}));

import { generateTutorProfile } from '../generate-tutor-profile';

describe('generateTutorProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('incluye aboutUs obligatorio en el schema de salida enviado a ai.generate', async () => {
    const sampleOutput = {
      headline: 'Potencia tu liderazgo estratégico',
      subheadline: 'Transformo equipos operativos en organizaciones autónomas de alto impacto.',
      mission: 'Despertar el liderazgo sostenible.',
      aboutUs: 'Mentor profesional especializado en liderazgo y gestión de equipos de alto rendimiento.',
      pilares: [
        { titulo: 'Liderazgo', descripcion: 'Visión y toma de decisiones.' },
        { titulo: 'Comunicación', descripcion: 'Feedback claro y transparente.' },
        { titulo: 'Ejecución', descripcion: 'Resultados medibles y sostenibles.' },
      ],
      badges: [
        { label: 'Mentoría Aplicada', description: 'Casos reales en equipo.' },
        { label: 'Acompañamiento Directo', description: 'Seguimiento continuo.' },
        { label: 'Impacto Sostenible', description: 'Capacidades duraderas.' },
      ],
      showStats: true,
      suggested_theme: 'professional-light',
    };

    mockAiGenerate.mockResolvedValue({ output: sampleOutput });

    const result = await generateTutorProfile('Tutor Demo', 'Bio de prueba del tutor', {}, false);
    expect(result.aboutUs).toBe(sampleOutput.aboutUs);
    expect(mockValidateApiKey).toHaveBeenCalledTimes(1);
    expect(mockAiGenerate).toHaveBeenCalledTimes(1);

    const callArg = mockAiGenerate.mock.calls[0][0] as {
      prompt: string;
      output: { schema: { safeParse: (v: unknown) => { success: boolean } } };
    };
    expect(callArg.prompt).toContain('Web de Marca Personal Premium');
    expect(callArg.output.schema.safeParse(sampleOutput).success).toBe(true);

    // Si falta aboutUs, el schema debe rechazar la salida
    const { aboutUs: _omitted, ...withoutAboutUs } = sampleOutput;
    expect(callArg.output.schema.safeParse(withoutAboutUs).success).toBe(false);
  });

  it('usa el prompt institucional corporativo cuando isEnterprise=true', async () => {
    mockAiGenerate.mockResolvedValue({ output: { headline: 'Academia' } });

    await generateTutorProfile('Academia Corp', 'Misión institucional', {}, true);

    const callArg = mockAiGenerate.mock.calls[0][0] as { prompt: string };
    expect(callArg.prompt).toContain('Portal Web Institucional de Alta Autoridad');
    expect(callArg.prompt).toContain('CLAUSTRO DE TUTORES');
  });
});
