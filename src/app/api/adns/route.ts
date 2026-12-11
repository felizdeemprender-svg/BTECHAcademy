import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { getOrLoadServerCache } from '@/lib/cache/server-ttl-cache';

const ADNS_CACHE_KEY = 'api:adns';
const ADNS_CACHE_TTL_MS = 60_000;

async function loadAllAdnsUncached() {
    let adnsDir = path.join(process.cwd(), 'public', 'adns');
    
    // Fallback para Next.js Standalone (en App Hosting)
    try {
      await fs.access(adnsDir);
    } catch {
      // Intentar subir dos niveles desde .next/standalone
      const standaloneFallback = path.join(process.cwd(), '..', '..', 'public', 'adns');
      try {
        await fs.access(standaloneFallback);
        adnsDir = standaloneFallback;
      } catch {
        // Si aún no se encuentra, dejar el original para que el error sea claro
      }
    }

    const files = await fs.readdir(adnsDir, { withFileTypes: true });

    // Cargar overrides persistentes desde Firestore (música por ADN)
    const musicOverrides: Record<string, { background_music_url?: string; musicName?: string }> = {};
    try {
      const { adminDb } = await import('@/firebase/admin');
      const snap = await adminDb.collection('config_adns').get();
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d) {
          musicOverrides[docSnap.id] = {
            background_music_url: typeof d.background_music_url === 'string' ? d.background_music_url : undefined,
            musicName: typeof d.musicName === 'string' ? d.musicName : undefined,
          };
        }
      });
    } catch {
      // Continuar con valores locales de blueprint.json si Firestore no está disponible
    }
    
    const adns = await Promise.all(files.map(async (dirent) => {
      try {
        if (dirent.isDirectory()) {
          // ADN Modular 2.0
          const manifestPath = path.join(adnsDir, dirent.name, 'manifest.json');
          const manifestContent = await fs.readFile(manifestPath, 'utf-8');
          const manifest = JSON.parse(manifestContent);
          
          const loadJsonModule = async (filename: string) => {
            try {
              const p = path.join(adnsDir, dirent.name, filename);
              const raw = await fs.readFile(p, 'utf-8');
              return JSON.parse(raw);
            } catch {
              return null;
            }
          };

          const [blueprint, typography, motion, composition, globalFx, engine] = await Promise.all([
            loadJsonModule('blueprint.json'),
            loadJsonModule('typography.json'),
            loadJsonModule('motion.json'),
            loadJsonModule('composition.json'),
            loadJsonModule('global-fx.json'),
            loadJsonModule('engine.json')
          ]);

          let hasLocalMp3 = false;
          try {
            await fs.access(path.join(adnsDir, dirent.name, 'music.mp3'));
            hasLocalMp3 = true;
          } catch {
            hasLocalMp3 = false;
          }

          const override = musicOverrides[dirent.name];
          const resolvedMusicUrl = hasLocalMp3
            ? `/adns/${dirent.name}/music.mp3`
            : override && override.background_music_url !== undefined
              ? override.background_music_url
              : (blueprint?.background_music_url || '');
          const mergedBlueprint = blueprint
            ? { ...blueprint, background_music_url: resolvedMusicUrl }
            : { background_music_url: resolvedMusicUrl };

          return {
            ...manifest,
            id: dirent.name,
            isModular: true,
            defaultSlices: blueprint?.slices || [],
            hasBlueprint: !!blueprint,
            default_blueprint: mergedBlueprint,
            background_music_url: resolvedMusicUrl,
            musicName: override?.musicName || '',
            typography_engine: typography,
            typography: typography,
            motion_engine: motion,
            motion: motion,
            composition: composition,
            global_fx: globalFx,
            fx: globalFx,
            engine: engine
          };
        } else if (dirent.name.endsWith('.json')) {
          // ADN Legado 1.0
          const content = await fs.readFile(path.join(adnsDir, dirent.name), 'utf-8');
          const legacy = JSON.parse(content);
          return {
            ...legacy,
            isModular: false
          };
        }
        return null;
      } catch (e) {
        console.error(`[API:ADNS] Error processing ${dirent.name}:`, e);
        return null;
      }
    }));

    // Filtrar nulos y ordenar
    return adns.filter(a => a !== null).sort((a, b) => a!.id.localeCompare(b!.id));
}

export async function GET() {
  try {
    const { value: validAdns, hit } = await getOrLoadServerCache(
      ADNS_CACHE_KEY,
      ADNS_CACHE_TTL_MS,
      loadAllAdnsUncached,
    );

    return NextResponse.json(
      { success: true, adns: validAdns },
      {
        headers: {
          'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
          'X-Cache': hit ? 'HIT' : 'MISS',
        },
      },
    );
  } catch (error: any) {
    console.error("[API:ADNS] Error loading files:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
