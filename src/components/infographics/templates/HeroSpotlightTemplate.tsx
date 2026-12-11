'use client';

import React from 'react';
import { lerp, segmentProgress } from '@/domain/infographics/types';
import {
  BrandHeaderRow,
  FooterCtaBlock,
  fs,
  HighlightedHook,
  InfographicContentShell,
  InfographicFrame,
  TemplateProps,
} from './shared';

/**
 * Arquetipo 1: Visual Protagonista + Puntos Clave.
 * Adaptativo para 9:16, 4:5, 1:1 (split lateral 2 columnas) y 16:9 (panoramico).
 */
export function HeroSpotlightTemplate(props: TemplateProps) {
  const { spec, brand, timeMs } = props;
  const imgP = segmentProgress(timeMs, 420, 560, 'easeOutCubic');
  const imgZoom = lerp(1.06, 1.0, segmentProgress(timeMs, 420, 4800, 'linear'));
  const items = spec.items.slice(0, 3);
  const hasHeroImage = Boolean(spec.heroImageUrl && spec.heroImageUrl.trim());
  const showFloatingLogoBadge = spec.showLogo !== false && Boolean(brand.logoUrl);

  return (
    <InfographicFrame {...props}>
      {(theme, compact, layout) => {
        const isSquare = layout.isSquare;
        const isLandscape = layout.isLandscape;

        const heroCard = (
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: isSquare ? 440 : isLandscape ? 390 : compact ? 250 : 410,
              borderRadius: theme.cardRadius,
              border: theme.cardBorder,
              boxShadow: theme.cardShadow,
              overflow: 'hidden',
              background: hasHeroImage
                ? theme.cardBg
                : `linear-gradient(135deg, ${brand.primary} 0%, ${brand.secondary} 60%, ${brand.accent} 100%)`,
              opacity: imgP,
              transform: `translateY(${lerp(34, 0, imgP)}px) scale(${lerp(0.96, 1, imgP)})`,
            }}
          >
            {hasHeroImage ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={spec.heroImageUrl}
                  alt={spec.cardTitle || spec.hook}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `scale(${imgZoom})`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: `linear-gradient(180deg, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.12) 50%, ${brand.primary}D9 100%)`,
                  }}
                />
              </>
            ) : (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                  padding: 32,
                  textAlign: 'center',
                  color: '#FFFFFF',
                }}
              >
                {showFloatingLogoBadge && brand.logoUrl ? (
                  <div
                    style={{
                      padding: '18px 28px',
                      borderRadius: 22,
                      backgroundColor: 'rgba(255,255,255,0.95)',
                      border: `3px solid ${brand.accent}`,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={brand.logoUrl}
                      alt="Logo"
                      style={{ height: 74, maxWidth: 240, objectFit: 'contain' }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 24,
                      backgroundColor: 'rgba(255,255,255,0.18)',
                      border: '3px solid rgba(255,255,255,0.4)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: fs(42),
                      fontWeight: 900,
                    }}
                  >
                    *
                  </div>
                )}
                <div style={{ fontSize: fs(compact ? 25 : 30), fontWeight: 800, opacity: 0.92 }}>
                  {spec.cardSubtitle || 'Agrega una imagen realista, caricatura o 3D en el editor'}
                </div>
              </div>
            )}

            {/* Etiqueta acoplada en la base de la imagen */}
            <div
              style={{
                position: 'absolute',
                left: 24,
                right: 24,
                bottom: 20,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: 14,
              }}
            >
              <div style={{ color: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontFamily: brand.headingFont, fontSize: fs(isSquare ? 28 : compact ? 31 : 38), fontWeight: 900, lineHeight: 1.12 }}>
                  {spec.cardTitle || 'Propuesta destacada'}
                </div>
                {spec.cardSubtitle && hasHeroImage && (
                  <div style={{ fontSize: fs(isSquare ? 20 : compact ? 22 : 27), fontWeight: 500, opacity: 0.92 }}>
                    {spec.cardSubtitle}
                  </div>
                )}
              </div>
              {hasHeroImage && showFloatingLogoBadge && brand.logoUrl && (
                <div
                  style={{
                    padding: '6px 12px',
                    borderRadius: 12,
                    backgroundColor: 'rgba(255,255,255,0.94)',
                    border: `2px solid ${brand.accent}`,
                    flexShrink: 0,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={brand.logoUrl}
                    alt="Marca"
                    style={{ height: 30, maxWidth: 96, objectFit: 'contain', display: 'block' }}
                  />
                </div>
              )}
            </div>
          </div>
        );

        const pointsList = (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: isSquare ? 'space-between' : 'flex-start', gap: isSquare ? 12 : compact ? 10 : 14 }}>
            {items.map((item, idx) => {
              const rowP = segmentProgress(timeMs, 1080 + idx * 280, 420, 'easeOutCubic');
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: isSquare ? 14 : 18,
                    padding: isSquare ? '14px 16px' : compact ? '14px 18px' : '18px 26px',
                    borderRadius: Math.max(14, theme.cardRadius - 4),
                    backgroundColor: theme.cardBg,
                    border: theme.cardBorder,
                    boxShadow: theme.family === 'pop_bold' ? `5px 5px 0px ${brand.text}` : 'none',
                    opacity: rowP,
                    transform: `translateX(${lerp(-28, 0, rowP)}px)`,
                    flex: isSquare ? 1 : undefined,
                  }}
                >
                  <div
                    style={{
                      width: isSquare ? 46 : compact ? 48 : 56,
                      height: isSquare ? 46 : compact ? 48 : 56,
                      borderRadius: 14,
                      backgroundColor: idx === 0 ? brand.accent : brand.primary,
                      color: '#FFFFFF',
                      fontSize: fs(isSquare ? 21 : compact ? 22 : 26),
                      fontWeight: 900,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    0{idx + 1}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: fs(isSquare ? 22 : compact ? 26 : 34), fontWeight: 800, color: brand.text, lineHeight: 1.16 }}>
                      {item.label}
                    </div>
                    {item.detail && (
                      <div style={{ fontSize: fs(isSquare ? 17 : compact ? 20 : 27), fontWeight: 500, color: brand.muted, lineHeight: 1.24 }}>
                        {item.detail}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        );

        return (
          <InfographicContentShell
            layout={layout}
            header={
              <div style={{ display: 'flex', flexDirection: 'column', gap: isSquare ? 12 : compact ? 16 : 24 }}>
                <BrandHeaderRow spec={spec} brand={brand} theme={theme} timeMs={timeMs} compact={compact || isLandscape} />
                <HighlightedHook
                  hook={spec.hook}
                  highlightWord={spec.highlightWord}
                  brand={brand}
                  theme={theme}
                  timeMs={timeMs}
                  compact={compact}
                  small={true}
                />
              </div>
            }
            body={
              isSquare ? (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.05fr 1fr',
                    gap: 20,
                    alignItems: 'stretch',
                  }}
                >
                  {heroCard}
                  {pointsList}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: isLandscape ? 20 : compact ? 16 : 26 }}>
                  {heroCard}
                  {pointsList}
                </div>
              )
            }
            footer={
              <FooterCtaBlock
                proofLine={spec.proofLine}
                cta={spec.cta}
                sceneRole={spec.sceneRole}
                sceneIndex={spec.sceneIndex}
                sceneTotal={spec.sceneTotal}
                brand={brand}
                theme={theme}
                timeMs={timeMs}
                startMs={1080 + items.length * 280 + 180}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
