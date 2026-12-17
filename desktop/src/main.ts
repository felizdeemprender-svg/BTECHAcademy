import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
  detectCapabilities,
  runLocalRenderPipeline,
  type LocalRenderPayload,
} from './render/local-pipeline';

function resolveDefaultAppUrl(): string {
  if (process.env.FASTORIA_APP_URL) return process.env.FASTORIA_APP_URL;
  try {
    const pkgPath = path.join(app.getAppPath(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { fastoriaAppUrl?: string };
    if (typeof pkg.fastoriaAppUrl === 'string' && pkg.fastoriaAppUrl.trim()) {
      return pkg.fastoriaAppUrl.trim();
    }
  } catch {
    // fallback a produccion
  }
  return 'https://fastoria.com.ar';
}

const DEFAULT_APP_URL = resolveDefaultAppUrl();

// Aislar userData/caché de Chromium por entorno para evitar colisiones (0x5) entre Dev, Testing y Producción
function configureIsolatedUserData() {
  const lower = DEFAULT_APP_URL.toLowerCase();
  if (lower.includes('localhost') || lower.includes('127.0.0.1')) {
    app.setPath('userData', path.join(app.getPath('appData'), 'Fastoria Studio Dev'));
  } else if (lower.includes('btechacademy-test') || lower.includes('feliz-de-emprender')) {
    app.setPath('userData', path.join(app.getPath('appData'), 'Fastoria Studio Testing'));
  }
}

configureIsolatedUserData();

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

let mainWindow: BrowserWindow | null = null;
const activeJobs = new Map<string, AbortController>();

function getCleanChromeUserAgent(rawUa: string): string {
  return rawUa
    .replace(/\s*Electron\/[\d.]+/gi, '')
    .replace(/\s*fastoria-studio-desktop\/[\d.]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isAllowedPopupUrl(url: string): boolean {
  if (!url || url === 'about:blank') return true;
  if (
    url.startsWith(DEFAULT_APP_URL) ||
    url.startsWith('https://fastoria.com.ar') ||
    url.startsWith('https://www.fastoria.com.ar') ||
    url.startsWith('https://btechacademy-') ||
    url.startsWith('http://localhost:9002') ||
    url.startsWith('http://127.0.0.1:9002')
  ) {
    return true;
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    // Permitir popups de Firebase Auth y Google OAuth para signInWithPopup / Google Drive
    if (
      host.endsWith('.firebaseapp.com') ||
      host === 'accounts.google.com' ||
      host === 'accounts.youtube.com' ||
      host.endsWith('.google.com')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function createMainWindow() {
  process.env.FASTORIA_DESKTOP_VERSION = app.getVersion();

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Fastoria Studio Desktop',
    backgroundColor: '#F8F7F4',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const cleanUa = getCleanChromeUserAgent(mainWindow.webContents.getUserAgent());
  mainWindow.webContents.setUserAgent(cleanUa);

  // Permitir popups de Fastoria, Firebase Auth y Google OAuth como ventanas hijas (mantiene window.opener)
  // Interceptar descargas (/api/video/download) sin abrir ventanas en blanco y abrir enlaces externos en el navegador.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes('/api/video/download')) {
      mainWindow?.webContents.downloadURL(url);
      return { action: 'deny' };
    }
    if (isAllowedPopupUrl(url)) {
      const isAuthDomain =
        url === 'about:blank' ||
        url.includes('firebaseapp.com') ||
        url.includes('accounts.google.com');
      return {
        action: 'allow',
        overrideBrowserWindowOptions: isAuthDomain
          ? {
              width: 520,
              height: 680,
              autoHideMenuBar: true,
              webPreferences: {
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
              },
            }
          : undefined,
      };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-create-window', (childWindow) => {
    childWindow.webContents.setUserAgent(cleanUa);
  });

  mainWindow.loadURL(DEFAULT_APP_URL);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function applyLoopbackCorsHeaders(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  defaultOrigin: string,
) {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
  const allowed =
    reqOrigin &&
    (reqOrigin === defaultOrigin ||
      reqOrigin === 'http://localhost:9002' ||
      reqOrigin === 'http://127.0.0.1:9002' ||
      reqOrigin.startsWith('https://fastoria.com.ar') ||
      reqOrigin.startsWith('https://www.fastoria.com.ar') ||
      reqOrigin.endsWith('.us-central1.hosted.app'))
      ? reqOrigin
      : defaultOrigin;

  res.setHeader('Access-Control-Allow-Origin', allowed);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

/**
 * Renueva el token de Google Drive abriendo ${DEFAULT_APP_URL}/auth/desktop-connect?mode=drive
 * en el navegador habitual del usuario (sin pedir contraseña de Google dentro de Electron
 * ni requerir Client ID OAuth aparte).
 */
async function authenticateGoogleDriveViaSystemBrowser(): Promise<{
  accessToken: string;
  expiresInSec: number;
}> {
  const nonce = crypto.randomBytes(24).toString('hex');
  const appOrigin = new URL(DEFAULT_APP_URL).origin;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | null = null;

    const cleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      try {
        server.close();
      } catch {
        // ignore close errors
      }
    };

    const server = http.createServer((req, res) => {
      applyLoopbackCorsHeaders(req, res, appOrigin);

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'POST' && req.url === '/desktop-drive-callback') {
        let rawBody = '';
        req.on('data', (chunk) => {
          rawBody += chunk.toString();
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(rawBody || '{}') as {
              state?: string;
              googleToken?: string;
              expiresInSec?: number;
            };
            if (parsed.state !== nonce || !parsed.googleToken) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: 'Estado o token de Drive inválido' }));
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
            if (settled) return;
            settled = true;
            cleanup();
            console.log('[DesktopAuth] Token de Google Drive recibido desde el navegador.');
            if (mainWindow && !mainWindow.isDestroyed()) {
              if (mainWindow.isMinimized()) mainWindow.restore();
              mainWindow.focus();
            }
            resolve({
              accessToken: parsed.googleToken,
              expiresInSec: Number(parsed.expiresInSec || 3300),
            });
          } catch {
            res.writeHead(400);
            res.end();
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        cleanup();
        reject(new Error('No se pudo abrir puerto local para autorizar Google Drive.'));
        return;
      }
      const connectUrl = `${DEFAULT_APP_URL.replace(/\/+$/, '')}/auth/desktop-connect?mode=drive&port=${address.port}&state=${encodeURIComponent(nonce)}`;
      console.log(`[DesktopAuth] Abriendo navegador para Google Drive: ${connectUrl}`);
      shell.openExternal(connectUrl);
    });

    timeoutHandle = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Tiempo de espera agotado al conectar con Google Drive.'));
    }, 180000);
  });
}

/**
 * Flujo de login de escritorio vía navegador del sistema (estilo Figma / VS Code):
 * abre ${DEFAULT_APP_URL}/auth/desktop-connect en el navegador habitual del usuario
 * y recibe de vuelta un Firebase Custom Token firmado vía loopback 127.0.0.1.
 */
async function authenticateWithSystemBrowser(): Promise<{
  customToken?: string;
  googleIdToken?: string;
  googleAccessToken?: string;
  googleToken?: string;
}> {
  const nonce = crypto.randomBytes(24).toString('hex');
  const appOrigin = new URL(DEFAULT_APP_URL).origin;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | null = null;

    const cleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      try {
        server.close();
      } catch {
        // ignore close errors
      }
    };

    const server = http.createServer((req, res) => {
      applyLoopbackCorsHeaders(req, res, appOrigin);

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'POST' && req.url === '/desktop-auth-callback') {
        let rawBody = '';
        req.on('data', (chunk) => {
          rawBody += chunk.toString();
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(rawBody || '{}') as {
              state?: string;
              customToken?: string;
              googleIdToken?: string;
              googleAccessToken?: string;
              googleToken?: string;
            };
            const hasCredential = Boolean(
              parsed.customToken || parsed.googleIdToken || parsed.googleAccessToken,
            );
            if (parsed.state !== nonce || !hasCredential) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: 'Estado o token inválido' }));
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
            if (settled) return;
            settled = true;
            cleanup();
            console.log('[DesktopAuth] Sesión vinculada correctamente desde el navegador.');
            if (mainWindow && !mainWindow.isDestroyed()) {
              if (mainWindow.isMinimized()) mainWindow.restore();
              mainWindow.focus();
            }
            resolve({
              customToken: parsed.customToken,
              googleIdToken: parsed.googleIdToken,
              googleAccessToken: parsed.googleAccessToken,
              googleToken: parsed.googleToken || parsed.googleAccessToken,
            });
          } catch {
            res.writeHead(400);
            res.end();
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        cleanup();
        reject(new Error('No se pudo abrir puerto local para vinculación.'));
        return;
      }
      const connectUrl = `${DEFAULT_APP_URL.replace(/\/+$/, '')}/auth/desktop-connect?port=${address.port}&state=${encodeURIComponent(nonce)}`;
      console.log(`[DesktopAuth] Abriendo navegador para login: ${connectUrl}`);
      shell.openExternal(connectUrl);
    });

    timeoutHandle = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Tiempo de espera agotado esperando confirmación desde tu navegador.'));
    }, 180000);
  });
}

function registerIpcHandlers() {
  ipcMain.handle('fastoria:get-capabilities', async () => detectCapabilities());

  ipcMain.handle('fastoria:auth-with-browser', async () => authenticateWithSystemBrowser());

  ipcMain.handle('fastoria:auth-google-drive', async () => authenticateGoogleDriveViaSystemBrowser());

  ipcMain.handle('fastoria:cancel-render', async (_event, jobId: string) => {
    const ctrl = activeJobs.get(jobId);
    if (ctrl) {
      ctrl.abort();
      activeJobs.delete(jobId);
    }
  });

  ipcMain.handle('fastoria:render-piece', async (event, payload: LocalRenderPayload) => {
    const controller = new AbortController();
    activeJobs.set(payload.jobId, controller);

    try {
      return await runLocalRenderPipeline(
        payload,
        (progress, stage) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('fastoria:render-progress', {
              jobId: payload.jobId,
              progress,
              stage,
            });
          }
        },
        controller.signal,
      );
    } finally {
      activeJobs.delete(payload.jobId);
    }
  });
}

function setupAutoUpdater() {
  if (!app.isPackaged) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.checkForUpdatesAndNotify().catch(() => null);
  } catch {
    // auto-updater opcional
  }
}

app.setAsDefaultProtocolClient('fastoria');

function setupDownloadHandler() {
  // Permitir micrófono, portapapeles y pantalla completa en orígenes de confianza de Fastoria
  const ALLOWED_TRUSTED_PERMISSIONS = new Set([
    'media',
    'clipboard-sanitized-write',
    'clipboard-read',
    'fullscreen',
    'notifications',
  ]);
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (ALLOWED_TRUSTED_PERMISSIONS.has(permission)) {
      const currentUrl = webContents.getURL();
      const trusted =
        currentUrl.startsWith(DEFAULT_APP_URL) ||
        currentUrl.startsWith('https://fastoria.com.ar') ||
        currentUrl.startsWith('https://www.fastoria.com.ar') ||
        currentUrl.startsWith('https://btechacademy-') ||
        currentUrl.startsWith('http://localhost:9002') ||
        currentUrl.startsWith('http://127.0.0.1:9002');
      callback(trusted);
      return;
    }
    callback(false);
  });

  session.defaultSession.on('will-download', (_event, item) => {
    const downloadsDir = app.getPath('downloads');
    const rawName = item.getFilename() || `fastoria_video_${Date.now()}.mp4`;
    const parsed = path.parse(rawName);
    let targetPath = path.join(downloadsDir, rawName);
    let suffix = 1;
    while (fs.existsSync(targetPath)) {
      targetPath = path.join(downloadsDir, `${parsed.name}_${suffix}${parsed.ext}`);
      suffix++;
    }
    item.setSavePath(targetPath);

    item.once('done', (_doneEvent, state) => {
      if (state === 'completed') {
        shell.showItemInFolder(item.getSavePath());
      }
    });
  });
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  setupDownloadHandler();
  registerIpcHandlers();
  createMainWindow();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
