import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { verifyAdmin } from '@/lib/auth/verify-admin';
import { validateAdnId, getSafeAdnDir } from '@/lib/adn-utils';
import { adminDb, adminStorage, saveBufferAndGetPublicUrl } from '@/firebase/admin';
import { invalidateServerCache } from '@/lib/cache/server-ttl-cache';

async function saveMusicInsideAdnFolder(adnId: string, buffer: Buffer): Promise<string | null> {
  try {
    const adnDir = getSafeAdnDir(adnId);
    await fs.access(adnDir);
    const mp3Path = path.join(adnDir, 'music.mp3');
    await fs.writeFile(mp3Path, buffer);

    const localPublicUrl = `/adns/${adnId}/music.mp3`;
    const bpPath = path.join(adnDir, 'blueprint.json');
    try {
      const raw = await fs.readFile(bpPath, 'utf-8');
      const parsed = JSON.parse(raw);
      parsed.background_music_url = localPublicUrl;
      await fs.writeFile(bpPath, JSON.stringify(parsed, null, 2), 'utf-8');
    } catch {
      // blueprint.json opcional
    }
    return localPublicUrl;
  } catch {
    // En Cloud Run / App Hosting el filesystem es de solo lectura -> usar Storage
    return null;
  }
}

async function removeMusicInsideAdnFolder(adnId: string) {
  try {
    const adnDir = getSafeAdnDir(adnId);
    const mp3Path = path.join(adnDir, 'music.mp3');
    await fs.rm(mp3Path, { force: true });

    const bpPath = path.join(adnDir, 'blueprint.json');
    const raw = await fs.readFile(bpPath, 'utf-8');
    const parsed = JSON.parse(raw);
    parsed.background_music_url = '';
    await fs.writeFile(bpPath, JSON.stringify(parsed, null, 2), 'utf-8');
  } catch {
    // ignorar en filesystem de solo lectura
  }
}

export async function POST(req: Request) {
  const adminUid = await verifyAdmin(req);
  if (!adminUid) {
    return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const adnId = String(formData.get('adnId') || '').trim();
    const file = formData.get('file') as File | null;

    if (!adnId || !validateAdnId(adnId)) {
      return NextResponse.json({ success: false, error: 'ID de ADN inválido' }, { status: 400 });
    }
    if (!file) {
      return NextResponse.json({ success: false, error: 'Falta archivo de audio MP3' }, { status: 400 });
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.byteLength < 1024) {
      return NextResponse.json({ success: false, error: 'El archivo MP3 está vacío o es inválido.' }, { status: 400 });
    }

    const musicName = file.name || 'music.mp3';

    // 1. Guardar directamente dentro de la carpeta del ADN (public/adns/{adnId}/music.mp3) cuando es escribible
    let backgroundMusicUrl = await saveMusicInsideAdnFolder(adnId, buffer);
    let storedIn: 'adn_folder' | 'firebase_storage' = 'adn_folder';

    // 2. Fallback para Cloud Run / App Hosting (filesystem read-only): Firebase Storage con URL firmada/token
    if (!backgroundMusicUrl) {
      const safeFileName = musicName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const bucket = adminStorage.bucket();
      const storagePath = `adns/${adnId}/music/${Date.now()}_${safeFileName}`;
      backgroundMusicUrl = await saveBufferAndGetPublicUrl(
        bucket,
        storagePath,
        buffer,
        file.type || 'audio/mpeg',
      );
      storedIn = 'firebase_storage';
    }

    // Sincronizar en Firestore (config_adns/{adnId}) para consistencia entre local, Testing y Producción
    await adminDb.collection('config_adns').doc(adnId).set(
      {
        adnId,
        background_music_url: backgroundMusicUrl,
        musicName,
        storedIn,
        updatedAt: new Date().toISOString(),
        updatedBy: adminUid,
      },
      { merge: true },
    );
    invalidateServerCache('api:adns');

    return NextResponse.json({
      success: true,
      adnId,
      background_music_url: backgroundMusicUrl,
      musicName,
      storedIn,
    });
  } catch (error: any) {
    console.error('[API:ADNS:Music] Error guardando MP3 del ADN:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Error guardando MP3' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const adminUid = await verifyAdmin(req);
  if (!adminUid) {
    return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const adnId = String(body?.adnId || '').trim();
    if (!adnId || !validateAdnId(adnId)) {
      return NextResponse.json({ success: false, error: 'ID de ADN inválido' }, { status: 400 });
    }

    await removeMusicInsideAdnFolder(adnId);

    await adminDb.collection('config_adns').doc(adnId).set(
      {
        adnId,
        background_music_url: '',
        musicName: '',
        updatedAt: new Date().toISOString(),
        updatedBy: adminUid,
      },
      { merge: true },
    );
    invalidateServerCache('api:adns');

    return NextResponse.json({ success: true, adnId });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Error quitando MP3' }, { status: 500 });
  }
}
