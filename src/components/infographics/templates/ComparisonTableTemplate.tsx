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
 * Arquetipo 2: Tabla Comparativa Animada (3 columnas x hasta 5 filas).
 * Adaptativo para 9:16, 4:5, 1:1 y 16:9.
 */
export function ComparisonTableTemplate(props: TemplateProps) {
  const { spec, brand, timeMs } = props;
  const headers = spec.tableHeaders || ['Variable', 'Sin Metodo', 'Con Sistema'];
  const rows =
    spec.tableRows && spec.tableRows.length > 0
      ? spec.tableRows.slice(0, 5)
      : [
          { metric: 'Tiempo semanal', leftValue: '12+ hs', rightValue: '2 hs' },
          { metric: 'Seguimiento', leftValue: 'Manual', rightValue: 'Automatico' },
          { metric: 'Conversion', leftValue: 'Variable', rightValue: 'Predecible' },
          { metric: 'Marca propia', leftValue: 'No', rightValue: '100% Brand' },
        ];

  const tableP = segmentProgress(timeMs, 560, 460, 'easeOutCubic');

  return (
    <InfographicFrame {...props}>
      {(theme, compact, layout) => {
        const isSquare = layout.isSquare;
        const isLandscape = layout.isLandscape;
        const visibleRows = isSquare ? rows.slice(0, 4) : rows;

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
                  borderRadius: theme.cardRadius,
                  border: theme.cardBorder,
                  boxShadow: theme.cardShadow,
                  backgroundColor: theme.cardBg,
                  overflow: 'hidden',
                  opacity: tableP,
                  transform: `translateY(${lerp(36, 0, tableP)}px)`,
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.25fr 1fr 1.15fr',
                    backgroundColor: theme.tableHeaderBg,
                    color: theme.tableHeaderText,
                    padding: isSquare ? '16px 22px' : compact ? '18px 24px' : '24px 30px',
                    fontSize: fs(isSquare ? 20 : compact ? 22 : 26),
                    fontWeight: 900,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  <div>{headers[0]}</div>
                  <div style={{ textAlign: 'center', opacity: 0.8 }}>{headers[1]}</div>
                  <div style={{ textAlign: 'center', color: theme.family === 'pop_bold' ? '#FDE68A' : '#FFFFFF' }}>
                    {headers[2]}
                  </div>
                </div>

                <div>
                  {visibleRows.map((row, idx) => {
                    const rowP = segmentProgress(timeMs, 920 + idx * 320, 420, 'easeOutCubic');
                    const highlightP = segmentProgress(timeMs, 1100 + idx * 320, 320, 'easeOutBack');
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1.25fr 1fr 1.15fr',
                          alignItems: 'center',
                          padding: isSquare ? '16px 22px' : compact ? '18px 24px' : '26px 30px',
                          backgroundColor: idx % 2 === 1 ? theme.tableRowAltBg : 'transparent',
                          borderTop: `2px solid ${theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}`,
                          opacity: rowP,
                          transform: `translateX(${lerp(-24, 0, rowP)}px)`,
                        }}
                      >
                        <div
                          style={{
                            fontFamily: brand.headingFont,
                            fontSize: fs(isSquare ? 23 : compact ? 26 : 32),
                            fontWeight: 800,
                            color: brand.text,
                            lineHeight: 1.2,
                          }}
                        >
                          {row.metric}
                        </div>
                        <div
                          style={{
                            textAlign: 'center',
                            fontSize: fs(isSquare ? 21 : compact ? 24 : 28),
                            fontWeight: 600,
                            color: brand.muted,
                            padding: '0 8px',
                          }}
                        >
                          {row.leftValue}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: isSquare ? '6px 12px' : compact ? '8px 14px' : '10px 18px',
                              borderRadius: 12,
                              backgroundColor: `${brand.primary}${theme.isDark ? '38' : '16'}`,
                              border: `2px solid ${brand.primary}55`,
                              color: theme.isDark ? '#FFFFFF' : brand.primary,
                              fontSize: fs(isSquare ? 21 : compact ? 24 : 28),
                              fontWeight: 900,
                              transform: `scale(${lerp(0.85, 1, highlightP)})`,
                            }}
                          >
                            <span style={{ color: brand.accent }}>✓</span>
                            <span>{row.rightValue}</span>
                          </span>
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
                startMs={920 + visibleRows.length * 320 + 220}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
