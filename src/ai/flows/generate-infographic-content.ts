import { z } from 'zod';
import { generateWithAuditing } from '@/ai/genkit';
import {
  createDefaultInfographicSpec,
  InfographicArchetypeSchema,
  InfographicSceneRoleSchema,
  InfographicSceneSpecSchema,
  resolveDefaultArchetypeForPhase,
  resolveDefaultReelSequence,
  resolveNarrativeRolesForSequence,
} from '@/domain/infographics/types';

const truncateOptional = (maxLen: number) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (typeof v !== 'string') return undefined;
      const trimmed = v.trim();
      return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
    });

export const GenerateInfographicContentInputSchema = z.object({
  courseTitle: z
    .string()
    .transform((v) => v.trim().slice(0, 160))
    .pipe(z.string().min(2)),
  landingContext: truncateOptional(3500),
  targetAudience: truncateOptional(800),
  funnelPhase: truncateOptional(160),
  archetype: InfographicArchetypeSchema.optional(),
  sceneArchetypes: z.array(InfographicArchetypeSchema).min(1).max(5).optional(),
  sceneRole: InfographicSceneRoleSchema.optional(),
  sceneIndex: z.number().int().min(1).max(5).optional(),
  sceneTotal: z.number().int().min(1).max(5).optional(),
  storyContext: truncateOptional(2000),
  pieceContext: truncateOptional(2000),
  sceneCount: z.number().int().min(1).max(5).default(1),
  language: z.string().default('es'),
  landingUrl: truncateOptional(400),
  mentorUrl: truncateOptional(400),
  tutorId: z.string().min(1),
  tutorRole: z.string().default('mentor'),
});

export type GenerateInfographicContentInput = z.infer<typeof GenerateInfographicContentInputSchema>;

export const GenerateInfographicContentOutputSchema = z.object({
  hook: z.string(),
  caption: z.string(),
  scenes: z.array(InfographicSceneSpecSchema).min(1).max(5),
});

export type GenerateInfographicContentOutput = z.infer<typeof GenerateInfographicContentOutputSchema>;

function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('La IA no devolvió un objeto JSON válido para la infografía.');
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

export async function generateInfographicContent(
  rawInput: GenerateInfographicContentInput,
): Promise<GenerateInfographicContentOutput> {
  const input = GenerateInfographicContentInputSchema.parse(rawInput);
  const effectiveCount = input.sceneArchetypes?.length
    ? Math.max(1, Math.min(5, input.sceneArchetypes.length))
    : input.sceneCount;
  const chosenArchetype =
    input.sceneArchetypes?.[0] || input.archetype || resolveDefaultArchetypeForPhase(input.funnelPhase);
  const sequenceArchetypes =
    input.sceneArchetypes && input.sceneArchetypes.length === effectiveCount
      ? input.sceneArchetypes
      : effectiveCount === 1
        ? [chosenArchetype]
        : [chosenArchetype, ...resolveDefaultReelSequence(effectiveCount).filter((a) => a !== chosenArchetype)].slice(
            0,
            effectiveCount,
          );
  const sequenceRoles =
    effectiveCount === 1 && input.sceneRole
      ? [input.sceneRole]
      : resolveNarrativeRolesForSequence(effectiveCount);
  const effectiveTotal = input.sceneTotal || effectiveCount;
  const effectiveStartIndex = input.sceneIndex || 1;

  const sequencePlanText = sequenceArchetypes
    .map((arch, idx) => {
      const role = sequenceRoles[idx];
      const sceneNum = effectiveCount === 1 ? effectiveStartIndex : idx + 1;
      const roleDesc =
        role === 'hook'
          ? 'APERTURA / GANCHO (frena el scroll y abre la tensión; NO incluyas CTA de venta, usá proofLine como transición que invite a seguir mirando)'
          : role === 'body'
            ? 'DESARROLLO / VALOR (continúa el hilo de la escena anterior con pruebas, tabla, métricas o pasos; NO repitas el gancho inicial ni pongas CTA de venta)'
            : role === 'cta'
              ? 'CIERRE / CTA (remata la historia iniciada en la escena 1 con autoridad y un CTA claro hacia la oferta)'
              : 'ESCENA ÚNICA COMPLETA (Story completa: abre con gancho, desarrolla el valor y cierra con CTA)';
      return `  - Escena ${sceneNum}/${effectiveTotal} | archetype="${arch}" | sceneRole="${role}": ${roleDesc}`;
    })
    .join('\n');

  const prompt = `Sos un director creativo especializado en Reels y Stories infográficos de alto impacto (5 a 7 segundos por escena, lectura rápida en móvil, cero paja).

DATOS DEL PRODUCTO / CAMPAÑA:
- Curso o Programa: ${input.courseTitle}
- Público objetivo: ${input.targetAudience || 'Emprendedores y profesionales digitales'}
- Fase del embudo: ${input.funnelPhase || 'Captación y diagnóstico'}
- Idioma: ${input.language}
- Cantidad de escenas infográficas a generar: ${effectiveCount} (de ${effectiveTotal} totales)
- Plan narrativo continuo obligatorio (respetar orden, archetype y sceneRole exactos):
${sequencePlanText}
${input.storyContext ? `- Continuidad con el resto del Reel (otras escenas de esta misma pieza):\n${input.storyContext}\n` : ''}- Enlace real de la landing de venta: ${input.landingUrl || 'No especificado'}
- Contexto específico de esta pieza dentro de la campaña (respetar esta fase y acción, manteniendo el foco en el producto y la landing): ${input.pieceContext || 'Sin contexto específico adicional'}
- Enlace del perfil del mentor: ${input.mentorUrl || 'No especificado'}
- Contexto adicional: ${input.landingContext || 'Sin contexto adicional'}

REGLAS ESTRICTAS DE DISEÑO, CONTINUIDAD Y COPIA:
1. CONTINUIDAD NARRATIVA OBLIGATORIA:
   - TODAS las escenas y piezas (incluida la 2da, 3ra o cualquier fase de campaña) deben mantener el foco concreto en el Curso/Programa y la Landing vinculada; nunca generes consejos genéricos desconectados del producto ni pierdas la referencia a la oferta.
   - Si hay varias escenas, forman UNA SOLA HISTORIA continua: la Escena 1 abre el gancho (sin CTA), las intermedias desarrollan el argumento/datos/tabla (sin repetir gancho ni CTA) y SOLO la última escena remata con el CTA de cierre.
   - Si estás regenerando una sola escena dentro de un Reel (ver "Continuidad con el resto del Reel"), adaptá el texto para que conecte fluidamente con las escenas vecinas sin repetir sus títulos ni romper el arco.
2. Cada texto debe ser ultra conciso para leerse en móvil sin cortar palabras ni desbordar:
   - caption: si hay "Enlace real de la landing de venta", incluilo explícitamente en el llamado a la acción del caption (no digas solo "enlace del perfil").
   - kicker: máx 4 palabras en mayúsculas.
   - hook: máx 11 palabras, directo y magnético (en escenas "body" es el subtítulo/idea de esa placa; en "cta" es la frase de cierre).
   - highlightWord: 1 o 2 palabras EXACTAS contenidas dentro de hook para resaltar en badge.
   - items: 3 ítems (o 4 en checklist). Cada label máx 8 palabras, detail máx 10 palabras.
   - Si el arquetipo es "hero_spotlight", completá cardTitle (máx 6 palabras), cardSubtitle (máx 10 palabras) y 3 items breves.
   - Si el arquetipo es "comparison_table", completá tableHeaders (exactamente 3 títulos muy cortos, ej: ["Variable", "Sin Método", "Con Sistema"]) y tableRows (3 o 4 filas con { "metric", "leftValue", "rightValue" }, cada celda máx 4 palabras).
   - Si el arquetipo es "before_after", completá beforeTitle, afterTitle, beforeItems (3 ítems cortos) y afterItems (3 ítems cortos).
   - Si el arquetipo es "stat_impact", completá statValue, statNumericEnd (número entero), statPrefix, statSuffix, statLabel, statDonutPercent (entero 55 a 98) y statSeries (5 o 6 valores crecientes entre 15 y 100).
   - proofLine: 1 línea breve (en "hook"/"body" sirve de puente a la siguiente escena; en "cta"/"standalone" es autoridad o cierre).
   - cta: llamada a la acción clara (máx 8 palabras; dejalo vacío "" en escenas con sceneRole "hook" o "body").
   - durationSec: entre 5 y 7.
3. No uses emojis en los textos.
4. Responde ÚNICAMENTE con un JSON válido con EXACTAMENTE ${effectiveCount} escena(s) en "scenes":
{
  "hook": "gancho principal del post",
  "caption": "copy listo para publicar en redes con llamado a la acción y enlace",
  "scenes": [
    {
      "archetype": "${sequenceArchetypes[0]}",
      "sceneRole": "${sequenceRoles[0]}",
      "durationSec": 6,
      "kicker": "...",
      "hook": "...",
      "highlightWord": "...",
      "cardTitle": "...",
      "cardSubtitle": "...",
      "items": [{ "label": "...", "detail": "..." }],
      "tableHeaders": ["Variable", "Sin Método", "Con Sistema"],
      "tableRows": [{ "metric": "...", "leftValue": "...", "rightValue": "..." }],
      "beforeTitle": "...",
      "afterTitle": "...",
      "beforeItems": ["..."],
      "afterItems": ["..."],
      "statValue": "...",
      "statNumericEnd": 340,
      "statPrefix": "+",
      "statSuffix": "%",
      "statLabel": "...",
      "statDonutPercent": 86,
      "statSeries": [20, 35, 50, 72, 100],
      "proofLine": "...",
      "cta": "..."
    }
  ]
}`;

  const response = await generateWithAuditing(
    {
      prompt,
      config: { temperature: 0.45 },
      context: {
        uid: input.tutorId,
        role: input.tutorRole,
      },
    },
    'infographic_content_generation',
    input.tutorId,
  );

  const rawText = (response?.text || '').trim();
  const parsed = extractJsonObject(rawText) as Record<string, unknown>;
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const cleanLandingUrl = input.landingUrl?.trim() || undefined;
  const cleanMentorUrl = input.mentorUrl?.trim() || undefined;

  const normalizedScenes = Array.from({ length: effectiveCount }).map((_, idx) => {
    const sceneObj = rawScenes[idx];
    const s = (sceneObj && typeof sceneObj === 'object' ? sceneObj : {}) as Record<string, unknown>;
    const expectedArch = sequenceArchetypes[idx] || chosenArchetype;
    const expectedRole = sequenceRoles[idx] || 'standalone';
    const sceneNum = effectiveCount === 1 ? effectiveStartIndex : idx + 1;
    const archParse = InfographicArchetypeSchema.safeParse(s.archetype);
    const sceneArch = input.sceneArchetypes?.[idx] || (archParse.success ? archParse.data : expectedArch);
    const fallback = createDefaultInfographicSpec(sceneArch, {
      sceneRole: expectedRole,
      sceneIndex: effectiveTotal > 1 ? sceneNum : undefined,
      sceneTotal: effectiveTotal > 1 ? effectiveTotal : undefined,
      ...(cleanLandingUrl ? { landingUrl: cleanLandingUrl } : {}),
    });
    const sceneLandingUrl =
      cleanLandingUrl ||
      (typeof s.landingUrl === 'string' && s.landingUrl.trim() ? s.landingUrl.trim() : fallback.landingUrl);
    // Preservar siempre la referencia de landingUrl sin pisarla cuando la IA devuelve un campo propio
    const sceneWithLandingRef = {
      ...fallback,
      ...s,
      archetype: sceneArch,
      sceneRole: expectedRole,
      sceneIndex: effectiveTotal > 1 ? sceneNum : undefined,
      sceneTotal: effectiveTotal > 1 ? effectiveTotal : undefined,
      cta: expectedRole === 'hook' || expectedRole === 'body' ? '' : (typeof s.cta === 'string' ? s.cta : fallback.cta),
      ...(sceneLandingUrl ? { landingUrl: sceneLandingUrl } : {}),
    };
    const validated = InfographicSceneSpecSchema.safeParse(sceneWithLandingRef);
    return validated.success ? validated.data : fallback;
  });

  let finalCaption =
    typeof parsed.caption === 'string' && parsed.caption.trim()
      ? parsed.caption.trim()
      : `${normalizedScenes[0].hook}. ${normalizedScenes[0].cta || ''}`.trim();

  const linksToAppend: string[] = [];
  if (cleanLandingUrl && !finalCaption.includes(cleanLandingUrl)) {
    linksToAppend.push(`Accedé al programa: ${cleanLandingUrl}`);
  }
  if (cleanMentorUrl && !finalCaption.includes(cleanMentorUrl)) {
    linksToAppend.push(`Conocé al mentor: ${cleanMentorUrl}`);
  }
  if (linksToAppend.length > 0) {
    finalCaption = `${finalCaption}\n\n${linksToAppend.join('\n')}`;
  }

  return GenerateInfographicContentOutputSchema.parse({
    hook: typeof parsed.hook === 'string' && parsed.hook.trim() ? parsed.hook.trim() : normalizedScenes[0].hook,
    caption: finalCaption,
    scenes: normalizedScenes,
  });
}
