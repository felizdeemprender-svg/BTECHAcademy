import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGenerateImagePromptFlow, mockDeductCredits } = vi.hoisted(() => ({
  mockGenerateImagePromptFlow: vi.fn(),
  mockDeductCredits: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/ai/flows/generate-image-prompt', () => ({
  generateImagePromptFlow: mockGenerateImagePromptFlow,
}));

vi.mock('@/lib/payments/credits', () => ({
  calculateImageCost: vi.fn().mockResolvedValue({ providerCost: 0.02, billedCost: 0.04 }),
  deductCredits: mockDeductCredits,
}));

import { POST } from '../route';

describe('API Route /api/ai/generate-image', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_GENAI_API_KEY = 'fake-google-key';
  });

  it('devuelve únicamente el prompt sugerido sin llamar a Google Imagen cuando mode === "prompt_only"', async () => {
    mockGenerateImagePromptFlow.mockResolvedValueOnce(
      'Editorial photograph of an artisanal sourdough bakery kitchen with warm morning sunlight',
    );
    const fetchSpy = vi.spyOn(global, 'fetch');

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'prompt_only',
        courseTitle: 'Panadería de Masa Madre',
        keywords: 'Panadería de Masa Madre, fermentación, masa madre',
        contextHint: 'Temática: fermentación | Módulos: 1. Madre activa; 2. Horneado',
        channel: 'thumbnails',
        imageStyle: 'cartoon',
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.generatedPrompt).toBe(
      'Editorial photograph of an artisanal sourdough bakery kitchen with warm morning sunlight',
    );
    expect(json.imageDataUrl).toBeUndefined();
    expect(mockGenerateImagePromptFlow).toHaveBeenCalledWith(
      expect.objectContaining({
        courseTitle: 'Panadería de Masa Madre',
        keywords: 'Panadería de Masa Madre, fermentación, masa madre',
        contextHint: 'Temática: fermentación | Módulos: 1. Madre activa; 2. Horneado',
        channel: 'thumbnails',
        imageStyle: 'cartoon',
      }),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('respeta el prompt manual (customPrompt) sin sobreescribirlo con Gemini al generar la imagen', async () => {
    const customPrompt =
      'Close-up photography of acoustic guitar strings in a cozy wooden studio, warm tungsten light';

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { data: 'ZmFrZS1pbWFnZS1iYXNlNjQ=' } }],
            },
          },
        ],
      }),
    } as any);

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        prompt: customPrompt,
        courseTitle: 'Guitarra Acústica desde Cero',
        channel: 'thumbnails',
        engine: 'premium',
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mockGenerateImagePromptFlow).not.toHaveBeenCalled();
    expect(json.generatedPrompt).toBe(customPrompt);
    expect(json.imageDataUrl).toBe('data:image/jpeg;base64,ZmFrZS1pbWFnZS1iYXNlNjQ=');
  });

  it('respeta el estilo de imagen seleccionado y evita imponer fotografía en una ilustración', async () => {
    let capturedBody: any = null;
    vi.spyOn(global, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedBody = JSON.parse(init?.body as string);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { data: 'aWxsdXN0cmF0aW9u' } }] } }],
        }),
      } as any;
    });

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'A learner building confidence',
        imageStyle: 'cartoon',
        channel: 'social',
        adnId: '01_CINEMA',
        engine: 'premium',
      }),
    });

    const res = await POST(req);
    const prompt = capturedBody?.contents?.[0]?.parts?.[0]?.text;
    expect(res.status).toBe(200);
    expect(prompt).toContain('Modern expressive cartoon illustration');
    expect(prompt).toContain('no photorealism');
    expect(prompt.toLowerCase()).not.toContain('photography');
    expect(prompt.toLowerCase()).not.toContain('movie still');
    expect(prompt).not.toContain('High-end photography');
  });

  it('usa fallback neutro sin sesgo corporativo si Gemini falla en mode === "prompt_only"', async () => {
    mockGenerateImagePromptFlow.mockRejectedValueOnce(new Error('Gemini quota exceeded'));

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'prompt_only',
        courseTitle: 'Huerta Orgánica Urbana',
        channel: 'thumbnails',
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.generatedPrompt).toContain('Photorealistic image, natural professional lighting');
    expect(json.generatedPrompt).toContain('representing "Huerta Orgánica Urbana"');
    expect(json.generatedPrompt.toLowerCase()).not.toContain('business');
    expect(json.generatedPrompt.toLowerCase()).not.toContain('office');
  });

  it('inyecta visual_directive del ADN (adnId) en el prompt de Google Imagen', async () => {
    let capturedBody: any = null;
    vi.spyOn(global, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedBody = JSON.parse(init?.body as string);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { data: 'emVuLWltYWdl' } }] } }],
        }),
      } as any;
    });

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Therapy room with warm light',
        adnId: '10_ZENHARMONY',
        channel: 'video',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const sentText = capturedBody?.contents?.[0]?.parts?.[0]?.text;
    expect(sentText).toContain('ADN mood, palette and lighting:');
    expect(sentText).toContain('Warm natural sunlight');
    expect(sentText).toContain('organic tones');
  });

  it('usa Aspect Ratio 16:9 cuando channel es "pillar" y deduce créditos al usuario', async () => {
    let capturedBody: any = null;
    vi.spyOn(global, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedBody = JSON.parse(init?.body as string);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { data: 'cGlsbGFyLWltZw==' } }] } }],
        }),
      } as any;
    });

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Equipo ejecutivo colaborando en sala moderna',
        channel: 'pillar',
        engine: 'premium',
        uid: 'tutor-1',
        role: 'tutor',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const sentText = capturedBody?.contents?.[0]?.parts?.[0]?.text;
    expect(sentText).toContain('Aspect Ratio: 16:9.');
    expect(mockDeductCredits).toHaveBeenCalledWith(
      'tutor-1',
      { providerCost: 0.02, billedCost: 0.04 },
      'image_generation_premium',
      'tutor',
    );
  });

  it('usa Aspect Ratio 9:16 cuando channel es "social"', async () => {
    let capturedBody: any = null;
    vi.spyOn(global, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedBody = JSON.parse(init?.body as string);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { data: 'c29jaWFsLWltZw==' } }] } }],
        }),
      } as any;
    });

    const req = new NextRequest('http://localhost:9002/api/ai/generate-image', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Escena vertical para reel',
        channel: 'social',
        engine: 'premium',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const sentText = capturedBody?.contents?.[0]?.parts?.[0]?.text;
    expect(sentText).toContain('Aspect Ratio: 9:16.');
  });
});
