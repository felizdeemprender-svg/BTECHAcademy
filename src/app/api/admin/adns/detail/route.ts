import { NextResponse } from 'next/server';
import { loadAdnConfig } from '@/lib/adn-utils';
import { verifyAdmin } from '@/lib/auth/verify-admin';

export async function POST(req: Request) {
  const adminUid = await verifyAdmin(req);
  if (!adminUid) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  try {
    const { adnId } = await req.json();
    if (!adnId) return NextResponse.json({ success: false, error: "Falta ID del ADN" }, { status: 400 });

    try {
      const blueprint = await loadAdnConfig(adnId);
      const { getSafeAdnDir } = await import('@/lib/adn-utils');
      const fsPromises = await import('fs/promises');
      const pathMod = await import('path');
      let hasLocalMp3 = false;
      try {
        await fsPromises.access(pathMod.join(getSafeAdnDir(adnId), 'music.mp3'));
        hasLocalMp3 = true;
      } catch {
        hasLocalMp3 = false;
      }

      let backgroundMusicUrl: string = hasLocalMp3
        ? `/adns/${adnId}/music.mp3`
        : (blueprint.background_music_url || blueprint.default_blueprint?.background_music_url || '');
      let musicName = hasLocalMp3 ? 'music.mp3' : '';
      try {
        const { adminDb } = await import('@/firebase/admin');
        const ovSnap = await adminDb.collection('config_adns').doc(adnId).get();
        if (ovSnap.exists) {
          const ov = ovSnap.data();
          if (!hasLocalMp3 && typeof ov?.background_music_url === 'string') {
            backgroundMusicUrl = ov.background_music_url;
          }
          if (typeof ov?.musicName === 'string' && ov.musicName) {
            musicName = ov.musicName;
          }
        }
      } catch {
        // fallback al blueprint en disco
      }

      // Resumir el blueprint
      const slices = blueprint.slices || blueprint.default_blueprint?.slices || [];
      const summary = {
        name: blueprint.name || "Sin nombre",
        description: blueprint.description || "Sin descripción",
        totalSlices: slices.length,
        narrative: slices.map((s: any) => s.segment_label || "FRAGMENTO"),
        hasHook: slices.some((s: any) => s.segment_label === 'GANCHO'),
        hasCTA: slices.some((s: any) => s.segment_label === 'CTA'),
        totalDuration: slices.reduce((acc: number, s: any) => acc + (s.duration || 0), 0),
        background_music_url: backgroundMusicUrl,
        musicName,
      };

      return NextResponse.json({ success: true, summary });
    } catch {
      return NextResponse.json({ success: false, error: "Blueprint no encontrado o inválido" }, { status: 404 });
    }

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}