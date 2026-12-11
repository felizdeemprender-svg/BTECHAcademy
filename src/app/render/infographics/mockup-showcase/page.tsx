'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { InfographicStage } from '@/components/infographics/InfographicStage';
import {
  createDefaultInfographicSpec,
  InfographicBrandTokensSchema,
} from '@/domain/infographics/types';

function MockupShowcaseDemo() {
  const searchParams = useSearchParams();
  const mode = searchParams?.get('mode') === 'frame' ? 'frame' : 'live';
  const initialTimeMs = Math.max(0, Number(searchParams?.get('t') || 0) || 0);

  return (
    <InfographicStage
      spec={createDefaultInfographicSpec('mockup_showcase')}
      brand={InfographicBrandTokensSchema.parse({
        primary: '#7D4B28',
        accent: '#D97706',
        surface: '#FBF7F2',
        surfaceAlt: '#EFE1D0',
        text: '#211915',
        muted: '#6E5A4B',
      })}
      aspectRatio="9:16"
      mode={mode}
      initialTimeMs={initialTimeMs}
      loop={mode === 'live'}
    />
  );
}

export default function MockupShowcasePage() {
  return (
    <Suspense fallback={null}>
      <MockupShowcaseDemo />
    </Suspense>
  );
}
