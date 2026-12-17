# Plan de Unificación Visual y Log de Look & Feel

Estado: **Lote 1 + Bloque D (D.1 y D.2) + Infografías Animadas + Acabado de Imagen IA configurable por estilo y ADN**  
Última actualización: 2026-12-17

---

## Hitos completados (Lote 1 — en `test`)

### Fases 1–3: Base del sistema editorial-plano
- Corregida colisión OKLCH/HSL en `src/app/globals.css` (`--card-border`, `--card-radius: 0.75rem`, `--card-shadow: none`, `--shadow-popover`, `--shadow-overlay`).
- Conectadas las fuentes `next/font` (`--font-lexend`, `--font-inter`, `--font-source-code-pro`) en `src/app/layout.tsx` y `globals.css`.
- Bloqueadas sobrescrituras legacy en `src/components/theme-provider.tsx` (`--card-border: none` y `40px` desde Firestore).
- Restyling del shell del dashboard (`dashboard-layout.tsx`, `sidebar-nav.tsx`, `dashboard/page.tsx`) y tarjetas de estudiante (`PageHeader`, `StatCard`, `CourseCard`, `TaskCard`, `FollowUpCard`).

### Bloque A: Primitivas UI + Auth + Fix parpadeo en `/courses`
- Unificadas las 22 primitivas en `src/components/ui/` a editorial-plano y microinteracciones acotadas.
- Restyling de `src/app/auth/page.tsx`.
- Eliminado parpadeo inicial en `/courses`: `--primary: 249 50% 35%` en SSR, skeletons geométricos sin `animate-pulse` agresivo, corrección de solapamiento de tags/precio en `course-card.tsx` y ajuste de `LandingHeader.tsx`.

### Bloque B: Pantallas internas de mayor deuda + Blindaje de Landing Styles
- Restyling editorial-plano de 7 pantallas críticas: `payment-methods-manager.tsx`, `settings/plan/page.tsx`, `marketing/landings/page.tsx`, `marketing/landings/v2-build/page.tsx`, `mentoria/alumnos/[id]/page.tsx`, `mentoria/seguimientos/[id]/page.tsx`, `admin/users/page.tsx`.
- Corregido crash `extraTypography` en `v2-build/page.tsx` ante brands sin `typography`, backfilled `landingStyles/holistic` en Firestore Testing (11/11 estilos y 58/58 brands completos) y blindado `style-form.tsx` con `styleBrandSchema` + `normalizeStyleBrands`.

### Bloque C: Storefront público, Tutores corporativos, Staff Docente y Selector común
- Alineada la página pública de tutores (`src/app/tutor/[username]/page.tsx`) y landings v2 (`src/app/v/[id]/components/atomic/*`) a editorial-plano + `tabular-nums`.
- Alineada la vista principal del tutor corporativo (`isCompanyTutor`) con la **Página de Presentación** (Perfil & Misión Docente, `aboutUs`, 3 Pilares con imagen, Acreditación y Autoridad, fallback de avatar) y agregado `aboutUs` obligatorio en `generateTutorProfile`.
- Reemplazado el input manual `URL de Imagen` en pilares de `src/app/settings/page.tsx` por el selector común `<ImageEditor channel="pillar" />` (subida en `users/{uid}/pillars` y formato 16:9 en `/api/ai/generate-image`).
- Corregido **Staff Docente** (`src/lib/api/tutor-handlers.ts` + `tutor/[username]/page.tsx` + `src/lib/tutor-url.ts`): resolución por email cuando el binding tiene ID legacy, hidratación completa de virtudes del perfil y navegación canónica de **Ver Página** y **Portal de la Empresa**.
- Corregido aislamiento estricto de créditos IA de tutores corporativos sobre la empresa titular (`src/lib/payments/credits.ts` + `src/ai/genkit.ts`).
- Cobertura de regresión validada: `npm run typecheck` (0 errores) y `npm run test` (174/174 suites, 1.313/1.313 tests).

---

### Bloque D (D.1 + D.2) + Fix URLs `.hosted.app`: Configuración, cursos, marketing, ADNs y URLs públicas en Testing
- **D.1 (5 archivos):** `src/app/settings/page.tsx`, `src/app/courses/create/page.tsx`, `src/app/courses/edit/[id]/page.tsx`, `src/app/courses/style/[id]/page.tsx`, `src/app/courses/manage/manage-client.tsx` — eliminados `rounded-3xl`, `<Card border-none>`, `shadow-xl/2xl` y `transition-all`.
- **D.2 (7 archivos):** `src/app/marketing/build/page.tsx`, `src/app/marketing/pages/build/components/VideoProductionPanel.tsx`, `src/app/marketing/pages/build/components/editor/SocialChannelEditor.tsx`, `src/app/marketing/templates/components/template-viewer-production.tsx`, `src/app/marketing/landings/v2-edit/[id]/page.tsx`, `src/app/marketing/pages/build/components/SocialLivePreview.tsx`, `src/app/admin/adns/page.tsx` — migrados a editorial-plano y transiciones acotadas.
- **Fix URLs públicas en Firebase App Hosting (`*.hosted.app`):** centralizado `buildTutorPublicUrl` / `buildTutorPublicHref` en `src/lib/tutor-url.ts` y reemplazado `getSubdomainUrl` en `settings/page.tsx` y `settings/plan/page.tsx` para generar `https://<host>/tutor/<username>` en dominios `.hosted.app`/`.web.app`/`.run.app` en lugar de `https://<username>.hosted.app/`.
- Blindado en `src/lib/__tests__/session-regressions.test.ts` y `src/lib/__tests__/tutor-public-href.test.ts`.

### Infografías Animadas HTML con Sistema de Brands DTCG, Estilos Visuales, Logo e Imágenes
- Conectado el motor de infografías (`src/domain/infographics/types.ts` -> `resolveInfographicBrandFromSystem`) al sistema canónico de Brands (`LANDING_STYLES`, `resolveProfileBrand`, `resolveStyleBrand` y `branding.logoUrl`).
- Creado `src/components/infographics/themes.ts` con 4 familias visuales diferenciadas (`editorial`, `dark_luxury`, `pop_bold`, `corporate_data`) mapeadas sobre los 10 `LANDING_STYLES`, con soporte para fondo editable (`backgroundImageUrl` + overlay), imagen protagonista (`heroImageUrl` en estilos `realistic`, `cartoon`, `3d`, `editorial`) y placa de logo del cliente acoplada al diseño (`BrandHeaderRow`).
- Definidas las 5 variantes de campaña por estilo: `hero_spotlight`, `comparison_table` (tabla animada), `stat_impact` (KPI + curva SVG + donut circular + barras), `steps_3` y `checklist`.
- Selector de 1 único estilo visual por campaña en `src/app/marketing/build/page.tsx` con distribución de sus 5 variantes y edición de Brand/Estilo/Fondo/Hero en `src/components/infographics/InfographicSceneEditor.tsx`.
- Soporte adaptativo multi-formato para los 4 formatos de salida (`9:16` 1080×1920, `4:5` 1080×1350, `1:1` 1080×1080 con grillas cuadradas y `16:9` 1920×1080 panorámico en 2 columnas) en `InfographicFrame` / `InfographicContentShell`, los 7 arquetipos, preview de Paso 4, `InfographicPieceStylePanel`, `SocialLivePreview`, `TemplateEditor` y Fastoria Desktop (`infographic-capturer.ts` + `local-pipeline.ts`).
- Evolución a arquitectura de pieza continua: Paso 4 dedicado de **Infografías Animadas** en `src/app/marketing/build/page.tsx` (1 estilo único + Brands del tutor leídos desde `profile.profile.brands` y `profile.profile.branding.logoUrl` + Reels continuos de 1 a 5 escenas con roles `hook -> body -> cta` + preview vivo), panel global por pieza `InfographicPieceStylePanel` (estilo, Brand, logo y fondo compartido para todas las escenas) y regeneración automática con IA al cambiar de variante respetando el hilo narrativo.

### Acabado de imagen IA compartido para campañas, estilos e infografías
- Extraídas las cuatro opciones de acabado a `src/domain/images/image-style.ts` y `src/components/images/ImageStyleSelector.tsx`; el selector común `ImageEditor` y los paneles de infografía comparten las mismas opciones.
- Los estilos de landing guardan `defaultImageStyle`; cada manifiesto ADN admite `default_image_style`. La campaña hereda el valor sugerido, permite cambiarlo en el paso de identidad y conserva un selector independiente para afinar infografías.
- El acabado elegido se transmite al generador de prompts y al worker de imágenes. La dirección del ADN conserva su paleta y atmósfera sin forzar fotografía cuando se eligió ilustración, 3D o editorial.

---

## Próximos pasos potenciales

### D.3 Home comercial (opcional — validar dirección visual con producto antes de tocar)
1. `src/app/page.tsx` (16 ocurrencias residuales)
2. `src/components/landing/FastoriaPricing.tsx` (10 ocurrencias residuales)

### Evolución opcional de presets visuales
- Evaluar si cada Brand dentro de un estilo necesita su propio acabado de imagen, además del valor predeterminado compartido por estilo.

### Cola larga de micro-ajustes residuales
- Resto de archivos secundarios con 1–4 ocurrencias aisladas de `transition-all` o radios legacy en componentes de baja frecuencia (atender oportunistamente al tocar cada módulo).

### Fuera de alcance (congelado)
- `src/app/v/[id]/page.tsx` y `src/app/v/[id]/components/public-sales-page-view.tsx` (render v1 congelado; no tocar).
