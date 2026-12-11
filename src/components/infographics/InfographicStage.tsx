'use client';

import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  getInfographicDimensions,
  InfographicAspectRatio,
  InfographicBrandTokens,
  InfographicSceneSpec,
} from '@/domain/infographics/types';
import { MockupShowcaseTemplate } from './templates/MockupShowcaseTemplate';
import { ChecklistTemplate } from './templates/ChecklistTemplate';
import { BeforeAfterTemplate } from './templates/BeforeAfterTemplate';
import { Steps3Template } from './templates/Steps3Template';
import { StatImpactTemplate } from './templates/StatImpactTemplate';
import { HeroSpotlightTemplate } from './templates/HeroSpotlightTemplate';
import { ComparisonTableTemplate } from './templates/ComparisonTableTemplate';

declare global {
  interface Window {
    __setInfographicTime?: (ms: number) => void;
    __infographicReady?: boolean;
  }
}

export interface InfographicStageProps {
  spec: InfographicSceneSpec;
  brand: InfographicBrandTokens;
  aspectRatio?: InfographicAspectRatio;
  mode?: 'live' | 'frame';
  initialTimeMs?: number;
  loop?: boolean;
  scale?: number;
  replayKey?: number;
  /** En modo captura con inyección directa, retiene __infographicReady hasta recibir el payload real. */
  waitForPayload?: boolean;
}

export function InfographicStage({
  spec,
  brand,
  aspectRatio = '9:16',
  mode = 'live',
  initialTimeMs = 0,
  loop = true,
  scale = 1,
  replayKey = 0,
  waitForPayload = false,
}: InfographicStageProps) {
  const [timeMs, setTimeMs] = useState<number>(initialTimeMs);
  const rafRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const durationMs = Math.max(3000, Math.round((spec.durationSec || 6) * 1000));
  const { width, height } = getInfographicDimensions(aspectRatio);

  // Reloj determinista para captura frame a frame (Electron / Chromium offscreen)
  useEffect(() => {
    if (mode !== 'frame') return;
    setTimeMs(initialTimeMs);
    window.__infographicReady = false;

    window.__setInfographicTime = (ms: number) => {
      flushSync(() => {
        setTimeMs(Math.max(0, ms));
      });
    };

    if (waitForPayload) {
      return () => {
        window.__infographicReady = false;
      };
    }

    let cancelled = false;
    const markReady = async () => {
      try {
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          await document.fonts.ready;
        }
      } catch {
        // continuar con fuentes de sistema si fonts.ready no está disponible
      }

      // Dar 1 frame para que React monte todos los <img> del payload recién inyectado
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      // Esperar carga Y decodificación de bitmap (img.decode) de todas las imágenes antes del primer frame
      try {
        const imgs = Array.from(stageRef.current?.querySelectorAll('img') || []);
        if (imgs.length > 0) {
          await Promise.all(
            imgs.map(async (img) => {
              if (!(img.complete && img.naturalWidth > 0)) {
                await new Promise<void>((resolve) => {
                  const timer = setTimeout(resolve, 6000);
                  const finish = () => {
                    clearTimeout(timer);
                    resolve();
                  };
                  img.addEventListener('load', finish, { once: true });
                  img.addEventListener('error', finish, { once: true });
                });
              }
              if (typeof img.decode === 'function') {
                await img.decode().catch(() => {});
              }
            }),
          );
        }
      } catch {
        // continuar aunque una imagen externa falle
      }

      // Confirmar un repaint limpio tras cargar imágenes y fuentes
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      if (!cancelled) {
        window.__infographicReady = true;
      }
    };
    markReady();

    return () => {
      cancelled = true;
      window.__infographicReady = false;
      delete window.__setInfographicTime;
    };
  }, [mode, initialTimeMs, waitForPayload, spec, brand]);

  // Reloj fluido en tiempo real para vista previa en el editor web
  useEffect(() => {
    if (mode !== 'live') return;
    let startTimestamp: number | null = null;
    setTimeMs(0);

    const tick = (now: number) => {
      if (startTimestamp === null) startTimestamp = now;
      const elapsed = now - startTimestamp;
      if (elapsed >= durationMs) {
        if (loop) {
          // Pausa de 900ms al final del ciclo antes de reiniciar para lectura cómoda
          if (elapsed >= durationMs + 900) {
            startTimestamp = now;
            setTimeMs(0);
          } else {
            setTimeMs(durationMs);
          }
        } else {
          setTimeMs(durationMs);
          return;
        }
      } else {
        setTimeMs(elapsed);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [mode, durationMs, loop, replayKey, spec.archetype]);

  const renderTemplate = () => {
    const props = { spec, brand, aspectRatio, timeMs };
    switch (spec.archetype) {
      case 'hero_spotlight':
        return <HeroSpotlightTemplate {...props} />;
      case 'comparison_table':
        return <ComparisonTableTemplate {...props} />;
      case 'checklist':
        return <ChecklistTemplate {...props} />;
      case 'before_after':
        return <BeforeAfterTemplate {...props} />;
      case 'steps_3':
        return <Steps3Template {...props} />;
      case 'stat_impact':
        return <StatImpactTemplate {...props} />;
      case 'mockup_showcase':
      default:
        return <MockupShowcaseTemplate {...props} />;
    }
  };

  if (scale === 1) {
    return (
      <div ref={stageRef} style={{ width, height, overflow: 'hidden', position: 'relative' }} className="select-none">
        {renderTemplate()}
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      style={{
        width: Math.round(width * scale),
        height: Math.round(height * scale),
        overflow: 'hidden',
        position: 'relative',
      }}
      className="select-none"
    >
      <div
        style={{
          width,
          height,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {renderTemplate()}
      </div>
    </div>
  );
}
