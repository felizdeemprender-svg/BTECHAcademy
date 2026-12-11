/**
 * Configuraciones de idioma y modismos regionales para generación de contenido con IA.
 * Soporta variantes dialectales (Rioplatense, Neutro Latam, Peninsular España, Inglés).
 */

export type SupportedLanguage = 'es-AR' | 'es-LA' | 'es-ES' | 'en-US';

export interface LanguageOption {
  readonly id: SupportedLanguage;
  readonly code: SupportedLanguage;
  readonly label: string;
  readonly shortLabel: string;
  readonly badge: string;
  readonly description: string;
  readonly defaultVoices: readonly string[];
  readonly aiDirectives: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  {
    id: 'es-AR',
    code: 'es-AR',
    label: 'Español Rioplatense (Argentina / Uruguay)',
    shortLabel: 'Rioplatense (AR)',
    badge: 'AR',
    description: 'Voseo natural: vos, tenés, descubrí, sumate, hacé, mirá.',
    defaultVoices: ['es-AR-TomasNeural', 'es-AR-ElenaNeural'],
    aiDirectives: `MODISMO Y DIALECTO OBLIGATORIO: Español Rioplatense (Argentina/Uruguay).
- Debes usar el voseo riguroso en segunda persona: usa "vos", "tenés", "podés", "descubrí", "sumate", "hacé", "inscribite", "mirá", "empezá", "lográ", "armá", "conocé".
- PROHIBIDO el tuteo neutro o peninsular (NO uses "tú", "tienes", "puedes", "descubre", "únete", "inscríbete", "hazlo", "empieza").
- Mantén un tono profesional, cercano, empático y auténtico rioplatense, sin modismos lunfardos exagerados pero con naturalidad argentina.`
  },
  {
    id: 'es-LA',
    code: 'es-LA',
    label: 'Español Neutro (Latinoamérica)',
    shortLabel: 'Neutro (Latam)',
    badge: 'LATAM',
    description: 'Tuteo estándar internacional: tú, tienes, descubre, únete.',
    defaultVoices: ['es-MX-JorgeNeural', 'es-MX-DaliaNeural', 'es-CO-GonzaloNeural', 'es-CO-SalomeNeural'],
    aiDirectives: `MODISMO Y DIALECTO OBLIGATORIO: Español Neutro Latinoamericano.
- Usa el tuteo estándar internacional en segunda persona: "tú", "tienes", "puedes", "descubre", "únete", "inscríbete", "mira", "empieza", "logra", "hazlo".
- Evita modismos locales o regionalismos específicos de un solo país.`
  },
  {
    id: 'es-ES',
    code: 'es-ES',
    label: 'Español Peninsular (España)',
    shortLabel: 'España (ES)',
    badge: 'ES',
    description: 'Tuteo y giros de España: tú tienes, apúntate, descubre.',
    defaultVoices: ['es-ES-AlvaroNeural', 'es-ES-ElviraNeural'],
    aiDirectives: `MODISMO Y DIALECTO OBLIGATORIO: Español de España (Penínsular).
- Usa la segunda persona peninsular: "tú tienes", "descubre", "apúntate", "inscríbete", "echa un vistazo", "hazte con".
- PROHIBIDO el voseo (no uses "vos", "tenés", "hacé").`
  },
  {
    id: 'en-US',
    code: 'en-US',
    label: 'English (US)',
    shortLabel: 'English (US)',
    badge: 'US',
    description: 'American English: you, discover, join now, start.',
    defaultVoices: ['en-US-GuyNeural', 'en-US-JennyNeural'],
    aiDirectives: `MANDATORY LANGUAGE: English (United States).
- All generated texts (headlines, paragraphs, bullets, voiceovers, on-screen text, hooks, captions) must be written in natural, high-converting US English.`
  }
];

export function getLanguageOption(langId?: string | null): LanguageOption {
  if (!langId) return SUPPORTED_LANGUAGES[0];
  const found = SUPPORTED_LANGUAGES.find(l => l.id.toLowerCase() === langId.toLowerCase());
  return found || SUPPORTED_LANGUAGES[0];
}

export function getLanguageDirectives(langId?: string | null): string {
  return getLanguageOption(langId).aiDirectives;
}

/**
 * Devuelve una voz TTS Edge Neural acorde al idioma/modismo, alternando
 * determinísticamente entre los locutores disponibles según `pieceIndex`.
 */
export function resolveDefaultVoiceForLanguage(
  langId?: string | null,
  pieceIndex: number = 0,
): string {
  const voices = getLanguageOption(langId).defaultVoices;
  if (!voices || voices.length === 0) return 'es-AR-TomasNeural';
  const safeIndex = Math.abs(Math.floor(Number.isFinite(pieceIndex) ? pieceIndex : 0));
  return voices[safeIndex % voices.length];
}

const VOICE_TO_SHORT_ALIAS: Record<string, string> = {
  'es-ar-tomasneural': 'tomas',
  'es-ar-elenaneural': 'elena',
  'es-mx-jorgeneural': 'jorge',
  'es-mx-dalianeural': 'dalia',
  'es-co-gonzaloneural': 'gonzalo',
  'es-co-salomeneural': 'salome',
  'es-es-alvaroneural': 'alvaro',
  'es-es-elviraneural': 'elvira',
  'en-us-guyneural': 'guy',
  'en-us-jennyneural': 'jenny',
};

export function isVoiceMatchingLanguage(voiceId: string | undefined | null, langId?: string | null): boolean {
  if (!voiceId) return false;
  const v = voiceId.trim().toLowerCase();
  const allowed = getLanguageOption(langId).defaultVoices;
  return allowed.some((fullVoice) => {
    const low = fullVoice.toLowerCase();
    const alias = VOICE_TO_SHORT_ALIAS[low];
    return v === low || (alias && v === alias);
  });
}

/**
 * Resuelve la voz TTS efectiva de una pieza:
 * - Si el tutor eligió una voz manualmente (`isManualSelection`), se respeta siempre.
 * - Si es automática o un valor heredado incompatible (ej. 'mateo' español en campaña 'es-AR'),
 *   aplica la alternancia de locutores del idioma/modismo configurado.
 */
export function resolveEffectiveVoiceForPiece(
  currentVoiceId: string | undefined | null,
  langId: string | undefined | null,
  pieceIndex: number = 0,
  isManualSelection: boolean = false,
): string {
  const cleaned = (currentVoiceId || '').trim();
  if (isManualSelection && cleaned) {
    return cleaned;
  }
  if (cleaned && isVoiceMatchingLanguage(cleaned, langId)) {
    return cleaned;
  }
  return resolveDefaultVoiceForLanguage(langId, pieceIndex);
}
