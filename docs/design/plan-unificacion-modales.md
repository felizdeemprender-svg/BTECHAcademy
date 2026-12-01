# Plan de Unificación Visual y Log de Look & Feel

Estado: **Lote 1 + Bloque D (D.1 y D.2) + fix URLs `.hosted.app` promovidos a Testing (`test`)**  
Última actualización: 2026-12-01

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

---

## Próximos pasos potenciales

### D.3 Home comercial (opcional — validar dirección visual con producto antes de tocar)
1. `src/app/page.tsx` (16 ocurrencias residuales)
2. `src/components/landing/FastoriaPricing.tsx` (10 ocurrencias residuales)

### Cola larga de micro-ajustes residuales
- Resto de archivos secundarios con 1–4 ocurrencias aisladas de `transition-all` o radios legacy en componentes de baja frecuencia (atender oportunistamente al tocar cada módulo).

### Fuera de alcance (congelado)
- `src/app/v/[id]/page.tsx` y `src/app/v/[id]/components/public-sales-page-view.tsx` (render v1 congelado; no tocar).
