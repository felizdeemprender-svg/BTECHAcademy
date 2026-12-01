import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { styleBrandSchema, normalizeStyleBrands } from '@/app/admin/styles/components/style-form';
import type { StyleBrand } from '@/lib/landing-styles';

const readWorkspaceFile = (relPath: string) =>
  fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

describe('Regresiones de sesión — Landing Styles, Perfil/Pilares, Staff Docente y Design System', () => {
  describe('1. Validación y normalización de brands en Landing Styles', () => {
    it('styleBrandSchema rechaza un brand sin typography o sin tokens', () => {
      const brokenBrand = {
        name: 'Incompleto',
        palette: { name: 'Base', primary: '#111111', secondary: '#ffffff', accent: '#3b82f6' },
      };
      expect(styleBrandSchema.safeParse(brokenBrand).success).toBe(false);
    });

    it('normalizeStyleBrands completa typography, tokens y palette faltantes sin fallar', () => {
      const partialBrands = [
        {
          name: 'Holistic Legacy',
          palette: { name: 'Tierra', primary: '#7c5a3c', secondary: '#faf7f2', accent: '#c98a5b' },
        } as unknown as StyleBrand,
      ];

      const normalized = normalizeStyleBrands(partialBrands, undefined, [
        { name: 'Editorial', headingScale: 1.2, bodyScale: 1, headingFont: 'Playfair Display', bodyFont: 'Inter' },
      ]);

      expect(normalized).toHaveLength(1);
      expect(normalized[0].typography.name).toBe('Editorial');
      expect(normalized[0].typography.headingFont).toBe('Playfair Display');
      expect(normalized[0].tokens.themeMode).toBe('light');
      expect(styleBrandSchema.safeParse(normalized[0]).success).toBe(true);
    });

    it('v2-build/page.tsx protege accesos a typography y palette contra brands incompletos', () => {
      const source = readWorkspaceFile('src/app/marketing/landings/v2-build/page.tsx');
      expect(source).toContain('b?.typography?.name');
      expect(source).toContain('b?.palette?.name');
      expect(source).not.toMatch(/styleBrands\.map\(b\s*=>\s*b\.typography\.name\)/);
    });
  });

  describe('2. Selector común de imágenes en Pilares de /settings/profile', () => {
    it('usa <ImageEditor> con channel="pillar" y carpeta users/{uid}/pillars, sin input manual "URL de Imagen"', () => {
      const source = readWorkspaceFile('src/app/settings/page.tsx');
      expect(source).toContain("import { ImageEditor } from '@/components/courses/ImageEditor'");
      expect(source).toContain('<ImageEditor');
      expect(source).toContain('channel="pillar"');
      expect(source).toContain('users/${user.uid}/pillars');
      expect(source).not.toContain('URL de Imagen');
    });
  });

  describe('3. Página pública de tutor y Staff Docente', () => {
    it('muestra Perfil & Misión Docente, pilares con imagen, badges y usa buildTutorPublicHref', () => {
      const source = readWorkspaceFile('src/app/tutor/[username]/page.tsx');
      expect(source).toContain("import { buildTutorPublicHref } from '@/lib/tutor-url'");
      expect(source).toContain('Perfil & Misión Docente');
      expect(source).toContain('tutorData.websiteConfig?.aboutUs?.trim()');
      expect(source).toContain('buildTutorPublicHref(tutor.username)');
      expect(source).toContain('buildTutorPublicHref(selectedTutorPresentation.username)');
      expect(source).toContain('buildTutorPublicHref(tutorData.company.slug || tutorData.company.id)');
      expect(source).not.toContain('<Link href={`/tutor/${tutor.username}`}>');
    });
  });

  describe('4. Invariantes editorial-plano y anti-parpadeo en /courses', () => {
    it('globals.css mantiene tokens SSR editorial-plano y --primary púrpura para evitar flash en /courses', () => {
      const css = readWorkspaceFile('src/app/globals.css');
      expect(css).toContain('--primary: 249 50% 35%;');
      expect(css).toContain('--card-radius: 0.75rem;');
      expect(css).toContain('--card-shadow: none;');
      expect(css).toContain('--card-border: 1px solid hsl(var(--border));');
    });

    it('theme-provider.tsx no sobrescribe --card-border con none ni aplica el radius legacy de 40px', () => {
      const provider = readWorkspaceFile('src/components/theme-provider.tsx');
      expect(provider).not.toContain("setCSS('--card-border', 'none')");
      expect(provider).not.toContain('40px');
    });
  });
});
