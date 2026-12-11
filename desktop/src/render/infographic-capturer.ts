import { BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import * as http from 'http';
import type { AddressInfo } from 'net';

export type InfographicAspectRatio = '9:16' | '4:5' | '1:1' | '16:9';

export interface CaptureInfographicOptions {
  renderOrigin: string;
  spec: Record<string, unknown>;
  brand: Record<string, unknown>;
  aspectRatio: InfographicAspectRatio;
  durationSec: number;
  fps?: number;
  outputPath: string;
  ffmpegBin: string;
  videoCodec: string;
  signal?: AbortSignal;
  onFrameProgress?: (frame: number, totalFrames: number) => void;
}

interface PreloadedAsset {
  buffer: Buffer;
  mime: string;
}

function resolveCaptureDimensions(aspectRatio: InfographicAspectRatio): {
  width: number;
  height: number;
  initWidth: number;
  initHeight: number;
} {
  switch (aspectRatio) {
    case '4:5':
      return { width: 1080, height: 1350, initWidth: 540, initHeight: 675 };
    case '1:1':
      return { width: 1080, height: 1080, initWidth: 540, initHeight: 540 };
    case '16:9':
      return { width: 1920, height: 1080, initWidth: 960, initHeight: 540 };
    case '9:16':
    default:
      return { width: 1080, height: 1920, initWidth: 540, initHeight: 960 };
  }
}

async function preloadImageAsset(
  rawUrl: unknown,
  renderOrigin: string,
  label: string,
): Promise<{ asset?: PreloadedAsset; fallbackUrl?: string; cacheKey?: string }> {
  if (typeof rawUrl !== 'string') return {};
  const trimmed = rawUrl.trim();
  if (!trimmed) return {};

  if (trimmed.startsWith('data:image/')) {
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      const mime = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      console.log(`[InfographicCapturer] Imagen ${label} decodificada desde data URI (${buffer.length} bytes, ${mime})`);
      return { asset: { buffer, mime }, cacheKey: `data:${buffer.length}:${trimmed.slice(0, 64)}` };
    }
    return { fallbackUrl: trimmed };
  }

  const resolvedUrl = trimmed.startsWith('/')
    ? `${renderOrigin.replace(/\/+$/, '')}${trimmed}`
    : trimmed;

  if (!resolvedUrl.startsWith('http://') && !resolvedUrl.startsWith('https://')) {
    return { fallbackUrl: trimmed };
  }

  try {
    const res = await fetch(resolvedUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'FastoriaStudioDesktop/1.0',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.warn(`[InfographicCapturer] No se pudo pre-cargar ${label} (HTTP ${res.status}): ${resolvedUrl.slice(0, 120)}`);
      return { fallbackUrl: resolvedUrl };
    }
    const contentTypeHeader = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mime = contentTypeHeader.startsWith('image/') ? contentTypeHeader : 'image/jpeg';
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 64) {
      console.warn(`[InfographicCapturer] Imagen ${label} demasiado pequena (${buffer.length} bytes), usando URL directa.`);
      return { fallbackUrl: resolvedUrl };
    }
    console.log(`[InfographicCapturer] Pre-cargada ${label}: ${buffer.length} bytes (${mime})`);
    return { asset: { buffer, mime }, cacheKey: resolvedUrl };
  } catch (err) {
    console.warn(`[InfographicCapturer] Error pre-cargando ${label}:`, err);
    return { fallbackUrl: resolvedUrl };
  }
}

/**
 * Sesion reutilizable de captura de infografias HTML -> MP4:
 * Mantiene vivo 1 BrowserWindow offscreen + CDP + servidor de assets local + cache de imagenes
 * entre todas las escenas de un mismo Reel (evita recargar Next.js/fuentes y re-descargar fondo/logo).
 */
export class InfographicCaptureSession {
  private win: BrowserWindow | null = null;
  private assetServer: http.Server | null = null;
  private assetBaseUrl = '';
  private assetByPath = new Map<string, PreloadedAsset>();
  private urlToLocalPath = new Map<string, string>();
  private assetCounter = 0;
  private activeAspectRatio: InfographicAspectRatio | null = null;
  private activeRenderOrigin = '';
  private rendererCrashedReason: string | null = null;

  private async ensureAssetServer(): Promise<string> {
    if (this.assetServer && this.assetBaseUrl) return this.assetBaseUrl;
    const server = http.createServer((req, res) => {
      const pathname = (req.url || '/').split('?')[0];
      const entry = this.assetByPath.get(pathname);
      if (!entry) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': entry.mime,
        'Content-Length': entry.buffer.length,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      });
      res.end(entry.buffer);
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });

    const addr = server.address() as AddressInfo;
    this.assetServer = server;
    this.assetBaseUrl = `http://127.0.0.1:${addr.port}`;
    return this.assetBaseUrl;
  }

  private async resolveLocalImageUrl(
    rawUrl: unknown,
    renderOrigin: string,
    label: string,
  ): Promise<string | undefined> {
    if (typeof rawUrl !== 'string') return undefined;
    const trimmed = rawUrl.trim();
    if (!trimmed) return undefined;

    const lookupKey = trimmed.startsWith('data:image/')
      ? `data:${trimmed.length}:${trimmed.slice(0, 64)}`
      : trimmed.startsWith('/')
        ? `${renderOrigin.replace(/\/+$/, '')}${trimmed}`
        : trimmed;

    const cachedPath = this.urlToLocalPath.get(lookupKey);
    if (cachedPath && this.assetBaseUrl) {
      return `${this.assetBaseUrl}${cachedPath}`;
    }

    const loaded = await preloadImageAsset(trimmed, renderOrigin, label);
    if (loaded.asset) {
      const base = await this.ensureAssetServer();
      const pathname = `/asset_${++this.assetCounter}`;
      this.assetByPath.set(pathname, loaded.asset);
      this.urlToLocalPath.set(lookupKey, pathname);
      return `${base}${pathname}`;
    }
    return loaded.fallbackUrl;
  }

  private async ensureWindow(
    renderOrigin: string,
    aspectRatio: InfographicAspectRatio,
    archetype: string,
    signal?: AbortSignal,
  ): Promise<BrowserWindow> {
    const dims = resolveCaptureDimensions(aspectRatio);

    // Reutilizar la ventana ya cargada si comparte origen y proporcion (ahorra ~1.5-2.5s por escena)
    if (
      this.win &&
      !this.win.isDestroyed() &&
      !this.rendererCrashedReason &&
      this.activeRenderOrigin === renderOrigin &&
      this.activeAspectRatio === aspectRatio
    ) {
      return this.win;
    }

    // Cerrar ventana previa si cambio el formato o hubo un fallo
    await this.closeWindowOnly();

    const targetUrl = `${renderOrigin.replace(/\/+$/, '')}/render/infographics/${encodeURIComponent(
      archetype,
    )}?mode=frame&format=${aspectRatio}&injected=1`;

    const win = new BrowserWindow({
      width: dims.initWidth,
      height: dims.initHeight,
      show: false,
      frame: false,
      useContentSize: true,
      webPreferences: {
        offscreen: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });

    win.webContents.setFrameRate(60);
    this.rendererCrashedReason = null;
    win.webContents.on('render-process-gone', (_event, details) => {
      this.rendererCrashedReason = `Proceso de renderizado cerrado inesperadamente (${details.reason}, exitCode=${details.exitCode})`;
      console.error(`[InfographicCapturer] ${this.rendererCrashedReason}`);
    });

    // 1. Cargar URL primero para inicializar RenderWidgetHostView antes de adjuntar CDP
    await win.loadURL(targetUrl);
    if (this.rendererCrashedReason) throw new Error(this.rendererCrashedReason);

    // 2. Adjuntar CDP DESPUES de loadURL y fijar viewport exacto a DPR 1
    const dbg = win.webContents.debugger;
    dbg.attach('1.3');
    await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: dims.width,
      height: dims.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await win.webContents.insertCSS(
      'nextjs-portal, [data-nextjs-toast], #__next-build-watcher { display: none !important; opacity: 0 !important; visibility: hidden !important; } html, body { margin: 0 !important; padding: 0 !important; overflow: hidden !important; background: #000 !important; }',
    );

    // 3. Esperar a que la pagina monte window.__setInfographicPayload (max 12s)
    const hookStart = Date.now();
    let hookReady = false;
    while (Date.now() - hookStart < 12000) {
      if (signal?.aborted) throw new Error('Render cancelado por el usuario.');
      if (this.rendererCrashedReason) throw new Error(this.rendererCrashedReason);
      hookReady = Boolean(
        await win.webContents.executeJavaScript('typeof window.__setInfographicPayload === "function"'),
      );
      if (hookReady) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    if (!hookReady) {
      win.destroy();
      throw new Error('No se pudo inicializar el lienzo de infografia (receptor no disponible).');
    }

    this.win = win;
    this.activeRenderOrigin = renderOrigin;
    this.activeAspectRatio = aspectRatio;
    return win;
  }

  async captureScene(opts: CaptureInfographicOptions): Promise<void> {
    const fps = opts.fps || 24;
    const { width, height } = resolveCaptureDimensions(opts.aspectRatio);
    const totalFrames = Math.max(fps * 3, Math.ceil(opts.durationSec * fps));
    const archetype = String(opts.spec.archetype || 'hero_spotlight');

    // Pre-cargar imagenes en paralelo con cache por URL (fondo y logo solo se bajan 1 vez por Reel)
    const [resolvedBgUrl, resolvedHeroUrl, resolvedLogoUrl] = await Promise.all([
      this.resolveLocalImageUrl(opts.spec.backgroundImageUrl, opts.renderOrigin, 'backgroundImageUrl'),
      this.resolveLocalImageUrl(opts.spec.heroImageUrl, opts.renderOrigin, 'heroImageUrl'),
      this.resolveLocalImageUrl(opts.brand.logoUrl, opts.renderOrigin, 'brand.logoUrl'),
    ]);

    const payloadObj = {
      spec: {
        ...opts.spec,
        ...(resolvedBgUrl ? { backgroundImageUrl: resolvedBgUrl } : {}),
        ...(resolvedHeroUrl ? { heroImageUrl: resolvedHeroUrl } : {}),
      },
      brand: {
        ...opts.brand,
        ...(resolvedLogoUrl ? { logoUrl: resolvedLogoUrl } : {}),
      },
      aspectRatio: opts.aspectRatio,
    };

    const win = await this.ensureWindow(opts.renderOrigin, opts.aspectRatio, archetype, opts.signal);
    const dbg = win.webContents.debugger;

    const ffmpegArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(fps),
      '-i', 'pipe:0',
      '-vf', `scale=${width}:${height}`,
      '-c:v', opts.videoCodec,
      ...(opts.videoCodec === 'libx264' ? ['-preset', 'veryfast', '-crf', '17'] : []),
      '-pix_fmt', 'yuv420p',
      '-r', String(fps),
      '-movflags', '+faststart',
      opts.outputPath,
    ];

    const ffmpegProc = spawn(opts.ffmpegBin, ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffmpegStderr = '';
    ffmpegProc.stderr.on('data', (chunk) => {
      ffmpegStderr += chunk.toString();
    });

    const ffmpegDone = new Promise<void>((resolve, reject) => {
      ffmpegProc.on('error', reject);
      ffmpegProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg cerro con codigo ${code}: ${ffmpegStderr.slice(-400)}`));
      });
    });

    try {
      // Reiniciar bandera de listo e inyectar el payload de esta escena
      const payloadJson = JSON.stringify(payloadObj);
      const injectedOk = await win.webContents.executeJavaScript(
        `window.__infographicReady = false; window.__setInfographicPayload(${payloadJson});`,
      );
      if (!injectedOk) {
        throw new Error('El lienzo rechazo el payload de la infografia.');
      }

      // Esperar fuentes + decodificacion de imagenes de la escena actual
      const readyStart = Date.now();
      while (Date.now() - readyStart < 15000) {
        if (opts.signal?.aborted) throw new Error('Render cancelado por el usuario.');
        if (this.rendererCrashedReason) throw new Error(this.rendererCrashedReason);
        const isReady = await win.webContents.executeJavaScript('Boolean(window.__infographicReady)');
        if (isReady) break;
        await new Promise((r) => setTimeout(r, 50));
      }

      for (let frame = 0; frame < totalFrames; frame++) {
        if (opts.signal?.aborted) {
          ffmpegDone.catch(() => {});
          ffmpegProc.kill('SIGKILL');
          throw new Error('Render cancelado por el usuario.');
        }
        if (this.rendererCrashedReason) {
          ffmpegDone.catch(() => {});
          ffmpegProc.kill('SIGKILL');
          throw new Error(this.rendererCrashedReason);
        }

        const timeMs = Math.round((frame * 1000) / fps);
        await win.webContents.executeJavaScript(
          `if (window.__setInfographicTime) { window.__setInfographicTime(${timeMs}); }
           new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));`,
        );

        const shot = (await dbg.sendCommand('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 94,
          clip: { x: 0, y: 0, width, height, scale: 1 },
          captureBeyondViewport: true,
          fromSurface: true,
        })) as { data: string };
        const frameBuffer = Buffer.from(shot.data, 'base64');

        if (!ffmpegProc.stdin.write(frameBuffer)) {
          await new Promise<void>((resolve) => ffmpegProc.stdin.once('drain', resolve));
        }

        if (opts.onFrameProgress && (frame % 5 === 0 || frame === totalFrames - 1)) {
          opts.onFrameProgress(frame + 1, totalFrames);
        }
      }

      ffmpegProc.stdin.end();
      await ffmpegDone;
    } catch (err) {
      ffmpegDone.catch(() => {});
      try {
        if (!ffmpegProc.killed) ffmpegProc.kill('SIGKILL');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  private async closeWindowOnly(): Promise<void> {
    if (this.win && !this.win.isDestroyed()) {
      try {
        if (this.win.webContents.debugger.isAttached()) {
          this.win.webContents.debugger.detach();
        }
      } catch {
        // ignore detach errors
      }
      this.win.destroy();
    }
    this.win = null;
    this.activeAspectRatio = null;
    this.activeRenderOrigin = '';
    this.rendererCrashedReason = null;
  }

  async dispose(): Promise<void> {
    await this.closeWindowOnly();
    if (this.assetServer) {
      const srv = this.assetServer;
      this.assetServer = null;
      this.assetBaseUrl = '';
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    this.assetByPath.clear();
    this.urlToLocalPath.clear();
  }
}

export async function captureInfographicClip(opts: CaptureInfographicOptions): Promise<void> {
  const session = new InfographicCaptureSession();
  try {
    await session.captureScene(opts);
  } finally {
    await session.dispose();
  }
}
