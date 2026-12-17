# Fastoria / Felizdeemprender — Design System Spec

Última actualización: 2026-12-17  
Dirección visual vigente: **Editorial-plano** (decidida y unificada en dashboard, primitivas UI, storefronts y landings v2).

---

## 0. Sistema de tokens DTCG/W3C y arquitectura de Brands

- **Formato estándar:** DTCG/W3C (`src/lib/landing-styles/dtcg.ts`), compatible con import/export en `/admin/brand` y `/settings/profile` (pestaña Marca) mediante `parseBrandFile` y `brandsToDTCG`.
- **Shape canónico de `branding` en perfiles y empresas:** `{ primaryColor, logoUrl }` (opcional `layoutMode`).
- **Dirección de imagen IA:** `LandingStyle.defaultImageStyle` define el acabado predeterminado de un estilo, y `public/adns/{id}/manifest.json` lo define para un ADN mediante `default_image_style`. La campaña hereda ese acabado y permite cambiarlo sin modificar el shape canónico de `branding`.
- **Opciones compartidas de acabado:** fotografía realista, caricatura/ilustración, render 3D, arte editorial, anime/manga, acuarela, pixel art, collage, vectorial minimalista, retro/vintage y fotografía cinematográfica. `src/domain/images/image-style.ts` es la fuente común para el selector, las infografías y los prompts de generación.
- **Resolvers:**
  - `resolveStyleBrand`: resuelve el `StyleBrand` activo de un estilo de landing (`src/lib/landing-styles/`).
  - `normalizeStyleBrands` + `styleBrandSchema` (`src/app/admin/styles/components/style-form.tsx`): garantizan que ningún brand se guarde sin `tokens`, `typography` (con `name`, `headingFont`, `bodyFont`) ni `palette` completos.
  - `v2-build/page.tsx`: protege los accesos a `b?.typography?.name` y `b?.palette?.name` contra documentos legacy incompletos.
- **Defaults de `StyleTokens` (`DEFAULT_BRAND_TOKENS`):**
  - `componentRadius: '6px'`
  - `componentBorder: '1px solid var(--border)'`
  - `componentShadow: 'none'`
  - `componentBg: 'var(--surface)'`
  - `sectionPadding: '96px'`
  - `contentGap: '16px'`
  - `transitionDuration: '150ms'`
  - `themeMode: 'light'`

---

## 1. Principios de dirección editorial-plano

1. **Superficies planas con borde nítido:** las tarjetas (`Card`) y paneles usan borde hairline (`1px solid hsl(var(--border))`), radio moderado (`0.75rem` / `rounded-xl`) y `box-shadow: none`.
2. **Elevación reservada solo a capas flotantes:** `--shadow-popover` y `--shadow-overlay` aplican únicamente a modales (`Dialog`, `AlertDialog`, `Sheet`), popovers, dropdowns y tooltips.
3. **Prohibido reintroducir estética redondeada legacy:**
   - Sin `rounded-[2rem+]` ni `rounded-3xl` en cards, inputs o contenedores de formulario.
   - Sin `shadow-xl`, `shadow-2xl` ni `shadow-3xl` en tarjetas estáticas.
   - Sin `border-none` en `<Card>`.
   - Sin `transition-all`: usar transiciones acotadas (`transition-[color,background-color,border-color,transform] duration-150 ease-out`).
4. **Números y métricas:** usar siempre `tabular-nums` en contadores, precios, fechas numéricas y badges de orden (`01`, `02`, `03`).
5. **Render v1 congelado:** `src/app/v/[id]/page.tsx` y `public-sales-page-view.tsx` pertenecen al render legacy v1 y no se modifican; la evolución ocurre en landings v2 (`v2-build`, `v2-edit`, `atomic-renderer.tsx`).

---

## 2. Tokens CSS base (`src/app/globals.css`)

### Colores y estado SSR anti-parpadeo
- `--background: 0 0% 98%`
- `--foreground: 260 28% 10%`
- `--card: 0 0% 100%`
- `--primary: 249 50% 35%` (púrpura alineado con el tema activo en Firestore para eliminar el flash visual SSR -> cliente en `/courses` y páginas públicas)
- `--accent: 330 80% 60%`
- `--border: 260 18% 83%`
- `--radius: 0.75rem`

### Tarjetas y modales
- `--card-radius: 0.75rem`
- `--card-bg: hsl(var(--card))`
- `--card-shadow: none`
- `--card-border: 1px solid hsl(var(--border))`
- `--modal-overlay: rgba(15, 17, 26, 0.62)`
- `--modal-bg: hsl(var(--card))`
- `--modal-border: 1px solid hsl(var(--border))`
- `--modal-radius: var(--radius)`
- `--modal-shadow: var(--shadow-overlay)`

### Bloqueo en runtime (`src/components/theme-provider.tsx`)
- `theme-provider.tsx` no sobrescribe `--card-border` con `'none'` ni aplica radios legacy (`40px`) heredados de configuraciones viejas en Firestore.

---

## 3. Tipografía (`src/app/layout.tsx` + `src/app/globals.css`)

Conectada a `next/font/google`:
- `--font-headline`: `var(--font-lexend), 'Lexend', system-ui, sans-serif`
- `--font-body`: `var(--font-inter), 'Inter', system-ui, sans-serif`
- `--font-mono`: `var(--font-source-code-pro), 'Source Code Pro', 'SF Mono', monospace`

---

## 4. Componentes comunes obligatorios

- **Primitivas UI (`src/components/ui/`):** `button`, `card`, `input`, `textarea`, `select`, `dialog`, `alert-dialog`, `dropdown-menu`, `tabs`, `badge`, `table`, `popover`, `tooltip`, `toast`, `switch`, `progress`, `accordion`, `checkbox`, `sheet`, `smart-filter-bar`, `file-upload-area`, `sidebar` — todas alineadas a editorial-plano.
- **Selector/editor común de imágenes (`src/components/courses/ImageEditor.tsx`):**
  - Debe usarse en toda superficie que gestione imágenes editables (cursos, landings v2, pilares en `/settings/profile`, piezas de marketing).
  - Soporta `storageFolder` opcional (ej. `users/{uid}/pillars` en `/settings/profile`), vista previa `aspect-video` (`rounded-xl border border-border`), fallback de error `imgError`, descarga, subida local, borrado, sugerencia/edición de prompt y generación IA. El acabado se selecciona con `ImageStyleSelector` y se envía tanto al generador de prompts como al motor de imagen. `channel: 'pillar'` usa `Aspect Ratio: 16:9` en `/api/ai/generate-image`.
  - No agregar inputs artesanales de `URL de Imagen` en formularios de usuario.
- **Enlaces públicos de tutores y empresas (`src/lib/tutor-url.ts`):**
  - Usar `buildTutorPublicHref(username)` para saltar entre portales empresariales y páginas de tutores (subdominio canónico en `localhost` y dominios custom; `/tutor/{username}` en dominios default de Firebase/Cloud Run).
