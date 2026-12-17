import {
  getEffectiveLandingStatus,
  isAffiliateLanding,
  parseDateSafe,
  type LandingLifecycleItem,
  type LandingStatus,
} from '@/domain/sales-pages/landing-lifecycle';

export interface CampaignSelectableLanding extends LandingLifecycleItem {
  id: string;
  type?: string;
  title?: string;
  slug?: string;
  effectiveStatus: LandingStatus;
}

const STATUS_PRIORITY: Record<LandingStatus, number> = {
  activa: 4,
  programada: 3,
  pendiente: 2,
  expirada: 1,
  archivada: 0,
};

function normalizeLandingTitleKey(title: string | undefined, fallbackId: string): string {
  const clean = (title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return clean || `__id:${fallbackId}`;
}

function getCreatedAtMs(value: unknown): number {
  const d = parseDateSafe(value);
  return d ? d.getTime() : 0;
}

function isBetterCandidate(
  candidate: CampaignSelectableLanding,
  current: CampaignSelectableLanding,
): boolean {
  const pDiff = STATUS_PRIORITY[candidate.effectiveStatus] - STATUS_PRIORITY[current.effectiveStatus];
  if (pDiff !== 0) return pDiff > 0;
  return getCreatedAtMs(candidate.createdAt) > getCreatedAtMs(current.createdAt);
}

/**
 * Filtra y deduplica las landings seleccionables en la creación de campañas:
 * - Solo `landing_page` y `funnel` oficiales del mentor (excluye packs, videos y referidos).
 * - Excluye landings `archivada` o `expirada`.
 * - Para un mismo `courseId`, si existe al menos una landing `activa` o `programada`,
 *   oculta los borradores `pendiente` antiguos de ese mismo producto.
 * - Deduplica por `id` y por título normalizado conservando la de mayor prioridad/fecha.
 */
export function filterCampaignSelectableLandings<T extends LandingLifecycleItem & { type?: string }>(
  rawPages: readonly T[] | null | undefined,
  now: Date = new Date(),
): Array<T & { effectiveStatus: LandingStatus }> {
  if (!rawPages || rawPages.length === 0) return [];

  const eligible = new Map<string, T & CampaignSelectableLanding>();
  for (const page of rawPages) {
    if (!page?.id) continue;
    if (page.type !== 'landing_page' && page.type !== 'funnel') continue;
    if (isAffiliateLanding(page)) continue;

    const effectiveStatus = getEffectiveLandingStatus(page, now);
    if (effectiveStatus === 'archivada' || effectiveStatus === 'expirada') continue;

    const enriched = { ...page, effectiveStatus };
    const existing = eligible.get(page.id);
    if (!existing || isBetterCandidate(enriched, existing)) {
      eligible.set(page.id, enriched);
    }
  }

  const activeOrScheduledCourseIds = new Set<string>();
  for (const item of eligible.values()) {
    const cId = (item.courseId || item.productId || '').trim();
    if (cId && (item.effectiveStatus === 'activa' || item.effectiveStatus === 'programada')) {
      activeOrScheduledCourseIds.add(cId);
    }
  }

  const byTitle = new Map<string, T & CampaignSelectableLanding>();
  for (const item of eligible.values()) {
    const cId = (item.courseId || item.productId || '').trim();
    if (
      cId &&
      item.effectiveStatus === 'pendiente' &&
      activeOrScheduledCourseIds.has(cId)
    ) {
      continue;
    }

    const titleKey = `${cId}::${normalizeLandingTitleKey(item.title, item.id)}`;
    const existing = byTitle.get(titleKey);
    if (!existing || isBetterCandidate(item, existing)) {
      byTitle.set(titleKey, item);
    }
  }

  return Array.from(byTitle.values()).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
}
