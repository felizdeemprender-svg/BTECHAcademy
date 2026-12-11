import type { InfographicBrandTokens } from '@/domain/infographics/types';

export type InfographicStyleFamily = 'editorial' | 'dark_luxury' | 'pop_bold' | 'corporate_data';

export interface InfographicVisualTheme {
  family: InfographicStyleFamily;
  isDark: boolean;
  canvasBg: string;
  cardBg: string;
  cardAltBg: string;
  cardBorder: string;
  cardShadow: string;
  cardRadius: number;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  overlayGradient: (opacity: number) => string;
  logoPlateBg: string;
  logoPlateBorder: string;
  tableHeaderBg: string;
  tableHeaderText: string;
  tableRowAltBg: string;
  patternKind: 'grid' | 'dots' | 'diagonal' | 'rings';
}

export function resolveInfographicStyleFamily(styleId?: string, themeMode?: string): InfographicStyleFamily {
  const id = (styleId || '').toLowerCase();
  if (id === 'flash-sale' || id === 'launch-countdown') return 'pop_bold';
  if (id === 'executive-dark' || id === 'luxury-serif' || id === 'tech-b2b' || themeMode === 'dark') {
    return 'dark_luxury';
  }
  if (id === 'corporate' || id === 'modern-clean') return 'corporate_data';
  return 'editorial';
}

export function buildInfographicVisualTheme(brand: InfographicBrandTokens): InfographicVisualTheme {
  const family = resolveInfographicStyleFamily(brand.visualStyleId, brand.themeMode);
  const isDark = brand.themeMode === 'dark' || family === 'dark_luxury';

  if (family === 'pop_bold') {
    const popDark = brand.visualStyleId === 'launch-countdown' || brand.themeMode === 'dark';
    return {
      family,
      isDark: popDark,
      canvasBg: popDark
        ? `linear-gradient(155deg, ${brand.surface} 0%, ${brand.surfaceAlt} 100%)`
        : `linear-gradient(150deg, ${brand.surface} 0%, ${brand.surfaceAlt} 100%)`,
      cardBg: popDark ? 'rgba(22, 24, 48, 0.92)' : '#FFFFFF',
      cardAltBg: popDark ? 'rgba(255, 255, 255, 0.06)' : `${brand.accent}18`,
      cardBorder: popDark ? `4px solid ${brand.accent}` : `4px solid ${brand.text}`,
      cardShadow: popDark ? `8px 8px 0px ${brand.primary}` : `10px 10px 0px ${brand.text}`,
      cardRadius: 20,
      badgeBg: brand.accent,
      badgeText: '#FFFFFF',
      badgeBorder: `3px solid ${popDark ? '#FFFFFF' : brand.text}`,
      overlayGradient: (op) =>
        popDark
          ? `linear-gradient(180deg, rgba(15,16,32,${Math.min(0.95, op + 0.1)}) 0%, rgba(15,16,32,${op}) 55%, rgba(15,16,32,${Math.min(0.96, op + 0.16)}) 100%)`
          : `linear-gradient(180deg, rgba(255,253,245,${Math.min(0.95, op + 0.08)}) 0%, rgba(255,253,245,${op}) 55%, rgba(254,243,199,${Math.min(0.95, op + 0.12)}) 100%)`,
      logoPlateBg: popDark ? 'rgba(15, 16, 32, 0.88)' : '#FFFFFF',
      logoPlateBorder: `3px solid ${popDark ? brand.accent : brand.text}`,
      tableHeaderBg: brand.text,
      tableHeaderText: '#FFFFFF',
      tableRowAltBg: popDark ? 'rgba(255,255,255,0.05)' : `${brand.primary}0D`,
      patternKind: 'diagonal',
    };
  }

  if (family === 'dark_luxury') {
    return {
      family,
      isDark: true,
      canvasBg: `radial-gradient(circle at 85% 15%, ${brand.primary}38 0%, ${brand.surface} 46%, ${brand.surfaceAlt} 100%)`,
      cardBg: 'rgba(17, 24, 39, 0.84)',
      cardAltBg: 'rgba(255, 255, 255, 0.05)',
      cardBorder: `2px solid ${brand.primary}55`,
      cardShadow: 'none',
      cardRadius: brand.visualStyleId === 'luxury-serif' ? 14 : 24,
      badgeBg: `${brand.primary}28`,
      badgeText: '#F8FAFC',
      badgeBorder: `2px solid ${brand.primary}80`,
      overlayGradient: (op) =>
        `linear-gradient(180deg, rgba(9,13,22,${Math.min(0.96, op + 0.12)}) 0%, rgba(9,13,22,${op}) 50%, rgba(9,13,22,${Math.min(0.98, op + 0.18)}) 100%)`,
      logoPlateBg: 'rgba(15, 23, 42, 0.82)',
      logoPlateBorder: `2px solid ${brand.accent}66`,
      tableHeaderBg: brand.primary,
      tableHeaderText: '#FFFFFF',
      tableRowAltBg: 'rgba(255, 255, 255, 0.04)',
      patternKind: 'rings',
    };
  }

  if (family === 'corporate_data') {
    return {
      family,
      isDark: false,
      canvasBg: `linear-gradient(180deg, ${brand.surface} 0%, ${brand.surfaceAlt} 100%)`,
      cardBg: '#FFFFFF',
      cardAltBg: '#F8FAFC',
      cardBorder: `2px solid ${brand.primary}2B`,
      cardShadow: 'none',
      cardRadius: 16,
      badgeBg: `${brand.primary}12`,
      badgeText: brand.primary,
      badgeBorder: `2px solid ${brand.primary}35`,
      overlayGradient: (op) =>
        `linear-gradient(180deg, rgba(248,250,252,${Math.min(0.96, op + 0.12)}) 0%, rgba(248,250,252,${op}) 55%, rgba(238,242,247,${Math.min(0.96, op + 0.14)}) 100%)`,
      logoPlateBg: '#FFFFFF',
      logoPlateBorder: `2px solid ${brand.primary}28`,
      tableHeaderBg: brand.primary,
      tableHeaderText: '#FFFFFF',
      tableRowAltBg: `${brand.primary}08`,
      patternKind: 'grid',
    };
  }

  // editorial / classic / dharma
  return {
    family: 'editorial',
    isDark: false,
    canvasBg: `linear-gradient(155deg, ${brand.surface} 0%, ${brand.surfaceAlt} 100%)`,
    cardBg: '#FFFFFF',
    cardAltBg: brand.surface,
    cardBorder: `2px solid ${brand.primary}26`,
    cardShadow: 'none',
    cardRadius: 24,
    badgeBg: `${brand.primary}14`,
    badgeText: brand.primary,
    badgeBorder: `2px solid ${brand.primary}30`,
    overlayGradient: (op) =>
      `linear-gradient(180deg, rgba(251,247,242,${Math.min(0.95, op + 0.1)}) 0%, rgba(251,247,242,${op}) 52%, rgba(243,236,226,${Math.min(0.96, op + 0.14)}) 100%)`,
    logoPlateBg: 'rgba(255, 255, 255, 0.92)',
    logoPlateBorder: `2px solid ${brand.primary}26`,
    tableHeaderBg: brand.primary,
    tableHeaderText: '#FFFFFF',
    tableRowAltBg: `${brand.primary}0A`,
    patternKind: 'dots',
  };
}
