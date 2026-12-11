'use client';

import React from 'react';
import {
  getInfographicDimensions,
  InfographicAspectRatio,
  InfographicBrandTokens,
  InfographicSceneRole,
  InfographicSceneSpec,
  lerp,
  segmentProgress,
} from '@/domain/infographics/types';
import {
  buildInfographicVisualTheme,
  type InfographicVisualTheme,
} from '../themes';

export const INFOGRAPHIC_FONT_SCALE = 1.2;

/** Escala proporcionalmente todas las tipografias de las infografias (+20%). */
export function fs(px: number): number {
  return Math.round(px * INFOGRAPHIC_FONT_SCALE);
}

export interface TemplateProps {
  spec: InfographicSceneSpec;
  brand: InfographicBrandTokens;
  aspectRatio: InfographicAspectRatio;
  timeMs: number;
}

export type InfographicLayoutMode = 'vertical' | 'portrait' | 'square' | 'landscape';

export interface InfographicLayoutInfo {
  mode: InfographicLayoutMode;
  width: number;
  height: number;
  isVertical: boolean;
  isPortrait: boolean;
  isSquare: boolean;
  isLandscape: boolean;
  isCompact: boolean;
}

export function resolveInfographicLayout(aspectRatio: InfographicAspectRatio): InfographicLayoutInfo {
  const { width, height } = getInfographicDimensions(aspectRatio);
  const mode: InfographicLayoutMode =
    aspectRatio === '16:9'
      ? 'landscape'
      : aspectRatio === '1:1'
        ? 'square'
        : aspectRatio === '4:5'
          ? 'portrait'
          : 'vertical';
  return {
    mode,
    width,
    height,
    isVertical: mode === 'vertical',
    isPortrait: mode === 'portrait',
    isSquare: mode === 'square',
    isLandscape: mode === 'landscape',
    isCompact: mode === 'portrait' || mode === 'square',
  };
}

/**
 * Contenedor maestro de todas las infografías:
 * - Aplica el estilo visual (editorial, dark_luxury, pop_bold, corporate_data).
 * - Adapta padding, grilla y proporciones a 9:16, 4:5, 1:1 y 16:9 sin recortes.
 * - Renderiza la imagen de fondo editable con zoom sutil determinista + velo acoplado al Brand.
 * - Integra el Logo del cliente (si existe y showLogo !== false) en cabecera equilibrada.
 */
export function InfographicFrame({
  spec,
  brand,
  aspectRatio,
  timeMs,
  children,
}: TemplateProps & {
  children: (
    theme: InfographicVisualTheme,
    compact: boolean,
    layout: InfographicLayoutInfo,
  ) => React.ReactNode;
}) {
  const layout = resolveInfographicLayout(aspectRatio);
  const { width, height, isCompact, isSquare, isLandscape } = layout;
  const theme = buildInfographicVisualTheme(brand);
  const bgScale = lerp(1.0, 1.07, segmentProgress(timeMs, 0, Math.max(3000, (spec.durationSec || 6) * 1000), 'linear'));
  const hasBgImage = Boolean(spec.backgroundImageUrl && spec.backgroundImageUrl.trim());
  const overlayOpacity =
    typeof spec.backgroundOverlayOpacity === 'number' ? spec.backgroundOverlayOpacity : 0.72;

  const paddingTop = isLandscape ? 54 : isSquare ? 44 : isCompact ? 64 : 148;
  const paddingBottom = isLandscape ? 54 : isSquare ? 46 : isCompact ? 68 : 216;
  const paddingLeft = isLandscape ? 68 : isSquare ? 56 : isCompact ? 72 : 80;
  const paddingRight = isLandscape ? 68 : isSquare ? 56 : isCompact ? 72 : 108;

  return (
    <div
      style={{
        width,
        height,
        position: 'relative',
        overflow: 'hidden',
        background: theme.canvasBg,
        fontFamily: brand.bodyFont,
        color: brand.text,
        boxSizing: 'border-box',
        paddingTop,
        paddingBottom,
        paddingLeft,
        paddingRight,
        display: 'flex',
        flexDirection: isLandscape ? 'row' : 'column',
        justifyContent: 'space-between',
        alignItems: isLandscape ? 'stretch' : undefined,
        gap: isLandscape ? 52 : isSquare ? 20 : isCompact ? 22 : 0,
      }}
    >
      {/* Capa de imagen de fondo editable + velo acoplado al Brand */}
      {hasBgImage && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={spec.backgroundImageUrl}
            alt=""
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `scale(${bgScale})`,
              transformOrigin: 'center center',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: theme.overlayGradient(overlayOpacity),
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* Textura geométrica propia del estilo visual */}
      <BackgroundPattern brand={brand} theme={theme} width={width} height={height} timeMs={timeMs} />

      {/* Contenido de cada arquetipo */}
      {children(theme, isCompact, layout)}
    </div>
  );
}

/**
 * Shell adaptativo que distribuye Cabecera, Cuerpo Visual y Pie/CTA:
 * - En 9:16, 4:5 y 1:1 apila verticalmente (header -> body -> footer).
 * - En 16:9 (panoramico 1920x1080) organiza en 2 columnas editoriales:
 *   Izquierda (41%): Cabecera + Titular + Pie/CTA; Derecha (59%): Cuerpo Visual completo.
 */
export function InfographicContentShell({
  layout,
  header,
  body,
  footer,
}: {
  layout: InfographicLayoutInfo;
  header: React.ReactNode;
  body: React.ReactNode;
  footer: React.ReactNode;
}) {
  if (layout.isLandscape) {
    return (
      <>
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            width: 720,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 28,
          }}
        >
          {header}
          {footer}
        </div>
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          {body}
        </div>
      </>
    );
  }

  return (
    <>
      <div style={{ position: 'relative', zIndex: 1 }}>{header}</div>
      <div style={{ position: 'relative', zIndex: 1 }}>{body}</div>
      <div style={{ position: 'relative', zIndex: 1 }}>{footer}</div>
    </>
  );
}

/**
 * Cabecera unificada: acopla el Logo del cliente (con placa de alto contraste) junto al Kicker.
 */
export function BrandHeaderRow({
  spec,
  brand,
  theme,
  timeMs,
  compact,
}: {
  spec: InfographicSceneSpec;
  brand: InfographicBrandTokens;
  theme: InfographicVisualTheme;
  timeMs: number;
  compact: boolean;
}) {
  const showLogo = spec.showLogo !== false && Boolean(brand.logoUrl);
  const isMultiScene = Boolean(spec.sceneTotal && spec.sceneTotal > 1);
  const currentIdx = spec.sceneIndex || 1;
  const totalCount = spec.sceneTotal || 1;
  const p = segmentProgress(timeMs, 0, 440, 'easeOutCubic');

  if (!showLogo && !spec.kicker && !isMultiScene) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 14 : 18 }}>
      {isMultiScene && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {Array.from({ length: totalCount }).map((_, idx) => {
            const active = idx + 1 <= currentIdx;
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor: active
                    ? theme.family === 'dark_luxury'
                      ? brand.accent
                      : brand.primary
                    : theme.isDark
                      ? 'rgba(255,255,255,0.2)'
                      : 'rgba(15,23,42,0.16)',
                }}
              />
            );
          })}
          <span
            style={{
              fontSize: fs(compact ? 20 : 23),
              fontWeight: 800,
              color: brand.muted,
              marginLeft: 6,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {currentIdx}/{totalCount}
          </span>
        </div>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          opacity: p,
          transform: `translateY(${lerp(-16, 0, p)}px)`,
        }}
      >
      {spec.kicker ? (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: compact ? '10px 20px' : '12px 24px',
            borderRadius: theme.family === 'pop_bold' ? 12 : 999,
            backgroundColor: theme.badgeBg,
            border: theme.badgeBorder,
            color: theme.badgeText,
            fontSize: fs(compact ? 22 : 25),
            fontWeight: 800,
            letterSpacing: '0.11em',
            textTransform: 'uppercase',
            boxShadow: theme.family === 'pop_bold' ? `4px 4px 0px ${brand.text}` : 'none',
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: theme.family === 'pop_bold' ? '#FFFFFF' : brand.accent,
              display: 'inline-block',
            }}
          />
          <span>{spec.kicker}</span>
        </div>
      ) : (
        <div />
      )}

      {showLogo && brand.logoUrl && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: compact ? '10px 18px' : '12px 22px',
            borderRadius: theme.family === 'corporate_data' ? 14 : 18,
            backgroundColor: theme.logoPlateBg,
            border: theme.logoPlateBorder,
            maxWidth: 320,
            flexShrink: 0,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={brand.logoUrl}
            alt="Logo"
            style={{
              height: compact ? 44 : 52,
              maxWidth: compact ? 150 : 190,
              objectFit: 'contain',
              display: 'block',
            }}
          />
        </div>
      )}
      </div>
    </div>
  );
}

export function HighlightedHook({
  hook,
  highlightWord,
  brand,
  theme,
  timeMs,
  compact,
  small,
}: {
  hook: string;
  highlightWord?: string;
  brand: InfographicBrandTokens;
  theme?: InfographicVisualTheme;
  timeMs: number;
  compact: boolean;
  small?: boolean;
}) {
  const activeTheme = theme || buildInfographicVisualTheme(brand);
  const p = segmentProgress(timeMs, 140, 520, 'easeOutCubic');
  const hlP = segmentProgress(timeMs, 380, 400, 'easeOutCubic');

  let content: React.ReactNode = hook;
  if (highlightWord && highlightWord.trim()) {
    const idx = hook.toLowerCase().indexOf(highlightWord.trim().toLowerCase());
    if (idx !== -1) {
      const before = hook.slice(0, idx);
      const match = hook.slice(idx, idx + highlightWord.trim().length);
      const after = hook.slice(idx + highlightWord.trim().length);
      content = (
        <>
          {before}
          <span
            style={{
              display: 'inline-block',
              position: 'relative',
              padding: '2px 16px 6px',
              margin: '0 2px',
              borderRadius: activeTheme.family === 'pop_bold' ? 10 : 14,
              color: '#FFFFFF',
              backgroundColor: activeTheme.family === 'pop_bold' ? brand.accent : brand.primary,
              border: activeTheme.family === 'pop_bold' ? `3px solid ${brand.text}` : 'none',
              transform: `scale(${lerp(0.92, 1, hlP)})`,
            }}
          >
            {match}
          </span>
          {after}
        </>
      );
    }
  }

  const baseSize = fs(small ? (compact ? 42 : 54) : compact ? 48 : 62);

  return (
    <h1
      style={{
        margin: 0,
        fontFamily: brand.headingFont,
        fontSize: baseSize,
        fontWeight: 900,
        lineHeight: 1.14,
        letterSpacing: '-0.025em',
        color: brand.text,
        opacity: p,
        transform: `translateY(${lerp(26, 0, p)}px)`,
      }}
    >
      {content}
    </h1>
  );
}

export function FooterCtaBlock({
  proofLine,
  cta,
  sceneRole = 'standalone',
  sceneIndex,
  sceneTotal,
  brand,
  theme,
  timeMs,
  startMs,
  compact,
}: {
  proofLine?: string;
  cta?: string;
  sceneRole?: InfographicSceneRole;
  sceneIndex?: number;
  sceneTotal?: number;
  brand: InfographicBrandTokens;
  theme?: InfographicVisualTheme;
  timeMs: number;
  startMs: number;
  compact: boolean;
}) {
  const activeTheme = theme || buildInfographicVisualTheme(brand);
  const proofP = segmentProgress(timeMs, startMs, 420, 'easeOutCubic');
  const ctaP = segmentProgress(timeMs, startMs + 160, 440, 'easeOutBack');
  const isIntermediateScene = sceneRole === 'hook' || sceneRole === 'body';

  if (isIntermediateScene) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 10 : 14 }}>
        {proofLine && (
          <div
            style={{
              fontSize: fs(compact ? 25 : 31),
              fontWeight: 600,
              color: brand.muted,
              lineHeight: 1.32,
              opacity: proofP,
              transform: `translateY(${lerp(16, 0, proofP)}px)`,
            }}
          >
            {proofLine}
          </div>
        )}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            fontSize: fs(compact ? 23 : 28),
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: activeTheme.family === 'dark_luxury' ? brand.accent : brand.primary,
            opacity: Math.min(1, ctaP),
            transform: `translateX(${lerp(-14, 0, ctaP)}px)`,
          }}
        >
          <span>
            {sceneRole === 'hook' ? 'Seguí mirando' : 'Siguiente clave'}
            {sceneIndex && sceneTotal ? ` · ${sceneIndex}/${sceneTotal}` : ''}
          </span>
          <span style={{ fontSize: fs(compact ? 26 : 32) }}>→</span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 14 : 20 }}>
      {proofLine && (
        <div
          style={{
            fontSize: fs(compact ? 25 : 31),
            fontWeight: 600,
            color: brand.muted,
            lineHeight: 1.32,
            opacity: proofP,
            transform: `translateY(${lerp(16, 0, proofP)}px)`,
          }}
        >
          {proofLine}
        </div>
      )}
      {cta && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 20,
            padding: compact ? '20px 28px' : '26px 36px',
            borderRadius: activeTheme.family === 'pop_bold' ? 16 : 22,
            backgroundColor: activeTheme.family === 'dark_luxury' ? brand.accent : brand.primary,
            border: activeTheme.family === 'pop_bold' ? `3px solid ${brand.text}` : 'none',
            boxShadow: activeTheme.family === 'pop_bold' ? `6px 6px 0px ${brand.text}` : 'none',
            color: '#FFFFFF',
            fontSize: fs(compact ? 28 : 35),
            fontWeight: 800,
            letterSpacing: '-0.01em',
            opacity: Math.min(1, ctaP),
            transform: `translateY(${lerp(22, 0, ctaP)}px) scale(${lerp(0.95, 1, ctaP)})`,
          }}
        >
          <span>{cta}</span>
          <span
            style={{
              width: compact ? 46 : 54,
              height: compact ? 46 : 54,
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              fontSize: fs(compact ? 24 : 28),
            }}
          >
            →
          </span>
        </div>
      )}
    </div>
  );
}

export function BackgroundPattern({
  brand,
  theme,
  width,
  height,
  timeMs,
}: {
  brand: InfographicBrandTokens;
  theme?: InfographicVisualTheme;
  width: number;
  height: number;
  timeMs: number;
}) {
  const activeTheme = theme || buildInfographicVisualTheme(brand);
  const drift = lerp(0, 26, segmentProgress(timeMs, 0, 6000, 'linear'));

  if (activeTheme.patternKind === 'diagonal') {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.14 }}
        fill="none"
      >
        <defs>
          <pattern id="pop-diag" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="44" stroke={brand.primary} strokeWidth="4" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#pop-diag)" />
        <rect
          x={width - 240}
          y={110 + drift}
          width={180}
          height={180}
          rx={24}
          stroke={brand.accent}
          strokeWidth="6"
          transform={`rotate(12 ${width - 150} ${200 + drift})`}
        />
      </svg>
    );
  }

  if (activeTheme.patternKind === 'rings') {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.22 }}
        fill="none"
      >
        <circle cx={width - 80} cy={220 + drift} r={280} stroke={brand.primary} strokeWidth="2" />
        <circle cx={width - 80} cy={220 + drift} r={390} stroke={brand.accent} strokeWidth="1.5" strokeDasharray="10 12" />
        <circle cx={110} cy={height - 260 - drift} r={220} stroke={brand.secondary} strokeWidth="2" strokeDasharray="6 10" />
      </svg>
    );
  }

  if (activeTheme.patternKind === 'dots') {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.16 }}
        fill="none"
      >
        <defs>
          <pattern id="editorial-dots" width="48" height="48" patternUnits="userSpaceOnUse">
            <circle cx="8" cy="8" r="2.5" fill={brand.primary} />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#editorial-dots)" />
        <circle cx={width - 130} cy={220 + drift} r={210} stroke={brand.accent} strokeWidth="3" strokeDasharray="12 12" />
      </svg>
    );
  }

  // corporate grid
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.12 }}
      fill="none"
    >
      <defs>
        <pattern id="corp-grid" width="64" height="64" patternUnits="userSpaceOnUse">
          <path d="M 64 0 L 0 0 0 64" fill="none" stroke={brand.primary} strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect width={width} height={height} fill="url(#corp-grid)" />
    </svg>
  );
}
