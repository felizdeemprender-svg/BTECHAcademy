import type { InfographicArchetype } from '@/domain/infographics/types';

export interface InfographicSceneArchetypeOverride {
  sceneIndex: number;
  archetype: InfographicArchetype;
}

export function resolveInfographicReelArchetypes(
  existingArchetypes: readonly (InfographicArchetype | undefined)[],
  fallbackArchetypes: readonly InfographicArchetype[],
  override?: InfographicSceneArchetypeOverride,
): InfographicArchetype[] {
  const sceneCount = Math.max(existingArchetypes.length, fallbackArchetypes.length);
  return Array.from({ length: sceneCount }, (_, index) => {
    if (override?.sceneIndex === index + 1) return override.archetype;
    return existingArchetypes[index] || fallbackArchetypes[index] || fallbackArchetypes[0] || 'hero_spotlight';
  });
}

export function requireCompleteInfographicReel<T>(
  scenes: readonly T[],
  expectedSceneCount: number,
): T[] {
  if (scenes.length !== expectedSceneCount) {
    throw new Error(
      `La IA devolvió ${scenes.length} escenas; se necesitan ${expectedSceneCount} para mantener la coherencia del Reel.`,
    );
  }
  return [...scenes];
}
