import { describe, expect, it, vi, beforeEach } from 'vitest';

const generateWithAuditingMock = vi.fn();

vi.mock('@/ai/genkit', () => ({
  generateWithAuditing: (...args: unknown[]) => generateWithAuditingMock(...args),
}));

import { generateInfographicContent } from '../generate-infographic-content';

describe('generateInfographicContent (Genkit + Auditoría de créditos)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('parsea JSON envuelto en bloques markdown y propaga identidad de facturación del tutor', async () => {
    generateWithAuditingMock.mockResolvedValue({
      text: `\`\`\`json
{
  "hook": "3 errores que frenan tu academia online",
  "caption": "Descubrí cómo ordenar tus ventas digitales sin improvisar.",
  "scenes": [
    {
      "archetype": "checklist",
      "durationSec": 6,
      "kicker": "DIAGNÓSTICO",
      "hook": "3 errores que frenan tu academia online",
      "highlightWord": "frenan",
      "items": [
        { "label": "No medir el origen de tus leads" },
        { "label": "Responder tarde cada consulta" },
        { "label": "Publicar sin estructura de embudo" }
      ],
      "proofLine": "Ordená tu sistema en una semana",
      "cta": "Guardá este reel"
    }
  ]
}
\`\`\``,
    });

    const out = await generateInfographicContent({
      courseTitle: 'Academia Digital Pro',
      funnelPhase: 'Diagnóstico',
      archetype: 'checklist',
      sceneCount: 1,
      language: 'es',
      tutorId: 'tutor-corp-42',
      tutorRole: 'mentor',
    });

    expect(out.scenes).toHaveLength(1);
    expect(out.scenes[0].archetype).toBe('checklist');
    expect(out.scenes[0].items).toHaveLength(3);
    expect(out.hook).toBe('3 errores que frenan tu academia online');

    // Validar que se pasa tutorId y actionName para aislamiento corporativo
    expect(generateWithAuditingMock).toHaveBeenCalledTimes(1);
    const [options, actionName, ownerUid] = generateWithAuditingMock.mock.calls[0];
    expect(actionName).toBe('infographic_content_generation');
    expect(ownerUid).toBe('tutor-corp-42');
    expect(options.context).toEqual({ uid: 'tutor-corp-42', role: 'mentor' });
  });

  it('incorpora el enlace real de la landing en el caption cuando se provee landingUrl', async () => {
    generateWithAuditingMock.mockResolvedValue({
      text: JSON.stringify({
        hook: 'Rediseñá tu futuro laboral',
        caption: 'Es hora de dejar de sobrevivir y empezar a diseñar tu futuro.',
        scenes: [
          {
            archetype: 'hero_spotlight',
            durationSec: 6,
            hook: 'Rediseñá tu futuro laboral',
            items: [{ label: 'Paso 1' }, { label: 'Paso 2' }, { label: 'Paso 3' }],
          },
        ],
      }),
    });

    const out = await generateInfographicContent({
      courseTitle: 'Rediseñarte',
      landingUrl: 'https://fastoria.com.ar/v/abc123',
      sceneCount: 1,
      language: 'es-AR',
      tutorId: 'tutor-1',
      tutorRole: 'mentor',
    });

    expect(out.caption).toContain('https://fastoria.com.ar/v/abc123');
  });

  it('genera un Reel continuo de 3 escenas asignando hook sin CTA, body sin CTA y cta solo al cierre', async () => {
    generateWithAuditingMock.mockResolvedValue({
      text: JSON.stringify({
        hook: 'Por qué perdés clientes sin darte cuenta',
        caption: 'Descubrí el método completo hoy.',
        scenes: [
          {
            archetype: 'hero_spotlight',
            durationSec: 6,
            hook: 'Por qué perdés clientes sin darte cuenta',
            items: [{ label: 'Señal 1' }, { label: 'Señal 2' }, { label: 'Señal 3' }],
            proofLine: 'Mirá la diferencia real',
            cta: 'Este CTA debe vaciarse en escena 1',
          },
          {
            archetype: 'comparison_table',
            durationSec: 6,
            hook: 'Improvisar vs sistema',
            tableHeaders: ['Área', 'Antes', 'Ahora'],
            tableRows: [
              { metric: 'Tiempo', leftValue: '10h', rightValue: '2h' },
              { metric: 'Ventas', leftValue: 'Irregular', rightValue: 'Predecible' },
            ],
            cta: 'Este CTA debe vaciarse en escena 2',
          },
          {
            archetype: 'stat_impact',
            durationSec: 6,
            hook: 'Resultados en 30 días',
            statValue: '+340%',
            statNumericEnd: 340,
            statDonutPercent: 88,
            statSeries: [20, 40, 65, 85, 100],
            proofLine: '+120 tutores ya lo aplican',
            cta: 'Inscribite hoy',
          },
        ],
      }),
    });

    const out = await generateInfographicContent({
      courseTitle: 'Sistema de Ventas',
      sceneArchetypes: ['hero_spotlight', 'comparison_table', 'stat_impact'],
      sceneCount: 3,
      language: 'es-AR',
      landingUrl: 'https://fastoria.com.ar/v/sistema',
      tutorId: 'tutor-1',
      tutorRole: 'mentor',
    });

    expect(out.scenes).toHaveLength(3);
    expect(out.scenes[0].sceneRole).toBe('hook');
    expect(out.scenes[0].sceneIndex).toBe(1);
    expect(out.scenes[0].sceneTotal).toBe(3);
    expect(out.scenes[0].cta).toBe('');

    expect(out.scenes[1].sceneRole).toBe('body');
    expect(out.scenes[1].sceneIndex).toBe(2);
    expect(out.scenes[1].cta).toBe('');

    expect(out.scenes[2].sceneRole).toBe('cta');
    expect(out.scenes[2].sceneIndex).toBe(3);
    expect(out.scenes[2].cta).toBe('Inscribite hoy');
    expect(out.caption).toContain('https://fastoria.com.ar/v/sistema');
  });

  it('recorta targetAudience y landingContext extensos sin fallar por ZodError', async () => {
    generateWithAuditingMock.mockResolvedValue({
      text: JSON.stringify({
        hook: 'Salí del estancamiento laboral',
        caption: 'Descubrí Rediseñarte hoy.',
        scenes: [
          {
            archetype: 'checklist',
            durationSec: 6,
            hook: 'Salí del estancamiento laboral',
            items: [{ label: 'Clave 1' }, { label: 'Clave 2' }, { label: 'Clave 3' }],
          },
        ],
      }),
    });

    const out = await generateInfographicContent({
      courseTitle: 'Rediseñarte: Reinventá tu realidad laboral',
      targetAudience: 'Profesional estancado '.repeat(80), // > 1600 chars
      landingContext: 'Contenido completo de la landing '.repeat(400), // > 12000 chars
      sceneCount: 1,
      language: 'es-AR',
      tutorId: 'tutor-1',
      tutorRole: 'mentor',
    });

    expect(out.scenes).toHaveLength(1);
    expect(out.hook).toBe('Salí del estancamiento laboral');
  });

  it('propaga error SALDO_INSUFICIENTE sin silenciarlo', async () => {
    generateWithAuditingMock.mockRejectedValue(new Error('SALDO_INSUFICIENTE: Sin créditos'));

    await expect(
      generateInfographicContent({
        courseTitle: 'Curso Finanzas',
        sceneCount: 1,
        language: 'es',
        tutorId: 'tutor-sin-saldo',
        tutorRole: 'mentor',
      }),
    ).rejects.toThrow('SALDO_INSUFICIENTE');
  });

  it('conserva landingUrl en las escenas aunque la IA devuelva su propio landingUrl en la 2da+ pieza', async () => {
    generateWithAuditingMock.mockResolvedValue({
      text: JSON.stringify({
        hook: 'Pieza 2 de validación social',
        caption: 'Mirá cómo funciona nuestro método.',
        scenes: [
          {
            archetype: 'stat_impact',
            durationSec: 6,
            hook: 'Pieza 2 de validación social',
            landingUrl: 'https://otro-dominio-alucinado.example/x',
            statValue: '+210%',
            statNumericEnd: 210,
            statDonutPercent: 84,
            statSeries: [25, 45, 70, 95],
            cta: 'Sumate ahora',
          },
        ],
      }),
    });

    const out = await generateInfographicContent({
      courseTitle: 'Develando la Pasión',
      funnelPhase: 'Validación Social',
      landingContext: 'Programa completo sobre propósito laboral',
      landingUrl: 'https://fastoria.com.ar/v/wLbAZoeRufJurbT7npk7',
      sceneCount: 1,
      language: 'es-AR',
      tutorId: 'tutor-1',
      tutorRole: 'mentor',
    });

    expect(out.scenes[0].landingUrl).toBe('https://fastoria.com.ar/v/wLbAZoeRufJurbT7npk7');
    expect(out.caption).toContain('https://fastoria.com.ar/v/wLbAZoeRufJurbT7npk7');
  });

  it('permite regenerar una única escena intermedia preservando storyContext, role body sin CTA y landingUrl', async () => {
    generateWithAuditingMock.mockResolvedValue({
      text: JSON.stringify({
        hook: 'Comparativa real del método',
        caption: 'Accedé al sistema.',
        scenes: [
          {
            archetype: 'comparison_table',
            durationSec: 6,
            hook: 'Comparativa real del método',
            tableHeaders: ['Área', 'Sin guía', 'Con método'],
            tableRows: [
              { metric: 'Foco', leftValue: 'Disperso', rightValue: 'Claro' },
              { metric: 'Ritmo', leftValue: 'Lento', rightValue: 'Constante' },
            ],
            cta: 'Este CTA no debe quedar en body',
          },
        ],
      }),
    });

    const out = await generateInfographicContent({
      courseTitle: 'Develando la Pasión',
      archetype: 'comparison_table',
      sceneArchetypes: ['comparison_table'],
      sceneRole: 'body',
      sceneIndex: 2,
      sceneTotal: 3,
      storyContext: 'Escena 1/3 (hook): "Por qué te estancás"\nEscena 3/3 (cta): "Entrá al programa"',
      landingContext: 'Landing oficial de Develando la Pasión',
      landingUrl: 'https://fastoria.com.ar/v/wLbAZoeRufJurbT7npk7',
      sceneCount: 1,
      language: 'es-AR',
      tutorId: 'tutor-1',
      tutorRole: 'mentor',
    });

    expect(out.scenes).toHaveLength(1);
    expect(out.scenes[0].sceneRole).toBe('body');
    expect(out.scenes[0].sceneIndex).toBe(2);
    expect(out.scenes[0].sceneTotal).toBe(3);
    expect(out.scenes[0].cta).toBe('');
    expect(out.scenes[0].landingUrl).toBe('https://fastoria.com.ar/v/wLbAZoeRufJurbT7npk7');
    const [genOpts] = generateWithAuditingMock.mock.calls[0];
    expect(genOpts.prompt).toContain('Escena 1/3 (hook)');
    expect(genOpts.prompt).toContain('https://fastoria.com.ar/v/wLbAZoeRufJurbT7npk7');
  });
});
