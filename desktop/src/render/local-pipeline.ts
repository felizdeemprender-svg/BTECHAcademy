import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { renderFullVideo, type EngineRequest, type EngineSlice } from '../../../src/lib/video/engine';
import { preprocessSceneVoice } from '../../../src/lib/video/audio-preprocess';
import {
  resolveCampaignStorageFolderNames,
  sanitizeCampaignFolderName,
} from '../../../src/lib/video/campaign-storage-path';
import { InfographicCaptureSession } from './infographic-capturer';
import { getOrCreateDriveFolder, uploadMp4ToDrive } from './drive-uploader';

const execFileAsync = promisify(execFile);

export type HwEncoderKind = 'nvenc' | 'qsv' | 'videotoolbox' | 'cpu';

export interface LocalCapabilities {
  hwEncoder: HwEncoderKind;
  ffmpegVersion: string;
}

export interface DesktopSceneInput {
  sceneType: 'image' | 'infographic';
  imageUrl?: string;
  infographicSpec?: Record<string, unknown>;
  infographicBrand?: Record<string, unknown>;
  infographicAspectRatio?: '9:16' | '4:5' | '1:1' | '16:9';
  text: string;
  subtitle?: string;
  watermark?: string;
  voiceover?: string;
  voiceAudioUrl?: string;
  segment_label?: string;
  duration: number;
}

export interface LocalRenderPayload {
  jobId: string;
  renderOrigin: string;
  resolution: string;
  format: 'vertical' | 'portrait' | 'square' | 'horizontal';
  adnConfig: Record<string, any>;
  brandColors?: {
    name?: string;
    primary?: string;
    secondary?: string;
    accent?: string;
    outline?: string;
  } | null;
  audioUrl?: string;
  audioDuration?: number;
  enable_tts?: boolean;
  voice_id?: string;
  audioEffect?: 'none' | 'studio' | 'auto';
  isCarousel?: boolean;
  platform?: string;
  marketingName: string;
  campaignTitle?: string;
  funnelDay?: number | string;
  googleToken: string;
  scenes: DesktopSceneInput[];
}

export interface LocalRenderResult {
  success: boolean;
  videoUrl?: string;
  videoDownloadUrl?: string;
  videoDriveId?: string;
  localFilePath?: string;
  error?: string;
}

export function resolveFfmpegPath(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const staticPath: string = require('ffmpeg-static');
  return staticPath.replace('app.asar', 'app.asar.unpacked');
}

export function resolveDesktopFontsDir(): string {
  // 1. Empaquetado (.exe / .dmg): extraResources -> resources/fonts
  const packagedFonts = path.join(process.resourcesPath || '', 'fonts');
  if (fs.existsSync(packagedFonts)) return packagedFonts;

  // 2. Desarrollo desde desktop/dist/desktop/src/render -> raíz del monorepo/public/fonts
  const repoFonts = path.resolve(__dirname, '..', '..', '..', '..', '..', 'public', 'fonts');
  if (fs.existsSync(repoFonts)) return repoFonts;

  // 3. Fallback cwd/../public/fonts
  const cwdParentFonts = path.resolve(process.cwd(), '..', 'public', 'fonts');
  if (fs.existsSync(cwdParentFonts)) return cwdParentFonts;

  return path.resolve(process.cwd(), 'public', 'fonts');
}

export async function detectCapabilities(): Promise<LocalCapabilities> {
  const ffmpegBin = resolveFfmpegPath();
  let ffmpegVersion = 'unknown';
  let hwEncoder: HwEncoderKind = 'cpu';

  try {
    const { stdout: verOut } = await execFileAsync(ffmpegBin, ['-version'], { timeout: 5000 });
    ffmpegVersion = verOut.split('\n')[0]?.trim() || 'ffmpeg';

    const { stdout: encOut } = await execFileAsync(ffmpegBin, ['-hide_banner', '-encoders'], { timeout: 5000 });
    if (process.platform === 'darwin' && encOut.includes('h264_videotoolbox')) {
      hwEncoder = 'videotoolbox';
    } else if (encOut.includes('h264_nvenc')) {
      hwEncoder = 'nvenc';
    } else if (encOut.includes('h264_qsv')) {
      hwEncoder = 'qsv';
    }
  } catch {
    // fallback CPU
  }

  return { hwEncoder, ffmpegVersion };
}

function resolveRemoteUrl(url: string, renderOrigin: string): string {
  if (url.startsWith('/')) {
    return `${renderOrigin.replace(/\/+$/, '')}${url}`;
  }
  return url;
}

async function downloadToFile(url: string, destPath: string, renderOrigin: string, timeoutMs = 30000): Promise<number> {
  const finalUrl = resolveRemoteUrl(url, renderOrigin);
  const res = await fetch(finalUrl, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`No se pudo descargar insumo (${res.status}): ${finalUrl}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return buf.byteLength;
}

/**
 * Normaliza el objeto ADN recibido desde /api/adns al mismo formato que espera
 * `renderFullVideo` en producción (render-job.ts líneas 145-155).
 */
function normalizeProductionAdn(rawAdn: Record<string, any> | undefined): Record<string, any> {
  const adn = rawAdn || {};
  const motion = adn.motion_engine || adn.motion || {};
  const typography = adn.typography_engine || adn.typography || {};
  const composition = adn.composition || {};
  const globalFx = adn.global_fx || adn.fx || {};
  const engine = adn.engine || {};

  return {
    ...adn,
    ...engine,
    ...composition,
    ...globalFx,
    motion_engine: motion,
    typography_engine: typography,
    composition,
    global_fx: globalFx,
    default_blueprint: adn.default_blueprint || adn.blueprint || {},
    camera: adn.camera || motion.camera,
    transitions: adn.transitions || motion.transitions,
  };
}

async function synthesizeProductionTts(
  renderOrigin: string,
  text: string,
  voiceId: string,
  destPath: string,
): Promise<{ durationSec: number }> {
  const res = await fetch(`${renderOrigin.replace(/\/+$/, '')}/api/tts/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voiceId }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    throw new Error(`Error sintetizando voz TTS (${res.status}): ${await res.text()}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  const headerDur = Number(res.headers.get('x-audio-duration') || 0);
  return { durationSec: Number.isFinite(headerDur) && headerDur > 0 ? headerDur : 0 };
}

function parseDimensions(resolution: string, format: string): { width: number; height: number } {
  const parts = resolution?.split('x').map(Number);
  if (parts?.length === 2 && parts[0] > 0 && parts[1] > 0) {
    return { width: parts[0], height: parts[1] };
  }
  if (format === 'portrait') return { width: 1080, height: 1350 };
  if (format === 'square') return { width: 1080, height: 1080 };
  if (format === 'horizontal') return { width: 1920, height: 1080 };
  return { width: 1080, height: 1920 };
}

export async function runLocalRenderPipeline(
  payload: LocalRenderPayload,
  onProgress: (progress: number, stage: string) => void,
  signal?: AbortSignal,
): Promise<LocalRenderResult> {
  const ffmpegBin = resolveFfmpegPath();
  const fontsDir = resolveDesktopFontsDir();
  const workDir = path.join(os.tmpdir(), 'fastoria-render', payload.jobId);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const { width, height } = parseDimensions(payload.resolution, payload.format);
    const totalScenes = payload.scenes.length;
    if (totalScenes === 0) {
      return { success: false, error: 'La pieza no tiene escenas para renderizar.' };
    }

    // 0. Preflight obligatorio: constatar conectividad y validez de Google Drive ANTES de renderizar
    onProgress(2, 'Verificando conectividad con Google Drive...');
    if (!payload.googleToken || payload.googleToken === 'null') {
      return {
        success: false,
        error: 'Sin token de Google Drive. Conectá tu Google Drive antes de renderizar.',
      };
    }
    try {
      const drivePing = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
        method: 'GET',
        headers: { Authorization: `Bearer ${payload.googleToken}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!drivePing.ok) {
        return {
          success: false,
          error:
            drivePing.status === 401 || drivePing.status === 403
              ? 'La sesión de Google Drive venció o no tiene permisos. Reconectá Google Drive e intentá nuevamente.'
              : `Google Drive no está disponible en este momento (HTTP ${drivePing.status}).`,
        };
      }
    } catch {
      return {
        success: false,
        error: 'No hay conectividad con Google Drive. Verificá tu conexión a internet antes de generar.',
      };
    }

    onProgress(5, 'Cargando configuración ADN y fuentes de producción...');
    const adnConfig = normalizeProductionAdn(payload.adnConfig);

    // 1. Descargar música de fondo (hereda automáticamente background_music_url del ADN si la pieza no define una propia)
    let backgroundMusicUrl: string | undefined;
    const effectiveAudioUrl =
      payload.audioUrl ||
      adnConfig.default_blueprint?.background_music_url ||
      adnConfig.background_music_url ||
      '';
    if (effectiveAudioUrl) {
      onProgress(8, 'Descargando audio de fondo del ADN...');
      try {
        const bgPath = path.join(workDir, 'bg.mp3');
        const bytes = await downloadToFile(effectiveAudioUrl, bgPath, payload.renderOrigin, 35000);
        if (bytes < 1024) {
          throw new Error(`Audio descargado demasiado pequeño (${bytes} bytes)`);
        }
        backgroundMusicUrl = bgPath.replace(/\\/g, '/');
        console.log(`[DesktopRender] Música de fondo descargada OK (${bytes} bytes): ${effectiveAudioUrl}`);
      } catch (audioErr) {
        console.warn('[DesktopRender] Falló descarga de audio de fondo:', effectiveAudioUrl, audioErr);
      }
    }

    // 2. Pre-generar TTS / limpiar voces grabadas en PARALELO para todas las escenas (ahorra ~60% de tiempo en Reels multi-escena)
    const activeVoiceId = payload.voice_id || adnConfig.global_fx?.voiceId || 'mateo';
    const enableTts = payload.enable_tts !== false;
    const transDur = Number(adnConfig.motion_engine?.transitions?.duration ?? 0.5);

    onProgress(12, `Preparando voces y locuciones (${totalScenes} ${totalScenes === 1 ? 'escena' : 'escenas'})...`);
    const preparedVoices = await Promise.all(
      payload.scenes.map(async (scene, i) => {
        if (signal?.aborted) throw new Error('Render cancelado por el usuario.');
        let sceneDuration = Math.max(2.5, Number(scene.duration) || 5);
        let voicePath: string | null = null;
        const isInfographic = scene.sceneType === 'infographic' && Boolean(scene.infographicSpec);
        const isLast = i === totalScenes - 1;

        if (scene.voiceAudioUrl) {
          try {
            const rawRecordedPath = path.join(workDir, `raw_recorded_${i}.webm`);
            await downloadToFile(scene.voiceAudioUrl, rawRecordedPath, payload.renderOrigin, 25000);
            const cleanVoicePath = path.join(workDir, `voice_${i}.mp3`);
            const pre = await preprocessSceneVoice({
              inputPath: rawRecordedPath,
              outputPath: cleanVoicePath,
              isHumanRecording: true,
              ffmpegBin,
            });
            voicePath = pre.outputPath;
            if (pre.durationSec > 0) {
              sceneDuration = pre.durationSec + (isLast ? 0.4 : transDur + 0.3);
            }
          } catch (recErr) {
            console.warn(`[DesktopRender] Error procesando voz grabada escena ${i + 1}:`, recErr);
          }
        } else {
          const speechText = isInfographic
            ? (scene.voiceover || '').trim()
            : (scene.voiceover || scene.text || '').trim();

          if (enableTts && speechText) {
            try {
              const rawTtsPath = path.join(workDir, `raw_tts_${i}.mp3`);
              const { durationSec } = await synthesizeProductionTts(
                payload.renderOrigin,
                speechText,
                activeVoiceId,
                rawTtsPath,
              );
              const cleanVoicePath = path.join(workDir, `voice_${i}.mp3`);
              const pre = await preprocessSceneVoice({
                inputPath: rawTtsPath,
                outputPath: cleanVoicePath,
                isHumanRecording: false,
                ffmpegBin,
              });
              voicePath = pre.outputPath;
              const effectiveDur = pre.durationSec > 0 ? pre.durationSec : durationSec;
              if (effectiveDur > 0) {
                sceneDuration = effectiveDur + (isLast ? 0.4 : transDur + 0.3);
              }
            } catch (ttsErr) {
              console.warn(`[DesktopRender] Error TTS escena ${i + 1}:`, ttsErr);
            }
          }
        }

        return { sceneDuration, voicePath, isInfographic };
      }),
    );

    // 3. Preparar insumos visuales reutilizando 1 sola sesion de Electron+CDP para todas las infografias del Reel
    const engineSlices: EngineSlice[] = [];
    const captureSession = new InfographicCaptureSession();

    try {
      for (let i = 0; i < totalScenes; i++) {
        if (signal?.aborted) throw new Error('Render cancelado por el usuario.');
        const scene = payload.scenes[i];
        const { sceneDuration, voicePath, isInfographic } = preparedVoices[i];
        const basePct = 18 + Math.round((i / totalScenes) * 36); // 18% -> 54%

        if (isInfographic && scene.infographicSpec) {
          onProgress(basePct, `Capturando Infografia HTML (escena ${i + 1}/${totalScenes})...`);
          const clipPath = path.join(workDir, `infographic_${i}.mp4`);
          const aspectRatio: '9:16' | '4:5' | '1:1' | '16:9' =
            scene.infographicAspectRatio ||
            (width > height
              ? '16:9'
              : width === height
                ? '1:1'
                : height === 1350
                  ? '4:5'
                  : '9:16');

          await captureSession.captureScene({
            renderOrigin: payload.renderOrigin,
            spec: scene.infographicSpec,
            brand: scene.infographicBrand || {
              primary: payload.brandColors?.primary || '#3B2D86',
              accent: payload.brandColors?.accent || '#D97706',
            },
            aspectRatio,
            durationSec: sceneDuration,
            fps: 24,
            outputPath: clipPath,
            ffmpegBin,
            videoCodec: 'libx264',
            signal,
          });

          engineSlices.push({
            imagePath: '',
            clipPath,
            voicePath,
            duration: sceneDuration,
            text: '',
            subtitle: '',
            watermark: '',
            segment_label: scene.segment_label || 'VALOR',
          });
        } else {
          onProgress(basePct, `Descargando imagen de escena ${i + 1}/${totalScenes}...`);
          const imgPath = path.join(workDir, `img_${i}.jpg`);
          const safeUrl =
            scene.imageUrl || `https://placehold.co/${width}x${height}/1e293b/ffffff.jpg?text=Escena+${i + 1}`;
          try {
            await downloadToFile(safeUrl, imgPath, payload.renderOrigin);
          } catch {
            fs.writeFileSync(
              imgPath,
              Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
            );
          }

          engineSlices.push({
            imagePath: imgPath,
            voicePath,
            duration: sceneDuration,
            text: scene.text || '',
            subtitle: scene.subtitle || '',
            watermark: scene.watermark || '',
            segment_label: scene.segment_label || 'VALOR',
          });
        }
      }
    } finally {
      await captureSession.dispose();
    }

    // 3. Ejecutar el MISMO motor de producción `renderFullVideo` (subtítulos ASS, fuentes ADN, zoompan, FX, xfade, mezcla de voz + música)
    onProgress(55, 'Renderizando con motor FFmpeg de producción (textos ADN + voz)...');
    const engineReq: EngineRequest = {
      adn: adnConfig,
      blueprint: {
        ...(adnConfig.default_blueprint || {}),
        concatenate_slices: !payload.isCarousel,
      },
      jobId: payload.jobId,
      format: payload.format,
      workDir,
      slices: engineSlices,
      backgroundMusicUrl,
      brandColors: payload.brandColors || adnConfig.brandColors || null,
      fontsDir,
      onSliceProgress: async (sliceIdx, total) => {
        const p = 55 + Math.round((sliceIdx / Math.max(total, 1)) * 20); // 55% -> 75%
        onProgress(p, `Renderizando escena ${sliceIdx + 1}/${total} (textos ADN + FX)...`);
      },
      onStageProgress: async (progress, stage) => {
        onProgress(Math.min(84, progress), stage);
      },
    };

    const renderResult = await renderFullVideo(engineReq);

    // 4. Subir directamente a Google Drive del tutor (Master Video o Carrusel multi-clip)
    onProgress(86, 'Subiendo MP4 final a tu Google Drive...');
    const storageFolders = resolveCampaignStorageFolderNames(
      payload.campaignTitle,
      payload.funnelDay,
      payload.marketingName,
      payload.platform,
      payload.renderOrigin || process.env.FASTORIA_APP_URL,
    );
    const rootFolderId = await getOrCreateDriveFolder(payload.googleToken, storageFolders.site);
    const campaignsFolderId = await getOrCreateDriveFolder(payload.googleToken, storageFolders.campaigns, rootFolderId);
    const campaignFolderId = await getOrCreateDriveFolder(payload.googleToken, storageFolders.campaign, campaignsFolderId);
    const platformFolderId = await getOrCreateDriveFolder(payload.googleToken, storageFolders.platform, campaignFolderId);
    const dayFolderId = await getOrCreateDriveFolder(payload.googleToken, storageFolders.day, platformFolderId);
    const targetFolderId = await getOrCreateDriveFolder(payload.googleToken, storageFolders.scene, dayFolderId);
    const safeBaseName = sanitizeCampaignFolderName(payload.marketingName, 'Video_Fastoria');

    if (typeof renderResult === 'string') {
      const driveRes = await uploadMp4ToDrive(renderResult, `${safeBaseName}.mp4`, payload.googleToken, targetFolderId);
      onProgress(100, 'Completado en local y guardado en Drive');
      return {
        success: true,
        videoUrl: driveRes.webViewLink,
        videoDownloadUrl: driveRes.webContentLink,
        videoDriveId: driveRes.id,
        localFilePath: renderResult,
      };
    }

    // Modo carrusel (múltiples clips individuales)
    const slicePaths: string[] = (renderResult.slices || [])
      .map((sl: any) => (typeof sl === 'string' ? sl : sl?.path || sl?.filePath))
      .filter((p: any): p is string => typeof p === 'string' && fs.existsSync(p));

    if (slicePaths.length === 0) {
      throw new Error('El motor FFmpeg no produjo clips de salida.');
    }

    const uploaded = [];
    for (let idx = 0; idx < slicePaths.length; idx++) {
      onProgress(86 + Math.round(((idx + 1) / slicePaths.length) * 12), `Subiendo placa ${idx + 1}/${slicePaths.length} a Drive...`);
      const res = await uploadMp4ToDrive(
        slicePaths[idx],
        `Placa_${idx + 1}_${safeBaseName}.mp4`,
        payload.googleToken,
        targetFolderId,
      );
      uploaded.push(res);
    }

    onProgress(100, 'Carrusel completado en local y guardado en Drive');
    return {
      success: true,
      videoUrl: uploaded.map((u) => u.webViewLink).join(','),
      videoDownloadUrl: uploaded.map((u) => u.webContentLink).join(','),
      videoDriveId: uploaded.map((u) => u.id).join(','),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignorar si un descriptor sigue cerrándose en Windows
    }
  }
}
