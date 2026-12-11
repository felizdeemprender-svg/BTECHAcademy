'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { InfographicStage } from '@/components/infographics/InfographicStage';
import {
  createDefaultInfographicSpec,
  decodeInfographicPayload,
  InfographicArchetype,
  InfographicArchetypeSchema,
  InfographicAspectRatio,
  InfographicRenderPayload,
  normalizeInfographicRenderPayload,
  parseInfographicAspectRatio,
  resolveInfographicBrandFromSystem,
} from '@/domain/infographics/types';

declare global {
  interface Window {
    __setInfographicPayload?: (rawPayload: unknown) => boolean;
  }
}

function RenderInfographicContent() {
  const params = useParams();
  const searchParams = useSearchParams();

  const rawArchetype = typeof params?.archetype === 'string' ? params.archetype : 'hero_spotlight';
  const parsedArchetype = InfographicArchetypeSchema.safeParse(rawArchetype);
  const archetype: InfographicArchetype = parsedArchetype.success ? parsedArchetype.data : 'hero_spotlight';

  const mode = searchParams?.get('mode') === 'frame' ? 'frame' : 'live';
  const expectsInjected = searchParams?.get('injected') === '1';
  const initialTimeMs = Math.max(0, Number(searchParams?.get('t') || 0) || 0);
  const queryFormat: InfographicAspectRatio = parseInfographicAspectRatio(searchParams?.get('format'));
  const queryStyle = searchParams?.get('style') || 'editorial';
  const queryBrandName = searchParams?.get('brand') || undefined;
  const encodedPayload = searchParams?.get('p') || '';

  const [injectedPayload, setInjectedPayload] = useState<InfographicRenderPayload | null>(null);

  useEffect(() => {
    window.__setInfographicPayload = (rawPayload: unknown) => {
      const normalized = normalizeInfographicRenderPayload(rawPayload);
      if (normalized) {
        setInjectedPayload(normalized);
        return true;
      }
      return false;
    };
    return () => {
      delete window.__setInfographicPayload;
    };
  }, []);

  const resolved = useMemo(() => {
    if (injectedPayload) {
      return {
        spec: { ...injectedPayload.spec, archetype: injectedPayload.spec.archetype || archetype },
        brand: injectedPayload.brand,
        aspectRatio: injectedPayload.aspectRatio || queryFormat,
      };
    }
    if (encodedPayload) {
      const decoded = decodeInfographicPayload(encodedPayload);
      if (decoded) {
        return {
          spec: { ...decoded.spec, archetype: decoded.spec.archetype || archetype },
          brand: decoded.brand,
          aspectRatio: decoded.aspectRatio || queryFormat,
        };
      }
    }
    return {
      spec: createDefaultInfographicSpec(archetype),
      brand: resolveInfographicBrandFromSystem({
        visualStyleId: queryStyle,
        brandName: queryBrandName,
      }),
      aspectRatio: queryFormat,
    };
  }, [injectedPayload, encodedPayload, archetype, queryFormat, queryStyle, queryBrandName]);

  const waitForPayload = expectsInjected && !injectedPayload;

  return (
    <main
      style={{
        margin: 0,
        padding: 0,
        backgroundColor: '#000000',
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        overflow: 'hidden',
      }}
    >
      <InfographicStage
        spec={resolved.spec}
        brand={resolved.brand}
        aspectRatio={resolved.aspectRatio}
        mode={mode}
        initialTimeMs={initialTimeMs}
        loop={mode === 'live'}
        waitForPayload={waitForPayload}
      />
    </main>
  );
}

export default function RenderInfographicArchetypePage() {
  return (
    <Suspense fallback={null}>
      <RenderInfographicContent />
    </Suspense>
  );
}
