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

export function BeforeAfterTemplate(props: TemplateProps) {
  const { spec, brand, timeMs } = props;

  const beforeItems =
    spec.beforeItems && spec.beforeItems.length > 0
      ? spec.beforeItems.slice(0, 4)
      : spec.items.slice(0, 3).map((i) => i.label);
  const afterItems =
    spec.afterItems && spec.afterItems.length > 0
      ? spec.afterItems.slice(0, 4)
      : spec.items.slice(0, 3).map((i) => i.detail || i.label);

  const beforeBoxP = segmentProgress(timeMs, 560, 480, 'easeOutCubic');
  const arrowP = segmentProgress(timeMs, 1500, 380, 'easeOutBack');
  const afterBoxP = segmentProgress(timeMs, 1740, 520, 'easeOutCubic');

  return (
    <InfographicFrame {...props}>
      {(theme, compact, layout) => {
        const isSquare = layout.isSquare;
        const isLandscape = layout.isLandscape;
        const sideBySide = isSquare || isLandscape;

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
                  small={isSquare}
                />
              </div>
            }
            body={
              <div
                style={{
                  display: sideBySide ? 'grid' : 'flex',
                  gridTemplateColumns: sideBySide ? '1fr auto 1fr' : undefined,
                  flexDirection: sideBySide ? undefined : 'column',
                  alignItems: sideBySide ? 'stretch' : undefined,
                  gap: sideBySide ? 16 : compact ? 12 : 20,
                }}
              >
                <div
                  style={{
                    backgroundColor: theme.cardBg,
                    borderRadius: theme.cardRadius,
                    border: theme.cardBorder,
                    boxShadow: theme.cardShadow,
                    padding: sideBySide ? '24px 22px' : compact ? '20px 24px' : '28px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: sideBySide ? 14 : compact ? 10 : 16,
                    opacity: beforeBoxP,
                    transform: `translateX(${lerp(-36, 0, beforeBoxP)}px)`,
                  }}
                >
                  <div style={{ fontSize: fs(isSquare ? 20 : compact ? 22 : 26), fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#EF4444' }}>
                    {spec.beforeTitle || 'ANTES'}
                  </div>
                  {beforeItems.map((line, idx) => {
                    const p = segmentProgress(timeMs, 780 + idx * 200, 340, 'easeOutCubic');
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 12,
                          fontSize: fs(isSquare ? 22 : compact ? 24 : 30),
                          fontWeight: 600,
                          color: brand.muted,
                          lineHeight: 1.28,
                          opacity: p,
                          transform: `translateY(${lerp(12, 0, p)}px)`,
                        }}
                      >
                        <span style={{ color: '#EF4444', fontWeight: 900, fontSize: fs(22) }}>✕</span>
                        <span>{line}</span>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    alignSelf: 'center',
                    width: 48,
                    height: 48,
                    borderRadius: 999,
                    backgroundColor: brand.accent,
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: fs(26),
                    fontWeight: 900,
                    opacity: Math.min(1, arrowP),
                    transform: `scale(${lerp(0.6, 1, arrowP)})`,
                  }}
                >
                  {sideBySide ? '→' : '↓'}
                </div>

                <div
                  style={{
                    backgroundColor: brand.primary,
                    borderRadius: theme.cardRadius,
                    border: theme.family === 'pop_bold' ? `4px solid ${brand.text}` : `3px solid ${brand.primary}`,
                    boxShadow: theme.cardShadow,
                    padding: sideBySide ? '24px 22px' : compact ? '20px 24px' : '30px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: sideBySide ? 14 : compact ? 10 : 16,
                    color: '#FFFFFF',
                    opacity: afterBoxP,
                    transform: `translateX(${lerp(36, 0, afterBoxP)}px)`,
                  }}
                >
                  <div style={{ fontSize: fs(isSquare ? 20 : compact ? 22 : 26), fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#FDE68A' }}>
                    {spec.afterTitle || 'DESPUES'}
                  </div>
                  {afterItems.map((line, idx) => {
                    const p = segmentProgress(timeMs, 1980 + idx * 220, 360, 'easeOutCubic');
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 12,
                          fontSize: fs(isSquare ? 22 : compact ? 25 : 31),
                          fontWeight: 700,
                          color: '#FFFFFF',
                          lineHeight: 1.28,
                          opacity: p,
                          transform: `translateY(${lerp(14, 0, p)}px)`,
                        }}
                      >
                        <span style={{ color: '#4ADE80', fontWeight: 900, fontSize: fs(22) }}>✓</span>
                        <span>{line}</span>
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
                startMs={2800}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
