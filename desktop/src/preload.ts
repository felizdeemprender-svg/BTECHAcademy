import { contextBridge, ipcRenderer } from 'electron';

const ALLOWED_ORIGINS = new Set<string>([
  'https://fastoria.com.ar',
  'https://www.fastoria.com.ar',
  'https://btechacademy-pro--btechacademy-8b329.us-central1.hosted.app',
  'https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app',
  'http://localhost:9002',
  'http://127.0.0.1:9002',
]);

function isTrustedOrigin(): boolean {
  try {
    const origin = window.location.origin.replace(/\/+$/, '');
    return ALLOWED_ORIGINS.has(origin);
  } catch {
    return false;
  }
}

if (isTrustedOrigin()) {
  const version = process.env.FASTORIA_DESKTOP_VERSION || '1.0.0';

  contextBridge.exposeInMainWorld('fastoriaDesktop', {
    isAvailable: true as const,
    version,
    platform: process.platform,
    getCapabilities: () => ipcRenderer.invoke('fastoria:get-capabilities'),
    authenticateWithBrowser: () => ipcRenderer.invoke('fastoria:auth-with-browser'),
    authenticateGoogleDrive: () => ipcRenderer.invoke('fastoria:auth-google-drive'),
    renderCampaignPiece: (payload: unknown) => ipcRenderer.invoke('fastoria:render-piece', payload),
    cancelRender: (jobId: string) => ipcRenderer.invoke('fastoria:cancel-render', jobId),
    onRenderProgress: (cb: (evt: { jobId: string; progress: number; stage: string }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, data: { jobId: string; progress: number; stage: string }) => {
        cb(data);
      };
      ipcRenderer.on('fastoria:render-progress', listener);
      return () => {
        ipcRenderer.removeListener('fastoria:render-progress', listener);
      };
    },
  });
}
