import { describe, it, expect } from 'vitest';
import { buildTutorPublicHref, buildTutorPublicUrl } from '../tutor-url';

describe('buildTutorPublicHref', () => {
  it('genera subdominio canónico en localhost desde otro subdominio', () => {
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'supervisor-felizdeemprender.localhost:9002', 'http:')
    ).toBe('http://tutor-felizdeemprender.localhost:9002/');
  });

  it('genera subdominio canónico en dominio custom de producción', () => {
    expect(
      buildTutorPublicHref('Tutor-Feliz', 'empresa.fastoria.ai', 'https:')
    ).toBe('https://tutor-feliz.fastoria.ai/');
  });

  it('mantiene ruta /tutor/[username] en dominios default de Firebase/Cloud Run e IPv4', () => {
    expect(
      buildTutorPublicHref('ariana-belotti', 'btechacademy-test--feliz-de-emprender.us-central1.hosted.app', 'https:')
    ).toBe('/tutor/ariana-belotti');
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'btechacademy-pro--btechacademy-8b329.us-central1.hosted.app', 'https:')
    ).toBe('/tutor/tutor-felizdeemprender');
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'feliz-de-emprender.web.app', 'https:')
    ).toBe('/tutor/tutor-felizdeemprender');
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'app-xyz.a.run.app', 'https:')
    ).toBe('/tutor/tutor-felizdeemprender');
    expect(
      buildTutorPublicHref('ariana-belotti', '127.0.0.1:9002', 'http:')
    ).toBe('/tutor/ariana-belotti');
  });

  it('usa fallback /tutor/[username] en SSR sin host', () => {
    expect(buildTutorPublicHref('tutor-felizdeemprender', '')).toBe('/tutor/tutor-felizdeemprender');
  });

  it('devuelve raíz si username está vacío', () => {
    expect(buildTutorPublicHref('', 'localhost:9002', 'http:')).toBe('/');
    expect(buildTutorPublicHref('   ', 'localhost:9002', 'http:')).toBe('/');
  });
});

describe('buildTutorPublicUrl', () => {
  it('en Testing (*.hosted.app) devuelve URL absoluta /tutor/[username] y nunca https://<user>.hosted.app/', () => {
    const url = buildTutorPublicUrl(
      'ariana-belotti',
      'https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app'
    );
    expect(url).toBe('https://btechacademy-test--feliz-de-emprender.us-central1.hosted.app/tutor/ariana-belotti');
    expect(url).not.toContain('ariana-belotti.hosted.app');
  });

  it('en Producción (*.hosted.app) devuelve URL absoluta /tutor/[username]', () => {
    expect(
      buildTutorPublicUrl('ariana-belotti', 'https://btechacademy-pro--btechacademy-8b329.us-central1.hosted.app')
    ).toBe('https://btechacademy-pro--btechacademy-8b329.us-central1.hosted.app/tutor/ariana-belotti');
  });

  it('en localhost usa subdominio canónico', () => {
    expect(
      buildTutorPublicUrl('ariana-belotti', 'http://localhost:9002')
    ).toBe('http://ariana-belotti.localhost:9002/');
  });

  it('en dominio custom con wildcard DNS usa subdominio canónico', () => {
    expect(
      buildTutorPublicUrl('Ariana-Belotti', 'https://fastoria.ai')
    ).toBe('https://ariana-belotti.fastoria.ai/');
  });

  it('devuelve null si username está vacío', () => {
    expect(buildTutorPublicUrl('', 'https://fastoria.ai')).toBeNull();
  });
});
