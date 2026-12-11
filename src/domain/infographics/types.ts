import { z } from 'zod';
import {
  getLandingStyle,
  LANDING_STYLES,
  resolveProfileBrand,
  resolveStyleBrand,
  type StyleBrand,
} from '@/lib/landing-styles';

export const InfographicArchetypeSchema = z.enum([
  'hero_spotlight',
  'comparison_table',
  'stat_impact',
  'steps_3',
  'checklist',
  // Mantenidos por retrocompatibilidad
  'mockup_showcase',
  'before_after',
]);

export type InfographicArchetype = z.infer<typeof InfographicArchetypeSchema>;

/** Las 5 variantes principales que expone cada estilo visual de campaña. */
export const CAMPAIGN_FIVE_VARIANTS: readonly InfographicArchetype[] = [
  'hero_spotlight',
  'comparison_table',
  'stat_impact',
  'steps_3',
  'checklist',
];

export const InfographicAspectRatioSchema = z.enum(['9:16', '4:5', '1:1', '16:9']);
export type InfographicAspectRatio = z.infer<typeof InfographicAspectRatioSchema>;

export interface InfographicAspectRatioMeta {
  id: InfographicAspectRatio;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  resolution: '1080x1920' | '1080x1350' | '1080x1080' | '1920x1080';
  desktopFormat: 'vertical' | 'portrait' | 'square' | 'horizontal';
  useCase: string;
}

export const INFOGRAPHIC_ASPECT_RATIOS: InfographicAspectRatioMeta[] = [
  {
    id: '9:16',
    label: '9:16 Vertical (Story / Reel)',
    shortLabel: '9:16',
    width: 1080,
    height: 1920,
    resolution: '1080x1920',
    desktopFormat: 'vertical',
    useCase: 'Stories, Reels, TikTok y YouTube Shorts',
  },
  {
    id: '4:5',
    label: '4:5 Feed Vertical (IG / LinkedIn)',
    shortLabel: '4:5',
    width: 1080,
    height: 1350,
    resolution: '1080x1350',
    desktopFormat: 'portrait',
    useCase: 'Feed vertical de Instagram, Carruseles y LinkedIn',
  },
  {
    id: '1:1',
    label: '1:1 Cuadrado (Feed / Post)',
    shortLabel: '1:1',
    width: 1080,
    height: 1080,
    resolution: '1080x1080',
    desktopFormat: 'square',
    useCase: 'Posts cuadrados en Instagram, Facebook y LinkedIn',
  },
  {
    id: '16:9',
    label: '16:9 Horizontal (YouTube / Web)',
    shortLabel: '16:9',
    width: 1920,
    height: 1080,
    resolution: '1920x1080',
    desktopFormat: 'horizontal',
    useCase: 'YouTube, LinkedIn Video, presentaciones y landings',
  },
];

export function parseInfographicAspectRatio(raw: unknown): InfographicAspectRatio {
  if (raw === '4:5' || raw === 'portrait' || raw === '1080x1350') return '4:5';
  if (raw === '1:1' || raw === 'square' || raw === '1080x1080') return '1:1';
  if (raw === '16:9' || raw === 'horizontal' || raw === 'landscape' || raw === '1920x1080') return '16:9';
  return '9:16';
}

export function resolveInfographicAspectRatioForSocial(social?: {
  type?: string;
  platform?: string;
  production_notes?: Record<string, any>;
} | null): InfographicAspectRatio {
  const explicit = social?.production_notes?.infographic_aspect_ratio;
  if (explicit && InfographicAspectRatioSchema.safeParse(explicit).success) {
    return explicit as InfographicAspectRatio;
  }
  const type = String(social?.type || '').toLowerCase();
  const platform = String(social?.platform || '').toLowerCase();
  if (type === 'horizontal' || type === 'landscape' || type === 'youtube_video' || (platform === 'youtube' && type !== 'short_video' && type !== 'story')) {
    return '16:9';
  }
  if (type === 'square' || type === 'single_post' || type === 'post') {
    return '1:1';
  }
  if (type === 'portrait_post' || ((type === 'carousel' || type === 'document') && (platform === 'instagram' || platform === 'linkedin'))) {
    return '4:5';
  }
  if (type === 'story' || type === 'short_video' || platform === 'tiktok') {
    return '9:16';
  }
  if (platform === 'facebook') return '1:1';
  if (platform === 'linkedin') return '4:5';
  return '9:16';
}

export const InfographicImageStyleSchema = z.enum([
  'realistic',
  'cartoon',
  '3d',
  'editorial',
]);
export type InfographicImageStyle = z.infer<typeof InfographicImageStyleSchema>;

export const InfographicSceneRoleSchema = z.enum([
  'standalone',
  'hook',
  'body',
  'cta',
]);
export type InfographicSceneRole = z.infer<typeof InfographicSceneRoleSchema>;

export const INFOGRAPHIC_SCENE_ROLE_META: Record<
  InfographicSceneRole,
  { label: string; shortDesc: string }
> = {
  standalone: {
    label: 'Única · Completa',
    shortDesc: 'Abre con gancho, desarrolla el valor y cierra con CTA en 1 escena.',
  },
  hook: {
    label: 'Apertura · Gancho',
    shortDesc: 'Frena el scroll e introduce la tensión o promesa (sin CTA de cierre).',
  },
  body: {
    label: 'Desarrollo · Valor',
    shortDesc: 'Profundiza con tabla, gráfico KPI, pasos o checklist manteniendo el hilo.',
  },
  cta: {
    label: 'Cierre · CTA',
    shortDesc: 'Remata la historia con prueba de autoridad y llamado a la acción.',
  },
};

export function resolveNarrativeRolesForSequence(totalScenes: number): InfographicSceneRole[] {
  const count = Math.max(1, Math.min(5, Math.floor(totalScenes) || 1));
  if (count === 1) return ['standalone'];
  if (count === 2) return ['hook', 'cta'];
  return Array.from({ length: count }, (_, idx) => {
    if (idx === 0) return 'hook';
    if (idx === count - 1) return 'cta';
    return 'body';
  });
}

export function resolveDefaultReelSequence(totalScenes: number): InfographicArchetype[] {
  const count = Math.max(1, Math.min(5, Math.floor(totalScenes) || 3));
  const defaultsByCount: Record<number, InfographicArchetype[]> = {
    1: ['hero_spotlight'],
    2: ['hero_spotlight', 'comparison_table'],
    3: ['hero_spotlight', 'comparison_table', 'stat_impact'],
    4: ['hero_spotlight', 'comparison_table', 'stat_impact', 'steps_3'],
    5: ['hero_spotlight', 'comparison_table', 'stat_impact', 'steps_3', 'checklist'],
  };
  return defaultsByCount[count] || defaultsByCount[3];
}

/**
 * Extrae las marcas DTCG privadas del tutor soportando tanto el documento raíz de `useAuth()`
 * (`profile.profile.brands`) como el subdocumento plano (`profile.brands` / `profile.myBrands`).
 */
export function extractTutorBrands(profile: any): StyleBrand[] {
  if (!profile || typeof profile !== 'object') return [];
  const nested = Array.isArray(profile?.profile?.brands) ? profile.profile.brands : [];
  const root = Array.isArray(profile?.brands) ? profile.brands : [];
  const legacy = Array.isArray(profile?.myBrands) ? profile.myBrands : [];
  const seen = new Set<string>();
  const combined: StyleBrand[] = [];
  for (const item of [...nested, ...root, ...legacy]) {
    if (item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim()) {
      const key = item.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item as StyleBrand);
      }
    }
  }
  return combined;
}

export function extractTutorActiveBrandName(profile: any): string | undefined {
  return (
    profile?.profile?.activeBrandName ||
    profile?.activeBrandName ||
    undefined
  );
}

export function extractTutorLogoUrl(profile: any, course?: any): string {
  return (
    course?.branding?.logoUrl ||
    profile?.profile?.branding?.logoUrl ||
    profile?.branding?.logoUrl ||
    profile?.logoUrl ||
    ''
  );
}

export const INFOGRAPHIC_IMAGE_STYLE_META: Record<
  InfographicImageStyle,
  { label: string; promptHint: string }
> = {
  realistic: {
    label: 'Fotografía Realista',
    promptHint: 'Fotografía profesional realista, iluminación cinematográfica natural, composición limpia para redes sociales',
  },
  cartoon: {
    label: 'Caricatura / Ilustración',
    promptHint: 'Ilustración estilo caricatura moderna vectorial, líneas expresivas, colores vibrantes y estéticos, sin texto incrustado',
  },
  '3d': {
    label: 'Render 3D Moderno',
    promptHint: 'Ilustración 3D isométrica moderna tipo estudio Blender/Octane, materiales suaves, iluminación de estudio, sin texto',
  },
  editorial: {
    label: 'Editorial / Revista',
    promptHint: 'Arte editorial minimalista estilo revista premium, textura sutil, encuadre equilibrado y elegante, sin texto',
  },
};

export const InfographicBrandTokensSchema = z.object({
  visualStyleId: z.string().default('editorial'),
  brandName: z.string().optional(),
  themeMode: z.enum(['light', 'dark', 'glass']).default('light'),
  primary: z.string().default('#3B2D86'),
  secondary: z.string().default('#6366F1'),
  accent: z.string().default('#D97706'),
  surface: z.string().default('#FBF7F2'),
  surfaceAlt: z.string().default('#F3ECE2'),
  text: z.string().default('#1C1917'),
  muted: z.string().default('#6B625B'),
  headingFont: z.string().default('Lexend, Inter, system-ui, sans-serif'),
  bodyFont: z.string().default('Inter, system-ui, sans-serif'),
  componentRadius: z.string().default('22px'),
  logoUrl: z.string().optional(),
  brandDisplayName: z.string().optional(),
});

export type InfographicBrandTokens = z.infer<typeof InfographicBrandTokensSchema>;

export const InfographicItemSchema = z.object({
  label: z.string().min(1).max(90),
  detail: z.string().max(140).optional(),
  icon: z.string().max(32).optional(),
});

export type InfographicItem = z.infer<typeof InfographicItemSchema>;

export const InfographicTableRowSchema = z.object({
  metric: z.string().min(1).max(60),
  leftValue: z.string().min(1).max(45),
  rightValue: z.string().min(1).max(45),
});

export type InfographicTableRow = z.infer<typeof InfographicTableRowSchema>;

export const InfographicSceneSpecSchema = z.object({
  archetype: InfographicArchetypeSchema,
  sceneRole: InfographicSceneRoleSchema.default('standalone'),
  sceneIndex: z.number().int().min(1).max(5).optional(),
  sceneTotal: z.number().int().min(1).max(5).optional(),
  durationSec: z.number().min(3).max(12).default(6),
  kicker: z.string().max(70).optional(),
  hook: z.string().min(3).max(130),
  highlightWord: z.string().max(45).optional(),
  cardTitle: z.string().max(90).optional(),
  cardSubtitle: z.string().max(140).optional(),
  // Imágenes editables dentro de la infografía (acopladas al logo y estilo)
  backgroundImageUrl: z.string().optional(),
  backgroundOverlayOpacity: z.number().min(0.15).max(0.95).default(0.72),
  heroImageUrl: z.string().optional(),
  imageStyle: InfographicImageStyleSchema.default('realistic'),
  showLogo: z.boolean().default(true),
  // Listas / Pasos / Checklist
  items: z.array(InfographicItemSchema).max(5).default([]),
  // Tabla comparativa animada
  tableHeaders: z.tuple([z.string(), z.string(), z.string()]).optional(),
  tableRows: z.array(InfographicTableRowSchema).max(5).optional(),
  // Antes vs Después
  beforeTitle: z.string().max(40).optional(),
  afterTitle: z.string().max(40).optional(),
  beforeItems: z.array(z.string().max(90)).max(4).optional(),
  afterItems: z.array(z.string().max(90)).max(4).optional(),
  // Gráficos y datos KPI
  statValue: z.string().max(24).optional(),
  statNumericEnd: z.number().optional(),
  statPrefix: z.string().max(8).optional(),
  statSuffix: z.string().max(12).optional(),
  statLabel: z.string().max(90).optional(),
  statSeries: z.array(z.number().min(5).max(100)).min(3).max(6).optional(),
  statDonutPercent: z.number().min(5).max(100).optional(),
  proofLine: z.string().max(110).optional(),
  cta: z.string().max(70).optional(),
});

export type InfographicSceneSpec = z.infer<typeof InfographicSceneSpecSchema>;

export const InfographicRenderPayloadSchema = z.object({
  spec: InfographicSceneSpecSchema,
  brand: InfographicBrandTokensSchema.default({}),
  aspectRatio: InfographicAspectRatioSchema.default('9:16'),
});

export type InfographicRenderPayload = z.infer<typeof InfographicRenderPayloadSchema>;

export interface ArchetypeMeta {
  id: InfographicArchetype;
  label: string;
  shortDesc: string;
  defaultDurationSec: number;
  recommendedFor: string;
  supportsHeroImage?: boolean;
}

export const INFOGRAPHIC_ARCHETYPE_META: Record<InfographicArchetype, ArchetypeMeta> = {
  hero_spotlight: {
    id: 'hero_spotlight',
    label: 'Visual Protagonista + Claves',
    shortDesc: 'Imagen destacada (realista, caricatura o 3D) acoplada al logo + puntos clave.',
    defaultDurationSec: 6,
    recommendedFor: 'Presentación de producto/servicio, autoridad visual y oferta',
    supportsHeroImage: true,
  },
  comparison_table: {
    id: 'comparison_table',
    label: 'Tabla Comparativa Animada',
    shortDesc: 'Matriz de columnas y filas con entrada secuencial (antes vs. método o planes).',
    defaultDurationSec: 7,
    recommendedFor: 'Diferenciación, objeciones y comparación de resultados',
  },
  stat_impact: {
    id: 'stat_impact',
    label: 'Gráfico KPI + Curva y Donut',
    shortDesc: 'Cifra animada con barras, tendencia SVG y porcentaje circular.',
    defaultDurationSec: 6,
    recommendedFor: 'Autoridad cuantitativa, casos de éxito y métricas',
  },
  steps_3: {
    id: 'steps_3',
    label: 'Proceso en 3 Pasos',
    shortDesc: 'Timeline vertical escalonado con conector animado y cierre.',
    defaultDurationSec: 7,
    recommendedFor: 'Educación, metodología y hoja de ruta',
  },
  checklist: {
    id: 'checklist',
    label: 'Checklist Diagnóstico',
    shortDesc: '3 a 4 señales o beneficios con check progresivo y CTA.',
    defaultDurationSec: 6,
    recommendedFor: 'Diagnóstico rápido, captación y engagement',
  },
  mockup_showcase: {
    id: 'mockup_showcase',
    label: 'Mockup de Oferta',
    shortDesc: 'Tarjeta central con cabecera editorial, beneficios y CTA.',
    defaultDurationSec: 6,
    recommendedFor: 'Cierre y lanzamiento directo',
    supportsHeroImage: true,
  },
  before_after: {
    id: 'before_after',
    label: 'Antes vs. Después',
    shortDesc: 'Contraste vertical directo entre error habitual y sistema.',
    defaultDurationSec: 6,
    recommendedFor: 'Dolor y transformación',
  },
};

export const INFOGRAPHIC_ARCHETYPES: ArchetypeMeta[] = CAMPAIGN_FIVE_VARIANTS.map(
  (id) => INFOGRAPHIC_ARCHETYPE_META[id],
);

export const ALL_INFOGRAPHIC_ARCHETYPES: ArchetypeMeta[] = Object.values(INFOGRAPHIC_ARCHETYPE_META);

export function getInfographicDimensions(aspectRatio: InfographicAspectRatio = '9:16'): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '4:5':
      return { width: 1080, height: 1350 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '16:9':
      return { width: 1920, height: 1080 };
    case '9:16':
    default:
      return { width: 1080, height: 1920 };
  }
}

export function getInfographicResolution(
  aspectRatio: InfographicAspectRatio = '9:16',
): '1080x1920' | '1080x1350' | '1080x1080' | '1920x1080' {
  const meta = INFOGRAPHIC_ASPECT_RATIOS.find((item) => item.id === aspectRatio);
  return meta ? meta.resolution : '1080x1920';
}

export function getInfographicDesktopFormat(
  aspectRatio: InfographicAspectRatio = '9:16',
): 'vertical' | 'portrait' | 'square' | 'horizontal' {
  const meta = INFOGRAPHIC_ASPECT_RATIOS.find((item) => item.id === aspectRatio);
  return meta ? meta.desktopFormat : 'vertical';
}

export function createDefaultInfographicSpec(
  archetype: InfographicArchetype,
  overrides: Partial<InfographicSceneSpec> = {},
): InfographicSceneSpec {
  const baseByArchetype: Record<InfographicArchetype, InfographicSceneSpec> = {
    hero_spotlight: {
      archetype: 'hero_spotlight',
      sceneRole: 'standalone',
      durationSec: 6,
      kicker: 'NUEVA PROPUESTA',
      hook: 'Transformá tu conocimiento en un sistema de ventas predecible',
      highlightWord: 'predecible',
      cardTitle: 'Lo que vas a lograr',
      cardSubtitle: 'Acompañamiento real + recursos listos para aplicar',
      backgroundOverlayOpacity: 0.72,
      imageStyle: 'realistic',
      showLogo: true,
      items: [
        { label: 'Oferta irresistible en 48 horas', detail: 'Posicionamiento claro frente a tu competencia' },
        { label: 'Embudo automatizado de captación', detail: 'Landing + seguimiento activo sin improvisar' },
        { label: 'Métricas reales cada semana', detail: 'Escalá lo que convierte' },
      ],
      proofLine: '+120 profesionales ya aplican este método',
      cta: 'Conocé el programa completo',
    },
    comparison_table: {
      archetype: 'comparison_table',
      sceneRole: 'standalone',
      durationSec: 7,
      kicker: 'COMPARATIVA REAL',
      hook: 'Improvisar contenido vs. trabajar con sistema',
      highlightWord: 'con sistema',
      backgroundOverlayOpacity: 0.75,
      imageStyle: 'editorial',
      showLogo: true,
      tableHeaders: ['Variable', 'Sin Método', 'Con Sistema'],
      tableRows: [
        { metric: 'Tiempo semanal', leftValue: '12+ horas', rightValue: '2 horas' },
        { metric: 'Seguimiento', leftValue: 'Manual', rightValue: 'Automático 24/7' },
        { metric: 'Conversión', leftValue: 'Impredecible', rightValue: 'Medible x3' },
        { metric: 'Identidad', leftValue: 'Genérica', rightValue: 'Marca propia' },
      ],
      items: [],
      proofLine: 'La diferencia no es trabajar más, es estructurar mejor',
      cta: 'Pedí tu diagnóstico hoy',
    },
    stat_impact: {
      archetype: 'stat_impact',
      sceneRole: 'standalone',
      durationSec: 6,
      kicker: 'IMPACTO COMPROBADO',
      hook: 'Lo que pasa cuando ordenás tu embudo y seguimiento',
      highlightWord: 'ordenás tu embudo',
      backgroundOverlayOpacity: 0.74,
      imageStyle: '3d',
      showLogo: true,
      statValue: '+340%',
      statNumericEnd: 340,
      statPrefix: '+',
      statSuffix: '%',
      statLabel: 'Incremento promedio en tasa de respuesta de leads',
      statSeries: [22, 34, 48, 66, 84, 100],
      statDonutPercent: 86,
      items: [
        { label: 'Menor tiempo de producción semanal' },
        { label: 'Seguimiento automático desde el minuto uno' },
      ],
      proofLine: 'Basado en campañas activas con seguimiento automatizado',
      cta: 'Descubrí cómo aplicarlo a tu academia',
    },
    steps_3: {
      archetype: 'steps_3',
      sceneRole: 'standalone',
      durationSec: 7,
      kicker: 'MÉTODO EN 3 PASOS',
      hook: 'Cómo lanzar tu próximo curso sin quemarte en el intento',
      highlightWord: 'próximo curso',
      backgroundOverlayOpacity: 0.74,
      imageStyle: 'editorial',
      showLogo: true,
      items: [
        { label: 'Validá el dolor principal', detail: 'Definí una promesa concreta y medible en 1 frase.' },
        { label: 'Activá tu página + seguimiento', detail: 'Capturá interesados y acompañalos automáticamente.' },
        { label: 'Publicá piezas de alto impacto', detail: 'Alterná diagnóstico, tabla, datos y oferta directa.' },
      ],
      proofLine: 'Simple, replicable y listo para escalar',
      cta: 'Empezá hoy con el paso 1',
    },
    checklist: {
      archetype: 'checklist',
      sceneRole: 'standalone',
      durationSec: 6,
      kicker: 'DIAGNÓSTICO RÁPIDO',
      hook: '4 señales de que estás perdiendo ventas cada semana',
      highlightWord: 'perdiendo ventas',
      backgroundOverlayOpacity: 0.74,
      imageStyle: 'cartoon',
      showLogo: true,
      items: [
        { label: 'Publicás contenido pero no llegan consultas calificadas' },
        { label: 'Respondés siempre las mismas dudas manualmente' },
        { label: 'Tu propuesta se ve igual a la de tu competencia' },
        { label: 'No medís qué pieza realmente genera alumnos' },
      ],
      proofLine: 'Si marcaste 2 o más, necesitás ordenar tu sistema',
      cta: 'Guardá este reel y revisá tu estrategia',
    },
    mockup_showcase: {
      archetype: 'mockup_showcase',
      sceneRole: 'standalone',
      durationSec: 6,
      kicker: 'PROGRAMA ESTRATÉGICO',
      hook: 'Construí un sistema predecible de clientes en 30 días',
      highlightWord: 'predecible',
      cardTitle: 'Hoja de Ruta Completa',
      cardSubtitle: 'Acompañamiento paso a paso + plantillas listas para usar',
      backgroundOverlayOpacity: 0.74,
      imageStyle: 'realistic',
      showLogo: true,
      items: [
        { label: 'Diagnóstico 1 a 1 de tu oferta actual', detail: 'Claridad en menos de 48 horas' },
        { label: 'Embudo de captación automatizado', detail: 'Landing + seguimiento sin fricción' },
        { label: 'Métricas semanales de conversión', detail: 'Decisiones con datos reales' },
      ],
      proofLine: '+120 profesionales ya aplican este método',
      cta: 'Pedí el acceso en el link de la bio',
    },
    before_after: {
      archetype: 'before_after',
      sceneRole: 'standalone',
      durationSec: 6,
      kicker: 'CAMBIO DE ENFOQUE',
      hook: 'De improvisar publicaciones a vender con método',
      highlightWord: 'con método',
      backgroundOverlayOpacity: 0.74,
      imageStyle: 'cartoon',
      showLogo: true,
      beforeTitle: 'ANTES (Improvisando)',
      afterTitle: 'DESPUÉS (Con Sistema)',
      beforeItems: [
        'Horas diseñando sin retorno claro',
        'Mensajes sin seguimiento ni orden',
        'Ingresos impredecibles mes a mes',
      ],
      afterItems: [
        'Piezas alineadas a cada fase del embudo',
        'Automatizaciones activas 24/7',
        'Flujo constante de alumnos nuevos',
      ],
      items: [],
      proofLine: 'La diferencia no es trabajar más, es estructurar mejor',
      cta: 'Conocé el paso a paso completo',
    },
  };

  return InfographicSceneSpecSchema.parse({
    ...baseByArchetype[archetype],
    ...overrides,
    archetype,
  });
}

export function resolveDefaultArchetypeForPhase(
  funnelPhase?: string,
  pieceIndex?: number,
): InfographicArchetype {
  const normalized = (funnelPhase || '').toLowerCase();
  if (normalized.includes('cierre') || normalized.includes('oferta') || normalized.includes('venta') || normalized.includes('lanzamiento')) {
    return 'hero_spotlight';
  }
  if (normalized.includes('dolor') || normalized.includes('objec') || normalized.includes('problema') || normalized.includes('contraste') || normalized.includes('compar')) {
    return 'comparison_table';
  }
  if (normalized.includes('autoridad') || normalized.includes('prueba') || normalized.includes('caso') || normalized.includes('dato') || normalized.includes('resultado')) {
    return 'stat_impact';
  }
  if (normalized.includes('metodo') || normalized.includes('método') || normalized.includes('proceso') || normalized.includes('valor') || normalized.includes('educa')) {
    return 'steps_3';
  }
  if (typeof pieceIndex === 'number' && pieceIndex >= 0) {
    return CAMPAIGN_FIVE_VARIANTS[pieceIndex % CAMPAIGN_FIVE_VARIANTS.length];
  }
  return 'checklist';
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

function sanitizeHex(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

/**
 * Resuelve tokens de marca de la infografía usando la MISMA lógica DTCG del sistema de Brands
 * (`resolveProfileBrand` + `resolveStyleBrand` + `branding.logoUrl`).
 */
export function resolveInfographicBrandFromSystem(params: {
  visualStyleId?: string | null;
  brandName?: string | null;
  profile?: any;
  course?: any;
  fallbackBrandColors?: { primary?: string; secondary?: string; accent?: string } | null;
  logoUrlOverride?: string | null;
}): InfographicBrandTokens {
  const styleObj =
    getLandingStyle(params.visualStyleId || '') ||
    getLandingStyle('editorial') ||
    LANDING_STYLES[0];
  const styleId = styleObj?.id || 'editorial';

  const ownBrands: StyleBrand[] = extractTutorBrands(params.profile);
  const activeProfileBrandName = extractTutorActiveBrandName(params.profile);
  let chosenBrand: StyleBrand | null = null;
  let explicitBrandSelected = false;

  if (params.brandName) {
    chosenBrand =
      ownBrands.find((b) => b?.name?.toLowerCase() === params.brandName!.toLowerCase()) ||
      resolveStyleBrand(styleObj, params.brandName);
    explicitBrandSelected = Boolean(chosenBrand);
  }
  if (!chosenBrand && params.course?.brandName) {
    chosenBrand = ownBrands.find((b) => b?.name === params.course.brandName) || null;
    explicitBrandSelected = Boolean(chosenBrand);
  }
  if (!chosenBrand) {
    const profileBrand =
      (activeProfileBrandName
        ? ownBrands.find((b) => b?.name?.toLowerCase() === activeProfileBrandName.toLowerCase())
        : null) ||
      ownBrands[0] ||
      resolveProfileBrand(params.profile?.profile || params.profile);
    chosenBrand = profileBrand || resolveStyleBrand(styleObj);
  }

  const themeMode: 'light' | 'dark' | 'glass' =
    chosenBrand?.tokens?.themeMode ||
    styleObj?.tokens?.themeMode ||
    (styleId === 'executive-dark' || styleId === 'tech-b2b' ? 'dark' : 'light');

  const isDark = themeMode === 'dark';
  const hasExplicitFallback = Boolean(
    params.fallbackBrandColors &&
      (params.fallbackBrandColors.primary || params.fallbackBrandColors.accent || params.fallbackBrandColors.secondary),
  );
  const useFallbackFirst = !explicitBrandSelected && hasExplicitFallback;

  const primary = sanitizeHex(
    useFallbackFirst
      ? params.fallbackBrandColors?.primary || chosenBrand?.palette?.primary || params.profile?.branding?.primaryColor
      : chosenBrand?.palette?.primary || params.fallbackBrandColors?.primary || params.profile?.branding?.primaryColor,
    isDark ? '#818CF8' : '#3B2D86',
  );
  const secondary = sanitizeHex(
    useFallbackFirst
      ? params.fallbackBrandColors?.secondary || chosenBrand?.palette?.secondary
      : chosenBrand?.palette?.secondary || params.fallbackBrandColors?.secondary,
    isDark ? '#38BDF8' : '#6366F1',
  );
  const accent = sanitizeHex(
    useFallbackFirst
      ? params.fallbackBrandColors?.accent || chosenBrand?.palette?.accent
      : chosenBrand?.palette?.accent || params.fallbackBrandColors?.accent,
    isDark ? '#F59E0B' : '#D97706',
  );

  const surfaceDefaultsByStyle: Record<string, { surface: string; surfaceAlt: string; text: string; muted: string }> = {
    'executive-dark': { surface: '#090D16', surfaceAlt: '#131B2E', text: '#F8FAFC', muted: '#94A3B8' },
    'tech-b2b': { surface: '#0B1120', surfaceAlt: '#162033', text: '#F1F5F9', muted: '#94A3B8' },
    'luxury-serif': { surface: '#14110F', surfaceAlt: '#211C18', text: '#FAF6F0', muted: '#B8ADA1' },
    'flash-sale': { surface: '#FFFDF5', surfaceAlt: '#FEF3C7', text: '#111827', muted: '#4B5563' },
    'launch-countdown': { surface: '#0F1020', surfaceAlt: '#1B1D36', text: '#FFFFFF', muted: '#A5B4FC' },
    corporate: { surface: '#F8FAFC', surfaceAlt: '#EEF2F7', text: '#0F172A', muted: '#475569' },
    'modern-clean': { surface: '#FFFFFF', surfaceAlt: '#F4F4F5', text: '#18181B', muted: '#52525B' },
    editorial: { surface: '#FBF7F2', surfaceAlt: '#F3ECE2', text: '#1C1917', muted: '#6B625B' },
    classic: { surface: '#FAF8F5', surfaceAlt: '#EFE9E1', text: '#1F2937', muted: '#6B7280' },
    dharma: { surface: '#FAF5EF', surfaceAlt: '#F1E6D8', text: '#292524', muted: '#78716C' },
  };

  const paletteSurface =
    surfaceDefaultsByStyle[styleId] ||
    (isDark
      ? { surface: '#0B0F19', surfaceAlt: '#151C2C', text: '#F8FAFC', muted: '#94A3B8' }
      : { surface: '#FBF7F2', surfaceAlt: '#F3ECE2', text: '#1C1917', muted: '#6B625B' });

  const resolvedSurface = isDark
    ? {
        surface: paletteSurface.surface.startsWith('#F') || paletteSurface.surface === '#FFFFFF' ? '#0B0F19' : paletteSurface.surface,
        surfaceAlt: paletteSurface.surfaceAlt.startsWith('#F') || paletteSurface.surfaceAlt.startsWith('#E') ? '#151C2C' : paletteSurface.surfaceAlt,
        text: '#F8FAFC',
        muted: '#94A3B8',
      }
    : paletteSurface;

  const headingFont =
    chosenBrand?.typography?.headingFont ||
    (styleId === 'luxury-serif' || styleId === 'editorial' || styleId === 'dharma'
      ? 'Georgia, "Times New Roman", serif'
      : 'Lexend, Inter, system-ui, sans-serif');
  const bodyFont = chosenBrand?.typography?.bodyFont || 'Inter, system-ui, sans-serif';
  const componentRadius = chosenBrand?.tokens?.componentRadius || (styleId === 'corporate' ? '14px' : '24px');

  const logoUrl =
    (params.logoUrlOverride !== undefined ? params.logoUrlOverride : undefined) ??
    extractTutorLogoUrl(params.profile, params.course);

  const brandDisplayName =
    params.course?.branding?.brandName ||
    chosenBrand?.name ||
    params.profile?.displayName ||
    '';

  return InfographicBrandTokensSchema.parse({
    visualStyleId: styleId,
    brandName: chosenBrand?.name,
    themeMode,
    primary,
    secondary,
    accent,
    surface: resolvedSurface.surface,
    surfaceAlt: resolvedSurface.surfaceAlt,
    text: resolvedSurface.text,
    muted: resolvedSurface.muted,
    headingFont,
    bodyFont,
    componentRadius,
    logoUrl: logoUrl || undefined,
    brandDisplayName: brandDisplayName || undefined,
  });
}

/** Alias de retrocompatibilidad para llamadas existentes con solo brandColors. */
export function resolveBrandTokensFromPalette(
  brandColors?: { primary?: string; secondary?: string; accent?: string } | null,
  fallbackPrimary?: string,
  extra?: { visualStyleId?: string; brandName?: string; profile?: any; course?: any; logoUrl?: string },
): InfographicBrandTokens {
  return resolveInfographicBrandFromSystem({
    visualStyleId: extra?.visualStyleId,
    brandName: extra?.brandName,
    profile: extra?.profile,
    course: extra?.course,
    fallbackBrandColors: brandColors || (fallbackPrimary ? { primary: fallbackPrimary } : null),
    logoUrlOverride: extra?.logoUrl,
  });
}

// ── Codificación base64url segura para Browser + Node ─────────────────────────

export function encodeInfographicPayload(payload: InfographicRenderPayload): string {
  const json = JSON.stringify(InfographicRenderPayloadSchema.parse(payload));
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(json, 'utf-8').toString('base64url');
  }
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function stripNullish(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map(stripNullish).filter((v) => v !== undefined);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = stripNullish(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  }
  return value;
}

function clampStr(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

/**
 * Normaliza un payload de infografía de forma tolerante para que un campo editado
 * (texto ligeramente largo, celda vacía o null proveniente de Firestore) NUNCA
 * provoque el descarte de los datos reales, imágenes o brand del usuario.
 */
export function normalizeInfographicRenderPayload(raw: unknown): InfographicRenderPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleaned = stripNullish(raw) as Record<string, any>;
  const direct = InfographicRenderPayloadSchema.safeParse(cleaned);
  if (direct.success) return direct.data;

  const rawSpec = (cleaned.spec && typeof cleaned.spec === 'object' ? cleaned.spec : null) as Record<string, any> | null;
  if (!rawSpec) return null;

  const archCheck = InfographicArchetypeSchema.safeParse(rawSpec.archetype);
  const archetype: InfographicArchetype = archCheck.success ? archCheck.data : 'hero_spotlight';
  const baseSpec = createDefaultInfographicSpec(archetype);

  const sanitizedItems = Array.isArray(rawSpec.items)
    ? rawSpec.items
        .map((it: any) => {
          const label = clampStr(it?.label, 90);
          if (!label) return null;
          return {
            label,
            detail: clampStr(it?.detail, 140),
            icon: clampStr(it?.icon, 32),
          };
        })
        .filter(Boolean)
        .slice(0, 5)
    : baseSpec.items;

  const sanitizedRows = Array.isArray(rawSpec.tableRows)
    ? rawSpec.tableRows
        .map((r: any) => {
          const metric = clampStr(r?.metric, 60);
          const leftValue = clampStr(r?.leftValue, 45);
          const rightValue = clampStr(r?.rightValue, 45);
          if (!metric && !leftValue && !rightValue) return null;
          return {
            metric: metric || '-',
            leftValue: leftValue || '-',
            rightValue: rightValue || '-',
          };
        })
        .filter(Boolean)
        .slice(0, 5)
    : baseSpec.tableRows;

  const sanitizedHeaders: [string, string, string] | undefined =
    Array.isArray(rawSpec.tableHeaders) && rawSpec.tableHeaders.length >= 3
      ? [
          clampStr(rawSpec.tableHeaders[0], 30) || 'Variable',
          clampStr(rawSpec.tableHeaders[1], 30) || 'Sin Método',
          clampStr(rawSpec.tableHeaders[2], 30) || 'Con Sistema',
        ]
      : baseSpec.tableHeaders;

  const sanitizedSeries = Array.isArray(rawSpec.statSeries)
    ? rawSpec.statSeries
        .map((n: any) => Math.max(5, Math.min(100, Number(n) || 50)))
        .slice(0, 6)
    : baseSpec.statSeries;

  const mergedSpec = {
    ...baseSpec,
    archetype,
    sceneRole: InfographicSceneRoleSchema.safeParse(rawSpec.sceneRole).success
      ? rawSpec.sceneRole
      : baseSpec.sceneRole,
    sceneIndex:
      typeof rawSpec.sceneIndex === 'number'
        ? Math.max(1, Math.min(5, Math.round(rawSpec.sceneIndex)))
        : undefined,
    sceneTotal:
      typeof rawSpec.sceneTotal === 'number'
        ? Math.max(1, Math.min(5, Math.round(rawSpec.sceneTotal)))
        : undefined,
    durationSec: Math.max(3, Math.min(12, Number(rawSpec.durationSec) || baseSpec.durationSec)),
    kicker: clampStr(rawSpec.kicker, 70) ?? baseSpec.kicker,
    hook: clampStr(rawSpec.hook, 130) || baseSpec.hook,
    highlightWord: clampStr(rawSpec.highlightWord, 45) ?? baseSpec.highlightWord,
    cardTitle: clampStr(rawSpec.cardTitle, 90) ?? baseSpec.cardTitle,
    cardSubtitle: clampStr(rawSpec.cardSubtitle, 140) ?? baseSpec.cardSubtitle,
    backgroundImageUrl: typeof rawSpec.backgroundImageUrl === 'string' ? rawSpec.backgroundImageUrl : baseSpec.backgroundImageUrl,
    backgroundOverlayOpacity:
      rawSpec.backgroundOverlayOpacity !== undefined
        ? Math.max(0.15, Math.min(0.95, Number(rawSpec.backgroundOverlayOpacity) || 0.72))
        : baseSpec.backgroundOverlayOpacity,
    heroImageUrl: typeof rawSpec.heroImageUrl === 'string' ? rawSpec.heroImageUrl : baseSpec.heroImageUrl,
    imageStyle: InfographicImageStyleSchema.safeParse(rawSpec.imageStyle).success
      ? rawSpec.imageStyle
      : baseSpec.imageStyle,
    showLogo: typeof rawSpec.showLogo === 'boolean' ? rawSpec.showLogo : baseSpec.showLogo,
    items: sanitizedItems,
    tableHeaders: sanitizedHeaders,
    tableRows: sanitizedRows,
    beforeTitle: clampStr(rawSpec.beforeTitle, 40) ?? baseSpec.beforeTitle,
    afterTitle: clampStr(rawSpec.afterTitle, 40) ?? baseSpec.afterTitle,
    beforeItems: Array.isArray(rawSpec.beforeItems)
      ? rawSpec.beforeItems.map((x: any) => clampStr(x, 90)).filter(Boolean).slice(0, 4)
      : baseSpec.beforeItems,
    afterItems: Array.isArray(rawSpec.afterItems)
      ? rawSpec.afterItems.map((x: any) => clampStr(x, 90)).filter(Boolean).slice(0, 4)
      : baseSpec.afterItems,
    statValue: clampStr(rawSpec.statValue, 24) ?? baseSpec.statValue,
    statNumericEnd: typeof rawSpec.statNumericEnd === 'number' ? rawSpec.statNumericEnd : baseSpec.statNumericEnd,
    statPrefix: clampStr(rawSpec.statPrefix, 8) ?? baseSpec.statPrefix,
    statSuffix: clampStr(rawSpec.statSuffix, 12) ?? baseSpec.statSuffix,
    statLabel: clampStr(rawSpec.statLabel, 90) ?? baseSpec.statLabel,
    statSeries: sanitizedSeries && sanitizedSeries.length >= 3 ? sanitizedSeries : baseSpec.statSeries,
    statDonutPercent:
      rawSpec.statDonutPercent !== undefined
        ? Math.max(5, Math.min(100, Number(rawSpec.statDonutPercent) || 85))
        : baseSpec.statDonutPercent,
    proofLine: clampStr(rawSpec.proofLine, 110) ?? baseSpec.proofLine,
    cta: clampStr(rawSpec.cta, 70) ?? baseSpec.cta,
  };

  const rawBrand = (cleaned.brand && typeof cleaned.brand === 'object' ? cleaned.brand : {}) as Record<string, any>;
  const brandParsed = InfographicBrandTokensSchema.safeParse(rawBrand);
  const resolvedBrand = brandParsed.success
    ? brandParsed.data
    : resolveInfographicBrandFromSystem({
        visualStyleId: typeof rawBrand.visualStyleId === 'string' ? rawBrand.visualStyleId : 'editorial',
        brandName: typeof rawBrand.brandName === 'string' ? rawBrand.brandName : undefined,
        fallbackBrandColors: {
          primary: typeof rawBrand.primary === 'string' ? rawBrand.primary : undefined,
          secondary: typeof rawBrand.secondary === 'string' ? rawBrand.secondary : undefined,
          accent: typeof rawBrand.accent === 'string' ? rawBrand.accent : undefined,
        },
        logoUrlOverride: typeof rawBrand.logoUrl === 'string' ? rawBrand.logoUrl : undefined,
      });

  const aspectRatio: InfographicAspectRatio = parseInfographicAspectRatio(cleaned.aspectRatio);
  const finalCheck = InfographicRenderPayloadSchema.safeParse({
    spec: mergedSpec,
    brand: resolvedBrand,
    aspectRatio,
  });
  return finalCheck.success ? finalCheck.data : null;
}

export function decodeInfographicPayload(encoded: string): InfographicRenderPayload | null {
  try {
    let json: string;
    if (typeof Buffer !== 'undefined') {
      json = Buffer.from(encoded, 'base64url').toString('utf-8');
    } else {
      const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      json = new TextDecoder().decode(bytes);
    }
    const parsed = JSON.parse(json);
    return normalizeInfographicRenderPayload(parsed);
  } catch {
    return null;
  }
}

// ── Matemática de animación 100% determinista (función pura de timeMs) ──────

export type EasingName = 'linear' | 'easeOutCubic' | 'easeOutBack' | 'easeInOutQuad';

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function applyEasing(t: number, easing: EasingName = 'easeOutCubic'): number {
  const x = clamp01(t);
  switch (easing) {
    case 'linear':
      return x;
    case 'easeInOutQuad':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'easeOutBack': {
      const c1 = 1.4;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case 'easeOutCubic':
    default:
      return 1 - Math.pow(1 - x, 3);
  }
}

export function segmentProgress(
  timeMs: number,
  startMs: number,
  durationMs: number,
  easing: EasingName = 'easeOutCubic',
): number {
  if (durationMs <= 0) return timeMs >= startMs ? 1 : 0;
  const raw = clamp01((timeMs - startMs) / durationMs);
  return applyEasing(raw, easing);
}

export function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}
