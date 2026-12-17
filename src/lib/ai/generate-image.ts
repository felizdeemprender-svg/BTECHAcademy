import { generateImagePromptFlow } from '@/ai/flows/generate-image-prompt';
import fs from 'fs';
import path from 'path';
import {
  IMAGE_VISUAL_STYLE_META,
  resolveImageMoodDirective,
  resolveImageVisualStyle,
  type ImageVisualStyle,
} from '@/domain/images/image-style';

function getAdnVisualDirective(adnId?: string): string {
  if (!adnId) return '';
  try {
    const mPath = path.join(process.cwd(), 'public', 'adns', adnId, 'manifest.json');
    if (fs.existsSync(mPath)) {
      const manifest = JSON.parse(fs.readFileSync(mPath, 'utf8'));
      return manifest.visual_directive || '';
    }
  } catch {}
  return '';
}

export async function generateImage(params: {
  prompt?: string;
  keywords?: string;
  courseTitle?: string;
  contextHint?: string;
  engine?: string;
  channel?: string;
  uid?: string;
  role?: string;
  aspectRatio?: '1:1' | '9:16' | '16:9';
  adnId?: string;
  imageStyle?: ImageVisualStyle;
}): Promise<string> {
  const {
    prompt,
    keywords,
    courseTitle,
    contextHint,
    engine,
    channel,
    uid,
    role,
    aspectRatio,
    adnId,
    imageStyle: requestedImageStyle,
  } = params;
  const imageStyle = resolveImageVisualStyle(requestedImageStyle);
  const finalKeywords = keywords || courseTitle || 'education, learning';
  const hasCustomPrompt = typeof prompt === 'string' && prompt.trim().length > 0;
  let finalPrompt = hasCustomPrompt
    ? prompt.trim()
    : `${IMAGE_VISUAL_STYLE_META[imageStyle].promptHint} representing "${courseTitle || finalKeywords}"`;

  if (!hasCustomPrompt && (keywords || contextHint || courseTitle)) {
    try {
      finalPrompt = await generateImagePromptFlow({
        keywords: finalKeywords,
        contextHint: contextHint || '',
        courseTitle: courseTitle || keywords || '',
        channel: channel || 'video',
        imageStyle,
        uid: uid,
        role: role
      });
    } catch (e) {
      console.warn('[generateImage] Falló Gemini prompt gen', e);
    }
  }

  const apiKey = process.env.GOOGLE_GENAI_API_KEY;
  if (!apiKey) throw new Error('No GOOGLE_GENAI_API_KEY');

  const adnDirective = resolveImageMoodDirective(getAdnVisualDirective(adnId), imageStyle);
  const imageStyleHint = IMAGE_VISUAL_STYLE_META[imageStyle].promptHint;
  const directiveSuffix = adnDirective
    ? ` ADN mood, palette and lighting: ${adnDirective}. Keep the selected image medium as the priority.`
    : '';

  const promptPremium = `${finalPrompt.trim()}. Image medium: ${imageStyleHint}.${directiveSuffix} No text, words, letters or watermarks. Aspect Ratio: ${aspectRatio || '1:1'}.`;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent?key=${apiKey}`;

  const reqBody = {
    contents: [{ parts: [{ text: promptPremium }] }]
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody)
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Error Imagen');

  const b64 = data.predictions?.[0]?.bytesBase64Encoded || data.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData?.data;
  if (!b64) throw new Error('No se devolvió imagen en la respuesta.');

  // Cobrar por la imagen generada
  if (uid) {
    try {
      const { calculateImageCost, deductCredits } = await import('@/lib/payments/credits');
      const cost = await calculateImageCost(1);
      
      const isAdmin = role === 'admin';
      console.log("--- [DEBUG IA] AUDITORÍA AUTOMÁTICA (IMAGEN PREMIUM) ---");
      console.log(`> Usuario: ${uid} (${role})`);
      console.log(`> Acción Detectada: image_generation_premium`);
      console.log(`> Cantidad: 1 imagen`);
      console.log(`> Costo Proveedor: $${cost.providerCost}`);
      console.log(`> Cobro al Tutor: $${isAdmin ? '0 (Admin Gratis)' : cost.billedCost}`);
      console.log("----------------------------------------------------------");

      await deductCredits(uid, cost, 'image_generation_premium', role || 'tutor');
    } catch (err) {
      console.warn('[generateImage] No se pudo deducir créditos:', err);
    }
  }

  // Retornar Data URL directamente
  return `data:image/jpeg;base64,${b64}`;
}
