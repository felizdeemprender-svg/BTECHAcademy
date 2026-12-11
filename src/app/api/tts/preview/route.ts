import { NextRequest, NextResponse } from 'next/server';
import { generateSpeechV2 } from '@/lib/tts';
import { findVoiceById } from '@/domain/avatars';
import fs from 'fs';

async function buildTtsResponse(text: string, voiceId: string, includeDuration: boolean) {
  const audioFilePath = await generateSpeechV2(text, voiceId);
  const audioBuffer = await fs.promises.readFile(audioFilePath);

  const headers: Record<string, string> = {
    'Content-Type': 'audio/mpeg',
    'Content-Length': audioBuffer.length.toString(),
    'Cache-Control': 'public, max-age=86400',
  };

  if (includeDuration) {
    try {
      const ttsMod = await import('@/lib/tts');
      if (typeof ttsMod.getAudioDuration === 'function') {
        const durationSec = await ttsMod.getAudioDuration(audioFilePath);
        if (Number.isFinite(durationSec) && durationSec > 0) {
          headers['X-Audio-Duration'] = String(Number(durationSec.toFixed(3)));
        }
      }
    } catch {
      // duración opcional
    }
  }

  return new Response(audioBuffer, {
    status: 200,
    headers,
  });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const voiceId = searchParams.get('voiceId') || 'es-AR-TomasNeural';

    // Si no pasan texto, buscar el sampleText del catálogo de avatares
    const catalogVoice = findVoiceById(voiceId);
    const defaultText = catalogVoice?.sampleText || 'Hola, este es un mensaje de prueba con mi voz.';
    const text = searchParams.get('text') || defaultText;

    return await buildTtsResponse(text, voiceId, false);
  } catch (err: any) {
    console.error('[API:TTS:Preview Error]', err);
    return NextResponse.json(
      { error: err?.message || 'Error generando preescucha de voz' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const voiceId = String(body?.voiceId || 'mateo');
    const text = String(body?.text || '').trim();
    if (!text) {
      return NextResponse.json({ error: 'Falta texto para sintetizar voz.' }, { status: 400 });
    }
    return await buildTtsResponse(text, voiceId, true);
  } catch (err: any) {
    console.error('[API:TTS:Preview POST Error]', err);
    return NextResponse.json(
      { error: err?.message || 'Error generando locución TTS' },
      { status: 500 },
    );
  }
}
