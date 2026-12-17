import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateWithAuditingMock = vi.fn();

vi.mock('@/ai/genkit', () => ({
  generateWithAuditing: (...args: unknown[]) => generateWithAuditingMock(...args),
}));

import { generateInfographicContent } from '@/ai/flows/generate-infographic-content';
import {
  composeTargetAudience,
  toggleAudienceSegment,
  type AudienceSegment,
} from '@/lib/marketing/audience-segments';
import { filterCampaignSelectableLandings } from '@/lib/marketing/campaign-landing-options';
import {
  resolveCampaignPieceFormat,
  resolveCampaignSocialProductionModes,
} from '@/lib/marketing/campaign-piece-format';
import {
  requireCompleteInfographicReel,
  resolveInfographicReelArchetypes,
} from '@/lib/marketing/infographic-reel';
import {
  buildCampaignStorageObjectPath,
  resolveCampaignStorageFolderNames,
} from '@/lib/video/campaign-storage-path';
import type { Campaign } from '@/domain/marketing/campaign';
import type { CampaignPatch, CampaignRepository } from '@/domain/marketing/campaign-repository';
import { updateCampaignTitle } from '@/domain/marketing/use-cases/update-campaign';
import { isOk } from '@/domain/shared/result';

class InMemoryCampaignRepo implements CampaignRepository {
  constructor(private readonly items: Map<string, Campaign>) {}

  async findById(id: string): Promise<Campaign | null> {
    return this.items.get(id) ?? null;
  }
  async listByMentor(): Promise<Campaign[]> {
    return [];
  }
  async create(): Promise<void> {}
  async update(id: string, patch: CampaignPatch): Promise<void> {
    const current = this.items.get(id);
    if (!current) return;
    this.items.set(id, { ...current, ...patch });
  }
  async remove(): Promise<void> {}
  async appendExecutionLogs(): Promise<void> {}
}

describe('Cross-Test: Campaña (Perfiles, Landings únicas, Reels infográficos, Referencia Landing, Título y Storage Drive)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('orquesta de punta a punta desde la selección única de landing hasta el renombrado y ruta en Drive', async () => {
    // 1. Filtrado y deduplicación de landings (Req #4)
    const selectable = filterCampaignSelectableLandings([
      {
        id: 'landing-pend',
        type: 'landing_page',
        title: 'Develando prueba',
        courseId: 'course-2aa',
        status: 'pendiente',
        isActive: false,
      },
      {
        id: 'landing-arch',
        type: 'landing_page',
        title: 'Develando la Pasión',
        courseId: 'course-2aa',
        status: 'archivada',
        isActive: false,
      },
      {
        id: 'landing-live',
        type: 'landing_page',
        title: 'Develando la Pasión',
        courseId: 'course-2aa',
        status: 'published',
        isActive: true,
      },
    ]);
    expect(selectable.map((l) => l.id)).toEqual(['landing-live']);
    const landingUrl = `https://fastoria.com.ar/v/${selectable[0].id}`;

    // 2. Selección múltiple de perfiles objetivo (Req #2)
    const segments: AudienceSegment[] = [
      { id: 'corp', label: 'Sector Corporativo', desc: 'Liderazgo y transición' },
      { id: 'pivot', label: 'Reconversión Laboral', desc: 'Cambio profesional sin perder ingresos' },
    ];
    let selectedIds = toggleAudienceSegment([], 'corp');
    selectedIds = toggleAudienceSegment(selectedIds, 'pivot');
    const combinedAudience = composeTargetAudience('', segments, selectedIds);
    expect(combinedAudience).toContain('Sector Corporativo');
    expect(combinedAudience).toContain('Reconversión Laboral');

    // 3. Asignación mixta de formatos de campaña con Reels Infográficos (Req #3)
    const timelineEvents = [
      {
        channels: ['Social'],
        socialSchedule: {
          instagram: [
            { format: 'Reel', time: '09:00' },
            { format: 'Story', time: '14:00' },
            { format: 'Reel', time: '19:00' },
            { format: 'Story', time: '21:00' },
          ],
          linkedin: [{ format: 'Document', time: '18:00' }],
        },
      },
    ];
    const modes = resolveCampaignSocialProductionModes(timelineEvents, 'auto');
    const infographicReels = [modes['0:instagram:0'], modes['0:instagram:2']].filter((m) => m === 'infographic');
    const infographicStories = [modes['0:instagram:1'], modes['0:instagram:3']].filter((m) => m === 'infographic');
    expect(infographicReels).toHaveLength(1);
    expect(infographicStories).toHaveLength(1);
    expect(modes['0:linkedin:0']).toBe('video');
    expect(resolveCampaignPieceFormat('Reel', true)).toBe('reel');

    const reelArchetypes = resolveInfographicReelArchetypes(
      ['hero_spotlight', 'comparison_table', 'stat_impact'],
      ['checklist', 'steps_3', 'hero_spotlight'],
      { sceneIndex: 2, archetype: 'before_after' },
    );
    expect(reelArchetypes).toEqual(['hero_spotlight', 'before_after', 'stat_impact']);

    // 4. Generación de 1ra y 2da pieza infográfica conservando landingUrl y contexto (Req #6 y #7)
    generateWithAuditingMock
      .mockResolvedValueOnce({
        text: JSON.stringify({
          hook: 'Descubrí tu propósito profesional',
          caption: 'Empezá hoy.',
          scenes: [
            { archetype: 'hero_spotlight', hook: 'Escena 1', items: [{ label: 'Paso 1' }, { label: 'Paso 2' }, { label: 'Paso 3' }], cta: 'Ver' },
            { archetype: 'before_after', hook: 'Escena 2', beforeItems: ['A1', 'A2', 'A3'], afterItems: ['D1', 'D2', 'D3'], cta: 'X' },
            { archetype: 'stat_impact', hook: 'Escena 3', statValue: '+85%', statNumericEnd: 85, statDonutPercent: 85, statSeries: [20, 40, 70, 95], cta: 'Inscribite hoy' },
          ],
        }),
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          hook: 'Casos reales en Develando la Pasión',
          caption: 'Segunda pieza de la campaña.',
          scenes: [
            {
              archetype: 'checklist',
              hook: '3 señales de cambio',
              landingUrl: 'https://dominio-erroneo.invalid',
              items: [{ label: 'S1' }, { label: 'S2' }, { label: 'S3' }],
              cta: 'Conocé la landing',
            },
          ],
        }),
      });

    const piece1 = await generateInfographicContent({
      courseTitle: 'Develando la Pasión',
      targetAudience: combinedAudience,
      landingContext: 'Programa insignia sobre vocación y estrategia',
      funnelPhase: 'Concientización',
      sceneArchetypes: reelArchetypes,
      sceneCount: 3,
      language: 'es-AR',
      landingUrl,
      tutorId: 'mentor-1',
      tutorRole: 'mentor',
    });
    const reelScenes = requireCompleteInfographicReel(piece1.scenes, 3);
    expect(reelScenes.map((s) => s.sceneRole)).toEqual(['hook', 'body', 'cta']);
    expect(reelScenes[0].landingUrl).toBe(landingUrl);

    const piece2 = await generateInfographicContent({
      courseTitle: 'Develando la Pasión',
      targetAudience: combinedAudience,
      landingContext: 'Programa insignia sobre vocación y estrategia',
      funnelPhase: 'Validación Social',
      archetype: 'checklist',
      sceneCount: 1,
      language: 'es-AR',
      landingUrl,
      tutorId: 'mentor-1',
      tutorRole: 'mentor',
    });
    expect(piece2.scenes[0].landingUrl).toBe(landingUrl);
    expect(piece2.caption).toContain(landingUrl);

    // 5. Edición de título de campaña y resolución exacta de carpetas en Drive (Req #1 y #5)
    const repo = new InMemoryCampaignRepo(
      new Map([
        [
          'camp-1',
          {
            id: 'camp-1',
            mentorId: 'mentor-1',
            title: 'Borrador Inicial',
            strategy: {
              strategyName: 'Lanzamiento Clásico',
              logic: 'Embudo 7 días',
              timeline: [{ day: 1, phase: 'Concientización', variantIndex: 0, action: 'Reel', channels: ['Social'] }],
            },
            startDate: '2026-12-17',
            autoPilot: true,
            status: 'active',
            progress: { sealed: 0, total: 3 },
            productionStatus: 'ready_to_publish',
            isActive: true,
            executionLogs: [],
            videoSkeletons: [],
          },
        ],
      ]),
    );

    const renameRes = await updateCampaignTitle(repo, {
      id: 'camp-1',
      title: 'Campaña Develando la Pasión 2026',
    });
    expect(isOk(renameRes)).toBe(true);
    const updated = await repo.findById('camp-1');
    expect(updated?.title).toBe('Campaña Develando la Pasión 2026');

    const folders = resolveCampaignStorageFolderNames(
      updated?.title,
      2,
      'Día 2: Validación Social (instagram - reel)',
      'instagram',
      'https://fastoria.com.ar',
    );
    expect(folders).toEqual({
      site: 'fastoria',
      campaigns: 'Campañas',
      campaign: 'Campaña Develando la Pasión 2026',
      platform: 'Instagram',
      day: 'Día 2',
      scene: 'Escena - Día 2_ Validación Social (instagram - reel)',
    });
    expect(buildCampaignStorageObjectPath(folders, 'reel-final.mp4')).toBe(
      'fastoria/Campañas/Campaña Develando la Pasión 2026/Instagram/Día 2/Escena - Día 2_ Validación Social (instagram - reel)/reel-final.mp4',
    );

    const testingFolders = resolveCampaignStorageFolderNames(
      updated?.title,
      2,
      'Día 2: Validación Social (instagram - reel)',
      'instagram',
      'https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app',
    );
    expect(testingFolders.site).toBe('fastoria_test');
    expect(resolveCampaignStorageFolderNames(updated?.title, 2, 'Pieza', 'instagram', 'http://localhost:9002').site).toBe(
      'fastoria dev',
    );
  });
});
