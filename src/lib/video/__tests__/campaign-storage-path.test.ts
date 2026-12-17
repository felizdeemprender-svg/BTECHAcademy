import { describe, expect, it } from 'vitest';

import {
  buildCampaignStorageObjectPath,
  resolveCampaignDayFolderName,
  resolveCampaignDriveFolderChain,
  resolveCampaignPlatformFolderName,
  resolveCampaignSiteFolderName,
  resolveCampaignStorageFolderNames,
  sanitizeCampaignFolderName,
} from '../campaign-storage-path';

describe('campaign video storage path helpers', () => {
  it('sanitiza nombres de carpeta y aplica fallback a nombres vacíos', () => {
    expect(sanitizeCampaignFolderName('Lanzamiento / Primavera', 'Campaña')).toBe('Lanzamiento _ Primavera');
    expect(sanitizeCampaignFolderName('  ', 'Campaña')).toBe('Campaña');
  });

  it('usa el día del cronograma o lo extrae del nombre de la pieza', () => {
    expect(resolveCampaignDayFolderName(3, 'Día 1: Awareness')).toBe('Día 3');
    expect(resolveCampaignDayFolderName(undefined, 'Día 4: Cierre')).toBe('Día 4');
  });

  it('usa una carpeta de fecha cuando la pieza no tiene día de campaña', () => {
    expect(resolveCampaignDayFolderName(undefined, 'Video suelto', new Date('2026-12-16T12:00:00.000Z'))).toBe(
      'Día 2026-12-16',
    );
  });

  it('resuelve la carpeta de red social desde platform, marketingName o fallback General', () => {
    expect(resolveCampaignPlatformFolderName('instagram', 'Pieza')).toBe('Instagram');
    expect(resolveCampaignPlatformFolderName('tiktok')).toBe('TikTok');
    expect(resolveCampaignPlatformFolderName('twitter')).toBe('X');
    expect(resolveCampaignPlatformFolderName(undefined, 'Día 2: Valor (youtube - video)')).toBe('YouTube');
    expect(resolveCampaignPlatformFolderName(undefined, 'Video sin red')).toBe('General');
  });

  it('resuelve la carpeta raíz según entorno (producción, testing y desarrollo)', () => {
    expect(resolveCampaignSiteFolderName('https://fastoria.com.ar')).toBe('fastoria');
    expect(resolveCampaignSiteFolderName('https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app')).toBe(
      'fastoria_test',
    );
    expect(resolveCampaignSiteFolderName('http://localhost:9002')).toBe('fastoria dev');
    expect(resolveCampaignSiteFolderName('btechacademy-8b329')).toBe('fastoria');
    expect(resolveCampaignSiteFolderName('feliz-de-emprender')).toBe('fastoria_test');
    expect(resolveCampaignSiteFolderName('development')).toBe('fastoria dev');
  });

  it('construye la ruta compartida <app>/Campañas/campaña/red social/día/escena/video', () => {
    const folders = resolveCampaignStorageFolderNames(
      'Lanzamiento / Primavera',
      2,
      'Día 2: Cierre (instagram - reel)',
      'instagram',
      'https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app',
    );

    expect(folders).toEqual({
      site: 'fastoria_test',
      campaigns: 'Campañas',
      campaign: 'Lanzamiento _ Primavera',
      platform: 'Instagram',
      day: 'Día 2',
      scene: 'Escena - Día 2_ Cierre (instagram - reel)',
    });
    expect(resolveCampaignDriveFolderChain(folders)).toEqual([
      'fastoria_test',
      'Campañas',
      'Lanzamiento _ Primavera',
      'Instagram',
      'Día 2',
      'Escena - Día 2_ Cierre (instagram - reel)',
    ]);
    expect(buildCampaignStorageObjectPath(folders, 'reel-final.mp4')).toBe(
      'fastoria_test/Campañas/Lanzamiento _ Primavera/Instagram/Día 2/Escena - Día 2_ Cierre (instagram - reel)/reel-final.mp4',
    );
  });
});
