import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/firebase', () => ({
  useFirebase: () => ({ storage: {} }),
}));

vi.mock('@/components/auth-context', () => ({
  useAuth: () => ({ profile: { uid: 'tutor-1', role: 'tutor' } }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('next/image', () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  ),
}));

import { ImageEditor } from '../ImageEditor';

describe('ImageEditor (selector común de imágenes)', () => {
  it('renderiza vista previa, controles comunes y prompt editor para canal pillar sin requerir courseId', () => {
    const html = renderToStaticMarkup(
      <ImageEditor
        label="Imagen del Pilar 01"
        url="https://cdn.example.com/pillar-1.jpg"
        onUpdate={vi.fn()}
        channel="pillar"
        storageFolder="users/tutor-1/pillars"
        allowPromptEdit={true}
      />
    );

    expect(html).toContain('Imagen del Pilar 01');
    expect(html).toContain('Estilo de imagen IA');
    expect(html).toContain('https://cdn.example.com/pillar-1.jpg');
    expect(html).toContain('Descargar imagen a tu computadora');
    expect(html).toContain('Configurar y editar el prompt visual de IA');
    expect(html).toContain('Regenerar con IA Free (Gemini)');
    expect(html).toContain('Generar con IA Premium');
    expect(html).toContain('Subir imagen local');
    expect(html).toContain('Eliminar imagen');
    expect(html).toContain('rounded-xl');
    expect(html).not.toContain('rounded-2xl');
  });

  it('muestra estado vacío limpio cuando no hay URL', () => {
    const html = renderToStaticMarkup(
      <ImageEditor
        label="Imagen del Pilar 02"
        url=""
        onUpdate={vi.fn()}
        channel="pillar"
        storageFolder="users/tutor-1/pillars"
      />
    );

    expect(html).toContain('Sin imagen');
    expect(html).not.toContain('Descargar imagen a tu computadora');
  });
});
