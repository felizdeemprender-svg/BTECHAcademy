import { z } from 'zod';

export const ImageVisualStyleSchema = z.enum([
  'realistic',
  'cartoon',
  '3d',
  'editorial',
  'anime',
  'watercolor',
  'pixel_art',
  'collage',
  'vector_minimalist',
  'retro_vintage',
  'cinematic',
]);

export type ImageVisualStyle = z.infer<typeof ImageVisualStyleSchema>;

export const IMAGE_VISUAL_STYLE_META: Record<
  ImageVisualStyle,
  { label: string; promptHint: string }
> = {
  realistic: {
    label: 'Fotografía realista',
    promptHint: 'Photorealistic image, natural professional lighting, realistic materials and authentic details',
  },
  cartoon: {
    label: 'Caricatura / ilustración',
    promptHint: 'Modern expressive cartoon illustration, clean vector-like shapes, vibrant coordinated colors, no photorealism',
  },
  '3d': {
    label: 'Render 3D moderno',
    promptHint: 'Modern polished 3D render, dimensional forms, tactile materials, soft studio lighting, no photorealistic photography',
  },
  editorial: {
    label: 'Editorial / revista',
    promptHint: 'Premium editorial magazine artwork, refined composition, subtle texture, art-directed and non-photorealistic',
  },
  anime: {
    label: 'Anime / manga',
    promptHint: 'Anime and manga illustration, expressive line art, cel-shaded forms, dynamic composition, vivid colors, no photorealism',
  },
  watercolor: {
    label: 'Acuarela / pintura',
    promptHint: 'Hand-painted watercolor illustration, translucent washes, visible paper grain, organic edges, expressive color, no photography',
  },
  pixel_art: {
    label: 'Pixel art',
    promptHint: 'Pixel art illustration, deliberate pixel clusters, limited palette, crisp sprite-like shapes, retro game aesthetic, no photorealism',
  },
  collage: {
    label: 'Collage',
    promptHint: 'Mixed-media editorial collage, layered cut-paper shapes, tactile textures, bold composition, no photorealism',
  },
  vector_minimalist: {
    label: 'Vectorial minimalista',
    promptHint: 'Minimalist vector illustration, geometric forms, clean lines, limited palette, generous negative space, no photorealism',
  },
  retro_vintage: {
    label: 'Retro / vintage',
    promptHint: 'Retro vintage illustration, screen-printed shapes, aged paper texture, muted nostalgic palette, no photorealism',
  },
  cinematic: {
    label: 'Fotografía cinematográfica',
    promptHint: 'Cinematic photography, dramatic film lighting, atmospheric depth, intentional lens composition, subtle film grain, rich color grading',
  },
};

export function resolveImageVisualStyle(value: unknown): ImageVisualStyle {
  const parsed = ImageVisualStyleSchema.safeParse(value);
  return parsed.success ? parsed.data : 'realistic';
}

export function resolveImageMoodDirective(
  directive: string,
  style: ImageVisualStyle,
): string {
  if (style === 'realistic' || style === 'cinematic') return directive;
  return directive
    .replace(/\b(?:photograph(?:y|ic)?|photojournalism|movie still)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
