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

export function MockupShowcaseTemplate(props: TemplateProps) {
  const { spec, brand, timeMs } = props;
  const cardP = segmentProgress(timeMs, 560, 540, 'easeOutCubic');
  const items = spec.items.slice(0, 4);

  return (
    <InfographicFrame {...props}>
      {(theme, compact, layout) => {
        const isSquare = layout.isSquare;
        const isLandscape = layout.isLandscape;

        return (
          <InfographicContentShell
            layout={layout}
            header={
              <div style={{ display: 'flex', flexDirection: 'column', gap: isSquare ? 12 : compact ? 16 : 26 }}>
                <BrandHeaderRow spec={spec} brand={brand} theme={theme} timeMs={timeMs} compact={compact || isLandscape} />
                <HighlightedHook
                  hook={spec.hook}
                  highlightWord={spec.highlightWord}
                  brand={brand}
                  theme={theme}
                  timeMs={timeMs}
                  compact={compact}
                  small={isSquare}
                />
              </div>
            }
            body={
              <div
                style={{
                  backgroundColor: theme.cardBg,
                  borderRadius: theme.cardRadius,
                  border: theme.cardBorder,
                  boxShadow: theme.cardShadow,
                  padding: isSquare ? 24 : compact ? 28 : 42,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: isSquare ? 16 : compact ? 18 : 26,
                  opacity: cardP,
                  transform: `translateY(${lerp(42, 0, cardP)}px) scale(${lerp(0.96, 1, cardP)})`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: `2px solid ${theme.isDark ? 'rgba(255,255,255,0.1)' : brand.surfaceAlt}`,
                    paddingBottom: isSquare ? 12 : compact ? 16 : 22,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontFamily: brand.headingFont, fontSize: fs(isSquare ? 28 : compact ? 31 : 40), fontWeight: 900, color: brand.text }}>
                      {spec.cardTitle || 'Lo que incluye'}
                    </div>
                    {spec.cardSubtitle && (
                      <div style={{ fontSize: fs(isSquare ? 20 : compact ? 22 : 27), fontWeight: 500, color: brand.muted }}>
                        {spec.cardSubtitle}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {[brand.primary, brand.accent, `${brand.primary}55`].map((dot, idx) => (
                      <span key={idx} style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: dot, display: 'inline-block' }} />
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    display: isSquare ? 'grid' : 'flex',
                    gridTemplateColumns: isSquare ? '1fr 1fr' : undefined,
                    flexDirection: isSquare ? undefined : 'column',
                    gap: isSquare ? 12 : compact ? 14 : 20,
                  }}
                >
                  {items.map((item, idx) => {
                    const rowP = segmentProgress(timeMs, 940 + idx * 280, 440, 'easeOutCubic');
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: isSquare ? 12 : 20,
                          padding: isSquare ? '14px 16px' : compact ? '14px 18px' : '20px 24px',
                          borderRadius: 16,
                          backgroundColor: theme.cardAltBg,
                          border: `2px solid ${brand.primary}20`,
                          opacity: rowP,
                          transform: `translateX(${lerp(-28, 0, rowP)}px)`,
                        }}
                      >
                        <div
                          style={{
                            width: isSquare ? 38 : 48,
                            height: isSquare ? 38 : 48,
                            borderRadius: 10,
                            backgroundColor: brand.primary,
                            color: '#FFFFFF',
                            fontSize: fs(isSquare ? 18 : 22),
                            fontWeight: 900,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ fontSize: fs(isSquare ? 22 : compact ? 26 : 33), fontWeight: 800, color: brand.text, lineHeight: 1.18 }}>
                            {item.label}
                          </div>
                          {item.detail && (
                            <div style={{ fontSize: fs(isSquare ? 18 : compact ? 21 : 27), fontWeight: 500, color: brand.muted, lineHeight: 1.26 }}>
                              {item.detail}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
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
                startMs={940 + items.length * 280 + 180}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
