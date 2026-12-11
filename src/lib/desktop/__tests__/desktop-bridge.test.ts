import { describe, expect, it, afterEach } from 'vitest';
import {
  getFastoriaDesktop,
  isAllowedDesktopOrigin,
  isFastoriaDesktopAvailable,
  pieceContainsInfographic,
} from '../desktop-bridge';

describe('Puente Fastoria Studio Desktop (desktop-bridge.ts)', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      // @ts-expect-error cleanup window mock in node env
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('solo habilita orígenes Fastoria en la lista blanca de preload', () => {
    expect(isAllowedDesktopOrigin('https://fastoria.com.ar')).toBe(true);
    expect(isAllowedDesktopOrigin('https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app')).toBe(true);
    expect(isAllowedDesktopOrigin('http://localhost:9002')).toBe(true);

    expect(isAllowedDesktopOrigin('https://evil.example.com')).toBe(false);
    expect(isAllowedDesktopOrigin('https://fastoria.com.ar.attacker.net')).toBe(false);
    expect(isAllowedDesktopOrigin('')).toBe(false);
  });

  it('detecta correctamente la disponibilidad de window.fastoriaDesktop', () => {
    // @ts-expect-error simulated browser window without desktop bridge
    globalThis.window = {};
    expect(isFastoriaDesktopAvailable()).toBe(false);
    expect(getFastoriaDesktop()).toBeNull();

    globalThis.window = {
      fastoriaDesktop: {
        isAvailable: true,
        version: '1.0.0',
        platform: 'win32',
        getCapabilities: async () => ({ hwEncoder: 'cpu', ffmpegVersion: '7.0' }),
        authenticateWithBrowser: async () => ({ customToken: 'custom_tok' }),
        authenticateGoogleDrive: async () => ({ accessToken: 'tok', expiresInSec: 3600 }),
        renderCampaignPiece: async () => ({ success: true }),
        cancelRender: async () => {},
        onRenderProgress: () => () => {},
      },
    } as unknown as Window & typeof globalThis;
    expect(isFastoriaDesktopAvailable()).toBe(true);
    expect(getFastoriaDesktop()?.version).toBe('1.0.0');
  });

  it('detecta piezas 100% infográficas y videos mixtos con escenas infográficas', () => {
    expect(
      pieceContainsInfographic({
        production_notes: { video_engine: 'infographic' },
        slides: [{ text: 'Hola' }],
      }),
    ).toBe(true);

    expect(
      pieceContainsInfographic({
        production_notes: { video_engine: 'ffmpeg' },
        slides: [
          { sceneType: 'image', imageUrl: 'https://example.com/1.jpg' },
          { sceneType: 'infographic', infographicSpec: { archetype: 'checklist', hook: '3 señales' } },
        ],
      }),
    ).toBe(true);

    expect(
      pieceContainsInfographic({
        production_notes: { video_engine: 'ffmpeg' },
        slides: [{ sceneType: 'image', imageUrl: 'https://example.com/1.jpg' }],
      }),
    ).toBe(false);
  });
});
