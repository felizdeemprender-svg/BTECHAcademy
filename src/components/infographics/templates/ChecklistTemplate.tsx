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

export function ChecklistTemplate(props: TemplateProps) {
  const { spec, brand, timeMs } = props;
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
                  display: isSquare ? 'grid' : 'flex',
                  gridTemplateColumns: isSquare ? '1fr 1fr' : undefined,
                  flexDirection: isSquare ? undefined : 'column',
                  gap: isSquare ? 16 : isLandscape ? 18 : compact ? 14 : 24,
                }}
              >
                {items.map((item, idx) => {
                  const cardP = segmentProgress(timeMs, 600 + idx * 340, 420, 'easeOutCubic');
                  const checkP = segmentProgress(timeMs, 820 + idx * 340, 320, 'easeOutBack');
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: isSquare ? 'column' : 'row',
                        alignItems: isSquare ? 'flex-start' : 'center',
                        gap: isSquare ? 14 : 22,
                        padding: isSquare ? '20px 22px' : compact ? '18px 24px' : '24px 30px',
                        borderRadius: theme.cardRadius,
                        backgroundColor: theme.cardBg,
                        border: checkP > 0.5 && theme.family !== 'pop_bold' ? `3px solid ${brand.primary}` : theme.cardBorder,
                        boxShadow: theme.cardShadow,
                        opacity: cardP,
                        transform: `translateY(${lerp(28, 0, cardP)}px)`,
                      }}
                    >
                      <div
                        style={{
                          width: isSquare ? 44 : compact ? 48 : 58,
                          height: isSquare ? 44 : compact ? 48 : 58,
                          borderRadius: theme.family === 'pop_bold' ? 12 : 16,
                          backgroundColor: checkP > 0.15 ? brand.accent : theme.cardAltBg,
                          border: theme.family === 'pop_bold' ? `3px solid ${brand.text}` : 'none',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          transform: `scale(${lerp(0.75, 1, checkP)})`,
                        }}
                      >
                        <svg width={isSquare ? 24 : 30} height={isSquare ? 24 : 30} viewBox="0 0 24 24" fill="none">
                          <path
                            d="M5 13l4 4L19 7"
                            stroke="#FFFFFF"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeDasharray="28"
                            strokeDashoffset={lerp(28, 0, Math.min(1, checkP))}
                          />
                        </svg>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <div style={{ fontSize: fs(isSquare ? 24 : compact ? 28 : 34), fontWeight: 800, color: brand.text, lineHeight: 1.18 }}>
                          {item.label}
                        </div>
                        {item.detail && (
                          <div style={{ fontSize: fs(isSquare ? 19 : compact ? 22 : 27), fontWeight: 500, color: brand.muted, lineHeight: 1.26 }}>
                            {item.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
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
                startMs={820 + items.length * 340 + 200}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
