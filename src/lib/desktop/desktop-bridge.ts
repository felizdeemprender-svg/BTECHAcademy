import type {
  InfographicAspectRatio,
  InfographicBrandTokens,
  InfographicSceneSpec,
} from '@/domain/infographics/types';

export const ALLOWED_DESKTOP_ORIGINS: readonly string[] = [
  'https://fastoria.com.ar',
  'https://www.fastoria.com.ar',
  'https://btechacademy-pro--btechacademy-8b329.us-central1.hosted.app',
  'https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app',
  'http://localhost:9002',
  'http://127.0.0.1:9002',
];

export function isAllowedDesktopOrigin(origin: string | undefined | null): boolean {
  if (!origin) return false;
  return ALLOWED_DESKTOP_ORIGINS.includes(origin.trim().replace(/\/+$/, ''));
}

export const DEFAULT_DESKTOP_RELEASES_URL =
  process.env.NEXT_PUBLIC_DESKTOP_RELEASES_URL ||
  'https://firebasestorage.googleapis.com/v0/b/btechacademy-8b329.firebasestorage.app/o/desktop%2FFastoria-Studio-Setup-1.0.0.exe?alt=media&token=ab23c431-b8f7-459a-aade-40a42de3cbe9';

export function getDesktopDownloadUrl(): string {
  return DEFAULT_DESKTOP_RELEASES_URL;
}

/**
 * Dispara la descarga directa del instalador .exe de Fastoria Studio Desktop
 * desde Firebase Storage sin abrir paginas intermedias ni repositorios.
 */
export function triggerDesktopDownload(): void {
  const url = getDesktopDownloadUrl();
  if (typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = url;
    link.download = url.includes('Fastoria-Studio-Test-Setup')
      ? 'Fastoria-Studio-Test-Setup-1.0.0.exe'
      : 'Fastoria-Studio-Setup-1.0.0.exe';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.href = url;
  }
}

export interface DesktopSceneInput {
  sceneType: 'image' | 'infographic';
  imageUrl?: string;
  infographicSpec?: InfographicSceneSpec;
  infographicBrand?: InfographicBrandTokens;
  infographicAspectRatio?: InfographicAspectRatio;
  text: string;
  subtitle?: string;
  watermark?: string;
  voiceover?: string;
  voiceAudioUrl?: string;
  segment_label?: string;
  duration: number;
}

export interface DesktopRenderPayload {
  jobId: string;
  renderOrigin: string;
  resolution: string;
  format: 'vertical' | 'portrait' | 'square' | 'horizontal';
  adnConfig: Record<string, unknown>;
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
  /** Jerarquía de carpetas calculada por la web para crear en Google Drive. */
  storageFolderPath?: string[];
  googleToken: string;
  scenes: DesktopSceneInput[];
}

export interface DesktopRenderResult {
  success: boolean;
  videoUrl?: string;
  videoDownloadUrl?: string;
  videoDriveId?: string;
  localFilePath?: string;
  error?: string;
}

export interface DesktopCapabilities {
  hwEncoder: 'nvenc' | 'qsv' | 'videotoolbox' | 'cpu';
  ffmpegVersion: string;
}

export interface DesktopProgressEvent {
  jobId: string;
  progress: number;
  stage: string;
}

export interface FastoriaDesktopAPI {
  readonly isAvailable: true;
  readonly version: string;
  readonly platform: 'win32' | 'darwin' | 'linux';
  getCapabilities(): Promise<DesktopCapabilities>;
  authenticateWithBrowser(): Promise<{
    customToken?: string;
    googleIdToken?: string;
    googleAccessToken?: string;
    googleToken?: string;
  }>;
  authenticateGoogleDrive(): Promise<{ accessToken: string; expiresInSec: number }>;
  renderCampaignPiece(payload: DesktopRenderPayload): Promise<DesktopRenderResult>;
  cancelRender(jobId: string): Promise<void>;
  onRenderProgress(cb: (evt: DesktopProgressEvent) => void): () => void;
}

declare global {
  interface Window {
    fastoriaDesktop?: FastoriaDesktopAPI;
  }
}

export function getFastoriaDesktop(): FastoriaDesktopAPI | null {
  if (typeof window === 'undefined') return null;
  const api = window.fastoriaDesktop;
  if (!api || api.isAvailable !== true) return null;
  return api;
}

export function isFastoriaDesktopAvailable(): boolean {
  return getFastoriaDesktop() !== null;
}

export function pieceContainsInfographic(asset: any): boolean {
  if (!asset) return false;
  if (asset.production_notes?.video_engine === 'infographic') return true;
  const slides =
    asset.slides && asset.slides.length > 0
      ? asset.slides
      : asset.scenes && asset.scenes.length > 0
        ? asset.scenes
        : [];
  return slides.some((sl: any) => sl?.sceneType === 'infographic' || Boolean(sl?.infographicSpec));
}
