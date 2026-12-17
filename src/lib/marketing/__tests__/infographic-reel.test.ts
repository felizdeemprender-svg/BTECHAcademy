import { describe, expect, it } from 'vitest';

import { resolveDefaultReelSequence } from '@/domain/infographics/types';
import {
  requireCompleteInfographicReel,
  resolveInfographicReelArchetypes,
} from '../infographic-reel';

describe('resolveInfographicReelArchetypes', () => {
  it('mantiene el arco completo al solicitar regenerar una escena y aplica su variante al reel', () => {
    const result = resolveInfographicReelArchetypes(
      ['hero_spotlight', 'comparison_table', 'stat_impact'],
      resolveDefaultReelSequence(3),
      { sceneIndex: 2, archetype: 'steps_3' },
    );

    expect(result).toEqual(['hero_spotlight', 'steps_3', 'stat_impact']);
    expect(result).toHaveLength(3);
  });

  it('completa arquetipos faltantes sin acortar la secuencia del reel', () => {
    const result = resolveInfographicReelArchetypes(
      ['hero_spotlight', undefined, 'stat_impact'],
      resolveDefaultReelSequence(3),
    );

    expect(result).toEqual(['hero_spotlight', 'comparison_table', 'stat_impact']);
  });

  it('rechaza una respuesta incompleta en vez de guardar un Reel con escenas faltantes', () => {
    expect(() => requireCompleteInfographicReel([{ hook: 'A' }], 3)).toThrow(
      'La IA devolvió 1 escenas; se necesitan 3',
    );
  });
});
