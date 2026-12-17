import { describe, expect, it } from 'vitest';

import { filterCampaignSelectableLandings } from '../campaign-landing-options';

describe('filterCampaignSelectableLandings', () => {
  const now = new Date('2026-12-17T12:00:00.000Z');

  it('excluye archivadas, expiradas, embajadores y packs legacy en la creación de campañas', () => {
    const pages = [
      { id: 'pack-1', type: 'campaign_pack', title: 'Pack viejo', isActive: true },
      { id: 'arch-1', type: 'landing_page', title: 'Develando Arch', status: 'archivada', isActive: false },
      { id: 'exp-1', type: 'landing_page', title: 'Promo Vencida', activeUntil: '2026-12-01T00:00:00.000Z', isActive: true },
      { id: 'ref-1', type: 'landing_page', title: 'Ref Embajador', referidoId: 'emb-1', isActive: true },
      { id: 'act-1', type: 'landing_page', title: 'Develando la Pasión', courseId: 'c1', status: 'published', isActive: true },
    ];

    const out = filterCampaignSelectableLandings(pages, now);
    expect(out.map((p) => p.id)).toEqual(['act-1']);
    expect(out[0].effectiveStatus).toBe('activa');
  });

  it('cuando un curso tiene landing activa y borradores pendientes antiguos, muestra solo la activa sin duplicar el producto', () => {
    const pages = [
      { id: 'draft-1', type: 'landing_page', title: 'Develando prueba', courseId: '2AA', status: 'pendiente', isActive: false },
      { id: 'live-1', type: 'landing_page', title: 'Develando la Pasión', courseId: '2AA', status: 'published', isActive: true },
      { id: 'draft-only', type: 'funnel', title: 'Nuevo Curso Borrador', courseId: 'c2', status: 'pendiente', isActive: false },
    ];

    const out = filterCampaignSelectableLandings(pages, now);
    expect(out.map((p) => p.id)).toEqual(['live-1', 'draft-only']);
  });

  it('deduplica landings con el mismo título normalizado priorizando activa y luego la más reciente', () => {
    const pages = [
      {
        id: 'old-p',
        type: 'landing_page',
        title: 'Rediseñarte:  Reinventá tu realidad',
        courseId: 'c-old',
        status: 'pendiente',
        createdAt: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'new-a',
        type: 'landing_page',
        title: 'Rediseñarte: Reinventá tu realidad',
        courseId: 'c-old',
        status: 'activa',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    const out = filterCampaignSelectableLandings(pages, now);
    expect(out.map((p) => p.id)).toEqual(['new-a']);
  });
});
