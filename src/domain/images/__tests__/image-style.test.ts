import { describe, expect, it } from 'vitest';
import {
  IMAGE_VISUAL_STYLE_META,
  ImageVisualStyleSchema,
  resolveImageMoodDirective,
  resolveImageVisualStyle,
  type ImageVisualStyle,
} from '../image-style';

const addedStyles = [
  'anime',
  'watercolor',
  'pixel_art',
  'collage',
  'vector_minimalist',
  'retro_vintage',
  'cinematic',
] as const satisfies readonly ImageVisualStyle[];

describe('estilos visuales de imagen', () => {
  it('expone metadatos completos y acepta cada categoría nueva', () => {
    for (const style of addedStyles) {
      expect(ImageVisualStyleSchema.parse(style)).toBe(style);
      expect(IMAGE_VISUAL_STYLE_META[style].label).toBeTruthy();
      expect(IMAGE_VISUAL_STYLE_META[style].promptHint).toBeTruthy();
      expect(resolveImageVisualStyle(style)).toBe(style);
    }
  });

  it('mantiene lenguaje fotográfico en Cinematográfico y lo elimina en Anime', () => {
    const directive = 'Professional photography, movie still, dramatic lighting';

    expect(resolveImageMoodDirective(directive, 'cinematic')).toBe(directive);
    expect(resolveImageMoodDirective(directive, 'anime')).not.toMatch(/photography|movie still/i);
  });
});
