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
 * Arquetipo 3: Grafico KPI + Curva de Tendencia SVG + Donut Circular Animado.
 * Adaptativo para 9:16, 4:5, 1:1 y 16:9.
 */
export function StatImpactTemplate(props: TemplateProps) {
  const { spec, brand, timeMs } = props;

  const cardP = segmentProgress(timeMs, 520, 520, 'easeOutCubic');
  const counterP = segmentProgress(timeMs, 760, 1450, 'easeOutCubic');
  const curveP = segmentProgress(timeMs, 1100, 1200, 'easeInOutQuad');
  const barsSeries = spec.statSeries && spec.statSeries.length >= 3 ? spec.statSeries : [24, 38, 52, 70, 86, 100];
  const donutTarget = typeof spec.statDonutPercent === 'number' ? spec.statDonutPercent : 86;
  const donutCurrent = Math.round(lerp(0, donutTarget, counterP));

  let displayedStat = spec.statValue || '+340%';
  if (typeof spec.statNumericEnd === 'number' && !Number.isNaN(spec.statNumericEnd)) {
    const currentVal = Math.round(lerp(0, spec.statNumericEnd, counterP));
    displayedStat = `${spec.statPrefix || ''}${currentVal}${spec.statSuffix || ''}`;
  }

  const supportItems = spec.items.slice(0, 2);

  const chartW = 760;
  const chartH = 190;
  const points = barsSeries.map((v, i) => {
    const x = (i / Math.max(1, barsSeries.length - 1)) * (chartW - 60) + 30;
    const y = chartH - 18 - (v / 100) * (chartH - 42);
    return { x, y };
  });
  const polylinePath = points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');

  return (
    <InfographicFrame {...props}>
      {(theme, compact, layout) => {
        const isSquare = layout.isSquare;
        const isLandscape = layout.isLandscape;
        const donutSize = isSquare ? 132 : 164;
        const donutCenter = donutSize / 2;
        const donutRadius = isSquare ? 50 : 62;
        const donutCirc = 2 * Math.PI * donutRadius;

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
                  padding: isSquare ? 24 : compact ? 28 : 40,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: isSquare ? 16 : compact ? 20 : 28,
                  opacity: cardP,
                  transform: `translateY(${lerp(36, 0, cardP)}px)`,
                }}
              >
                {/* Fila superior: Gran KPI + Donut animado */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                    <div
                      style={{
                        fontFamily: brand.headingFont,
                        fontSize: fs(isSquare ? 78 : compact ? 88 : 114),
                        fontWeight: 900,
                        lineHeight: 0.96,
                        letterSpacing: '-0.04em',
                        color: theme.isDark ? brand.accent : brand.primary,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {displayedStat}
                    </div>
                    {spec.statLabel && (
                      <div style={{ fontSize: fs(isSquare ? 22 : compact ? 25 : 32), fontWeight: 700, color: brand.text, lineHeight: 1.24 }}>
                        {spec.statLabel}
                      </div>
                    )}
                  </div>

                  {/* Grafico Donut circular */}
                  <div style={{ position: 'relative', width: donutSize, height: donutSize, flexShrink: 0 }}>
                    <svg width={donutSize} height={donutSize} viewBox={`0 0 ${donutSize} ${donutSize}`} style={{ transform: 'rotate(-90deg)' }}>
                      <circle
                        cx={donutCenter}
                        cy={donutCenter}
                        r={donutRadius}
                        fill="none"
                        stroke={theme.isDark ? 'rgba(255,255,255,0.12)' : `${brand.primary}20`}
                        strokeWidth={isSquare ? 13 : 16}
                      />
                      <circle
                        cx={donutCenter}
                        cy={donutCenter}
                        r={donutRadius}
                        fill="none"
                        stroke={brand.accent}
                        strokeWidth={isSquare ? 13 : 16}
                        strokeLinecap="round"
                        strokeDasharray={donutCirc}
                        strokeDashoffset={donutCirc * (1 - donutCurrent / 100)}
                      />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span style={{ fontSize: fs(isSquare ? 24 : 30), fontWeight: 900, color: brand.text, fontVariantNumeric: 'tabular-nums' }}>
                        {donutCurrent}%
                      </span>
                      <span style={{ fontSize: fs(isSquare ? 11 : 13), fontWeight: 700, color: brand.muted, textTransform: 'uppercase' }}>
                        Eficacia
                      </span>
                    </div>
                  </div>
                </div>

                {/* Grafico combinado: Barras + Curva SVG */}
                <div
                  style={{
                    position: 'relative',
                    height: isSquare ? 140 : isLandscape ? 250 : compact ? 170 : 230,
                    padding: '20px 22px 14px',
                    borderRadius: 18,
                    backgroundColor: theme.cardAltBg,
                    border: `2px solid ${brand.primary}22`,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      inset: '20px 22px 14px 22px',
                      display: 'flex',
                      alignItems: 'flex-end',
                      gap: 16,
                    }}
                  >
                    {barsSeries.map((val, idx) => {
                      const barP = segmentProgress(timeMs, 980 + idx * 140, 500, 'easeOutCubic');
                      const isPeak = idx === barsSeries.length - 1;
                      const barHeightPct = Math.max(8, Math.round(val * barP));
                      return (
                        <div
                          key={idx}
                          style={{
                            flex: 1,
                            height: '100%',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'flex-end',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: `${barHeightPct}%`,
                              borderRadius: '12px 12px 4px 4px',
                              backgroundColor: isPeak ? brand.accent : `${brand.primary}${idx >= barsSeries.length - 2 ? 'CC' : '55'}`,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    preserveAspectRatio="none"
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                  >
                    <path
                      d={polylinePath}
                      fill="none"
                      stroke={theme.isDark ? '#FFFFFF' : brand.text}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="1100"
                      strokeDashoffset={lerp(1100, 0, curveP)}
                    />
                    {points.map((pt, i) => {
                      const dotP = segmentProgress(timeMs, 1180 + i * 140, 260, 'easeOutBack');
                      return (
                        <circle
                          key={i}
                          cx={pt.x}
                          cy={pt.y}
                          r={lerp(0, i === points.length - 1 ? 10 : 7, dotP)}
                          fill={i === points.length - 1 ? brand.accent : brand.primary}
                          stroke="#FFFFFF"
                          strokeWidth="3"
                        />
                      );
                    })}
                  </svg>
                </div>

                {supportItems.length > 0 && (
                  <div
                    style={{
                      display: isSquare ? 'grid' : 'flex',
                      gridTemplateColumns: isSquare ? '1fr 1fr' : undefined,
                      flexDirection: isSquare ? undefined : 'column',
                      gap: isSquare ? 14 : 12,
                    }}
                  >
                    {supportItems.map((item, idx) => {
                      const p = segmentProgress(timeMs, 2050 + idx * 240, 380, 'easeOutCubic');
                      return (
                        <div
                          key={idx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            fontSize: fs(isSquare ? 21 : compact ? 24 : 30),
                            fontWeight: 700,
                            color: brand.text,
                            opacity: p,
                            transform: `translateX(${lerp(-20, 0, p)}px)`,
                          }}
                        >
                          <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: brand.accent, flexShrink: 0 }} />
                          <span>{item.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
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
                startMs={2450}
                compact={compact || isLandscape}
              />
            }
          />
        );
      }}
    </InfographicFrame>
  );
}
