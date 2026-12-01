import { describe, it, expect } from 'vitest';
import { buildTutorPublicHref } from '../tutor-url';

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

  it('mantiene ruta /tutor/[username] en dominios default de Firebase/Cloud Run', () => {
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'btechacademy-pro--btechacademy-8b329.us-central1.hosted.app', 'https:')
    ).toBe('/tutor/tutor-felizdeemprender');
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'feliz-de-emprender.web.app', 'https:')
    ).toBe('/tutor/tutor-felizdeemprender');
    expect(
      buildTutorPublicHref('tutor-felizdeemprender', 'app-xyz.a.run.app', 'https:')
    ).toBe('/tutor/tutor-felizdeemprender');
  });

  it('usa fallback /tutor/[username] en SSR sin host', () => {
    expect(buildTutorPublicHref('tutor-felizdeemprender', '')).toBe('/tutor/tutor-felizdeemprender');
  });

  it('devuelve raíz si username está vacío', () => {
    expect(buildTutorPublicHref('', 'localhost:9002', 'http:')).toBe('/');
    expect(buildTutorPublicHref('   ', 'localhost:9002', 'http:')).toBe('/');
  });
});
