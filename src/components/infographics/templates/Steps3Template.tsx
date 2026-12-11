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

export function Steps3Template(props: TemplateProps) {
  const { spec, brand, timeMs } = props;
  const steps = spec.items.slice(0, 3);
  const lineProgress = segmentProgress(timeMs, 720, 1700, 'easeInOutQuad');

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
              isSquare ? (
                <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {/* Barra de conexion horizontal para 1:1 */}
                  <div
                    style={{
                      position: 'absolute',
                      top: 36,
                      left: 36,
                      right: '31%',
                      height: 6,
                      borderRadius: 999,
                      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.16)' : `${brand.primary}24`,
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ height: '100%', width: `${Math.round(lineProgress * 100)}%`, backgroundColor: brand.accent }} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, steps.length)}, 1fr)`, gap: 18, position: 'relative', zIndex: 1 }}>
                    {steps.map((step, idx) => {
                      const stepStart = 680 + idx * 450;
                      const badgeP = segmentProgress(timeMs, stepStart, 360, 'easeOutBack');
                      const cardP = segmentProgress(timeMs, stepStart + 100, 420, 'easeOutCubic');
                      return (
                        <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                          <div
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: theme.family === 'pop_bold' ? 14 : 20,
                              backgroundColor: idx === steps.length - 1 ? brand.accent : brand.primary,
                              border: theme.family === 'pop_bold' ? `3px solid ${brand.text}` : 'none',
                              boxShadow: theme.family === 'pop_bold' ? `4px 4px 0px ${brand.text}` : 'none',
                              color: '#FFFFFF',
                              fontFamily: brand.headingFont,
                              fontSize: fs(30),
                              fontWeight: 900,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              opacity: Math.min(1, badgeP),
                              transform: `scale(${lerp(0.65, 1, badgeP)})`,
                            }}
                          >
                            0{idx + 1}
                          </div>
                          <div
                            style={{
                              flex: 1,
                              minHeight: 220,
                              backgroundColor: theme.cardBg,
                              borderRadius: theme.cardRadius,
                              border: theme.cardBorder,
                              boxShadow: theme.cardShadow,
                              padding: '22px 20px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10,
                              opacity: cardP,
                              transform: `translateY(${lerp(28, 0, cardP)}px)`,
                            }}
                          >
                            <div style={{ fontFamily: brand.headingFont, fontSize: fs(27), fontWeight: 900, color: brand.text, lineHeight: 1.18 }}>
                              {step.label}
                            </div>
                            {step.detail && (
                              <div style={{ fontSize: fs(21), fontWeight: 500, color: brand.muted, lineHeight: 1.32 }}>
                                {step.detail}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: isLandscape ? 24 : compact ? 20 : 34 }}>
                  <div
                    style={{
                      position: 'absolute',
                      left: compact ? 38 : 44,
                      top: 44,
                      bottom: 44,
                      width: 6,
                      borderRadius: 999,
                      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.16)' : `${brand.primary}24`,
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ width: '100%', height: `${Math.round(lineProgress * 100)}%`, backgroundColor: brand.accent }} />
                  </div>

                  {steps.map((step, idx) => {
                    const stepStart = 680 + idx * 500;
                    const badgeP = segmentProgress(timeMs, stepStart, 380, 'easeOutBack');
                    const cardP = segmentProgress(timeMs, stepStart + 120, 460, 'easeOutCubic');
                    return (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 24, position: 'relative', zIndex: 1 }}>
                        <div
                          style={{
                            width: compact ? 78 : 92,
                            height: compact ? 78 : 92,
                            borderRadius: theme.family === 'pop_bold' ? 16 : 24,
                            backgroundColor: idx === steps.length - 1 ? brand.accent : brand.primary,
                            border: theme.family === 'pop_bold' ? `3px solid ${brand.text}` : 'none',
                            boxShadow: theme.family === 'pop_bold' ? `5px 5px 0px ${brand.text}` : 'none',
                            color: '#FFFFFF',
                            fontFamily: brand.headingFont,
                            fontSize: fs(compact ? 32 : 40),
                            fontWeight: 900,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            opacity: Math.min(1, badgeP),
                            transform: `scale(${lerp(0.65, 1, badgeP)})`,
                          }}
                        >
                          0{idx + 1}
                        </div>

                        <div
                          style={{
                            flex: 1,
                            backgroundColor: theme.cardBg,
                            borderRadius: theme.cardRadius,
                            border: theme.cardBorder,
                            boxShadow: theme.cardShadow,
                            padding: compact ? '20px 24px' : '28px 32px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            opacity: cardP,
                            transform: `translateX(${lerp(36, 0, cardP)}px)`,
                          }}
                        >
                          <div style={{ fontFamily: brand.headingFont, fontSize: fs(compact ? 30 : 37), fontWeight: 900, color: brand.text, lineHeight: 1.18 }}>
                            {step.label}
                          </div>
                          {step.detail && (
                            <div style={{ fontSize: fs(compact ? 22 : 28), fontWeight: 500, color: brand.muted, lineHeight: 1.32 }}>
                              {step.detail}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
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
                startMs={2350}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
