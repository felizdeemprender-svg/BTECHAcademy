import { describe, expect, it } from 'vitest';
import {
  ALL_INFOGRAPHIC_ARCHETYPES,
  applyEasing,
  CAMPAIGN_FIVE_VARIANTS,
  clamp01,
  createDefaultInfographicSpec,
  decodeInfographicPayload,
  encodeInfographicPayload,
  getInfographicDesktopFormat,
  getInfographicDimensions,
  getInfographicResolution,
  INFOGRAPHIC_ARCHETYPES,
  INFOGRAPHIC_ASPECT_RATIOS,
  InfographicBrandTokensSchema,
  InfographicSceneSpecSchema,
  lerp,
  parseInfographicAspectRatio,
  resolveBrandTokensFromPalette,
  resolveDefaultArchetypeForPhase,
  resolveInfographicAspectRatioForSocial,
  resolveInfographicBrandFromSystem,
  resolveNarrativeRolesForSequence,
  extractTutorBrands,
  extractTutorLogoUrl,
  normalizeInfographicRenderPayload,
  segmentProgress,
} from '../types';
import {
  buildInfographicVisualTheme,
  resolveInfographicStyleFamily,
} from '@/components/infographics/themes';

describe('Dominio Infografías Animadas (src/domain/infographics/types.ts)', () => {
  it('genera especificaciones válidas por Zod para las 5 variantes de campaña y arquetipos legacy', () => {
    expect(INFOGRAPHIC_ARCHETYPES).toHaveLength(5);
    expect(INFOGRAPHIC_ARCHETYPES.map((a) => a.id)).toEqual([...CAMPAIGN_FIVE_VARIANTS]);
    expect(ALL_INFOGRAPHIC_ARCHETYPES.length).toBeGreaterThanOrEqual(7);

    for (const meta of ALL_INFOGRAPHIC_ARCHETYPES) {
      const spec = createDefaultInfographicSpec(meta.id);
      const parsed = InfographicSceneSpecSchema.safeParse(spec);
      expect(parsed.success).toBe(true);
      expect(spec.archetype).toBe(meta.id);
      expect(spec.durationSec).toBeGreaterThanOrEqual(3);
      expect(spec.durationSec).toBeLessThanOrEqual(12);
    }

    const tableSpec = createDefaultInfographicSpec('comparison_table');
    expect(tableSpec.tableHeaders).toHaveLength(3);
    expect(tableSpec.tableRows?.length ?? 0).toBeGreaterThanOrEqual(3);

    const statSpec = createDefaultInfographicSpec('stat_impact');
    expect(statSpec.statDonutPercent).toBeGreaterThan(0);
    expect(statSpec.statSeries?.length ?? 0).toBeGreaterThanOrEqual(5);
  });

  it('conserva la URL de landing asociada al contenido regenerado de una infografía', () => {
    const landingUrl = 'https://fastoria.com.ar/v/landing-1';
    const parsed = InfographicSceneSpecSchema.parse({
      ...createDefaultInfographicSpec('hero_spotlight'),
      landingUrl,
    });

    expect(parsed.landingUrl).toBe(landingUrl);
  });

  it('codifica y decodifica payloads base64url preservando tabla, imágenes, logo y estilo visual', () => {
    const spec = createDefaultInfographicSpec('comparison_table', {
      hook: 'De diseñar sin rumbo a vender con método',
      highlightWord: 'con método',
      backgroundImageUrl: 'https://cdn.example.com/bg.jpg',
      backgroundOverlayOpacity: 0.68,
      heroImageUrl: 'https://cdn.example.com/hero.jpg',
      imageStyle: 'cartoon',
      showLogo: true,
    });
    const brand = InfographicBrandTokensSchema.parse({
      visualStyleId: 'executive-dark',
      brandName: 'Obsidian Gold',
      themeMode: 'dark',
      primary: '#1E3A8A',
      accent: '#EA580C',
      logoUrl: 'https://cdn.example.com/logo.png',
    });

    const encoded = encodeInfographicPayload({ spec, brand, aspectRatio: '4:5' });
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    expect(encoded).not.toContain('=');

    const decoded = decodeInfographicPayload(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.aspectRatio).toBe('4:5');
    expect(decoded?.spec.hook).toBe('De diseñar sin rumbo a vender con método');
    expect(decoded?.spec.backgroundImageUrl).toBe('https://cdn.example.com/bg.jpg');
    expect(decoded?.spec.imageStyle).toBe('cartoon');
    expect(decoded?.spec.tableRows?.length ?? 0).toBeGreaterThanOrEqual(3);
    expect(decoded?.brand.visualStyleId).toBe('executive-dark');
    expect(decoded?.brand.logoUrl).toBe('https://cdn.example.com/logo.png');
    expect(decoded?.brand.primary).toBe('#1E3A8A');
  });

  it('retorna null al intentar decodificar un payload corrupto', () => {
    expect(decodeInfographicPayload('%%%not-valid-base64%%%')).toBeNull();
  });

  it('mapea fases del embudo a las 5 variantes de campaña y rota por índice', () => {
    expect(resolveDefaultArchetypeForPhase('Cierre y Oferta')).toBe('hero_spotlight');
    expect(resolveDefaultArchetypeForPhase('Dolor y Objeciones')).toBe('comparison_table');
    expect(resolveDefaultArchetypeForPhase('Autoridad y Casos')).toBe('stat_impact');
    expect(resolveDefaultArchetypeForPhase('Método Educativo')).toBe('steps_3');
    expect(resolveDefaultArchetypeForPhase('Diagnóstico inicial')).toBe('checklist');
    expect(resolveDefaultArchetypeForPhase('Fase genérica', 0)).toBe('hero_spotlight');
    expect(resolveDefaultArchetypeForPhase('Fase genérica', 1)).toBe('comparison_table');
  });

  it('resuelve brands DTCG por estilo, hereda logoUrl y diferencia las 4 familias visuales', () => {
    const darkBrand = resolveInfographicBrandFromSystem({
      visualStyleId: 'executive-dark',
      profile: {
        branding: { primaryColor: '#123456', logoUrl: 'https://cdn.example.com/tutor-logo.png' },
        brands: [
          {
            name: 'Mi Marca Pro',
            palette: { primary: '#0F766E', secondary: '#14B8A6', accent: '#F59E0B' },
            typography: { headingFont: 'Lexend', bodyFont: 'Inter' },
            tokens: { themeMode: 'dark' },
          },
        ],
      },
      brandName: 'Mi Marca Pro',
    });

    expect(darkBrand.visualStyleId).toBe('executive-dark');
    expect(darkBrand.themeMode).toBe('dark');
    expect(darkBrand.primary).toBe('#0F766E');
    expect(darkBrand.accent).toBe('#F59E0B');
    expect(darkBrand.logoUrl).toBe('https://cdn.example.com/tutor-logo.png');

    expect(resolveInfographicStyleFamily('executive-dark')).toBe('dark_luxury');
    expect(resolveInfographicStyleFamily('flash-sale')).toBe('pop_bold');
    expect(resolveInfographicStyleFamily('corporate')).toBe('corporate_data');
    expect(resolveInfographicStyleFamily('editorial')).toBe('editorial');

    const darkTheme = buildInfographicVisualTheme(darkBrand);
    const popTheme = buildInfographicVisualTheme(
      resolveInfographicBrandFromSystem({ visualStyleId: 'flash-sale' }),
    );
    expect(darkTheme.isDark).toBe(true);
    expect(darkTheme.family).toBe('dark_luxury');
    expect(popTheme.family).toBe('pop_bold');
    expect(popTheme.cardShadow).not.toBe(darkTheme.cardShadow);
  });

  it('sanitiza colores hex de Brand y calcula dimensiones 9:16 y 4:5', () => {
    const valid = resolveBrandTokensFromPalette({ primary: '#112233', accent: '#AA5500' });
    expect(valid.primary).toBe('#112233');
    expect(valid.accent).toBe('#AA5500');

    const invalid = resolveBrandTokensFromPalette({ primary: 'javascript:alert(1)', accent: 'not-hex' });
    expect(invalid.primary).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(invalid.accent).toMatch(/^#[0-9a-fA-F]{6}$/);

    expect(INFOGRAPHIC_ASPECT_RATIOS).toHaveLength(4);
    expect(getInfographicDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getInfographicDimensions('4:5')).toEqual({ width: 1080, height: 1350 });
    expect(getInfographicDimensions('1:1')).toEqual({ width: 1080, height: 1080 });
    expect(getInfographicDimensions('16:9')).toEqual({ width: 1920, height: 1080 });
    expect(getInfographicResolution('1:1')).toBe('1080x1080');
    expect(getInfographicResolution('16:9')).toBe('1920x1080');
    expect(getInfographicDesktopFormat('1:1')).toBe('square');
    expect(getInfographicDesktopFormat('16:9')).toBe('horizontal');
    expect(parseInfographicAspectRatio('1:1')).toBe('1:1');
    expect(parseInfographicAspectRatio('16:9')).toBe('16:9');
    expect(parseInfographicAspectRatio('landscape')).toBe('16:9');
    expect(resolveInfographicAspectRatioForSocial({ platform: 'youtube', type: 'video' })).toBe('16:9');
    expect(resolveInfographicAspectRatioForSocial({ platform: 'facebook', type: 'square' })).toBe('1:1');
    expect(resolveInfographicAspectRatioForSocial({ platform: 'instagram', type: 'carousel' })).toBe('4:5');
    expect(
      resolveInfographicAspectRatioForSocial({
        platform: 'instagram',
        type: 'story',
        production_notes: { infographic_aspect_ratio: '16:9' },
      }),
    ).toBe('16:9');
  });

  it('mantiene matemática de animación 100% determinista en bordes y curvas', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(1.8)).toBe(1);
    expect(segmentProgress(0, 500, 400)).toBe(0);
    expect(segmentProgress(900, 500, 400)).toBe(1);
    expect(segmentProgress(700, 500, 400, 'linear')).toBeCloseTo(0.5, 5);
    expect(applyEasing(0.5, 'easeOutCubic')).toBeGreaterThan(0.5);
    expect(lerp(10, 110, 0.25)).toBe(35);
  });

  it('normaliza payloads con textos largos o nulls sin descartar datos reales ni imágenes al capturar MP4', () => {
    const normalized = normalizeInfographicRenderPayload({
      spec: {
        archetype: 'hero_spotlight',
        hook: 'Rediseñá tu futuro profesional con herramientas concretas y un plan paso a paso pensado para que avances sin miedo y con resultados medibles hoy mismo',
        backgroundImageUrl: 'https://storage.googleapis.com/bucket/bg.jpg',
        heroImageUrl: 'https://storage.googleapis.com/bucket/hero.jpg',
        items: [{ label: 'Clave real 1', detail: null }, { label: '' }],
        cta: 'Sumate a Rediseñarte y empezá tu transformación profesional hoy mismo sin esperar más tiempo',
      },
      brand: {
        visualStyleId: 'executive-dark',
        primary: '#0F766E',
        accent: '#F59E0B',
        logoUrl: 'https://storage.googleapis.com/bucket/logo.png',
        brandName: null,
      },
      aspectRatio: '9:16',
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.spec.hook).toContain('Rediseñá tu futuro profesional');
    expect(normalized?.spec.backgroundImageUrl).toBe('https://storage.googleapis.com/bucket/bg.jpg');
    expect(normalized?.spec.heroImageUrl).toBe('https://storage.googleapis.com/bucket/hero.jpg');
    expect(normalized?.spec.items).toHaveLength(1);
    expect(normalized?.spec.items[0].label).toBe('Clave real 1');
    expect(normalized?.brand.logoUrl).toBe('https://storage.googleapis.com/bucket/logo.png');
    expect(normalized?.brand.visualStyleId).toBe('executive-dark');
  });

  it('extrae Brands y logo anidados en profile.profile (estructura real de useAuth) y calcula roles narrativos continuos', () => {
    const authUserDoc = {
      uid: 'tutor-99',
      profile: {
        activeBrandName: 'Marca Tutor Real',
        branding: {
          primaryColor: '#0F766E',
          logoUrl: 'https://cdn.example.com/logo-anidado.png',
        },
        brands: [
          {
            name: 'Marca Tutor Real',
            palette: { primary: '#0F766E', secondary: '#14B8A6', accent: '#F59E0B' },
            typography: { headingFont: 'Lexend', bodyFont: 'Inter' },
            tokens: { themeMode: 'light' },
          },
        ],
      },
    };

    expect(extractTutorBrands(authUserDoc)).toHaveLength(1);
    expect(extractTutorLogoUrl(authUserDoc)).toBe('https://cdn.example.com/logo-anidado.png');

    const resolved = resolveInfographicBrandFromSystem({
      visualStyleId: 'editorial',
      profile: authUserDoc,
    });
    expect(resolved.brandName).toBe('Marca Tutor Real');
    expect(resolved.primary).toBe('#0F766E');
    expect(resolved.logoUrl).toBe('https://cdn.example.com/logo-anidado.png');

    expect(resolveNarrativeRolesForSequence(1)).toEqual(['standalone']);
    expect(resolveNarrativeRolesForSequence(2)).toEqual(['hook', 'cta']);
    expect(resolveNarrativeRolesForSequence(3)).toEqual(['hook', 'body', 'cta']);
    expect(resolveNarrativeRolesForSequence(5)).toEqual(['hook', 'body', 'body', 'body', 'cta']);
  });
});
