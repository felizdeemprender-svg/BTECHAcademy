'use client';

import React from 'react';
import { Palette, Image as ImageIcon } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  extractTutorBrands,
  INFOGRAPHIC_ASPECT_RATIOS,
  INFOGRAPHIC_IMAGE_STYLE_META,
  InfographicAspectRatio,
  InfographicBrandTokens,
  InfographicImageStyle,
  resolveInfographicBrandFromSystem,
} from '@/domain/infographics/types';
import { getLandingStyle, LANDING_STYLES, type StyleBrand } from '@/lib/landing-styles';
import { ImageEditor } from '@/components/courses/ImageEditor';

interface InfographicPieceStylePanelProps {
  brand: InfographicBrandTokens;
  profile?: any;
  course?: any;
  courseId?: string;
  courseTitle?: string;
  pieceHook?: string;
  lockedCampaignStyleId?: string | null;
  sharedBackgroundImageUrl?: string;
  sharedOverlayOpacity?: number;
  sharedImageStyle?: InfographicImageStyle;
  sharedShowLogo?: boolean;
  aspectRatio?: InfographicAspectRatio;
  sceneCount: number;
  onBrandChange: (nextBrand: InfographicBrandTokens) => void;
  onAspectRatioChange?: (nextRatio: InfographicAspectRatio) => void;
  onSharedVisualChange: (patch: {
    backgroundImageUrl?: string;
    backgroundOverlayOpacity?: number;
    imageStyle?: InfographicImageStyle;
    showLogo?: boolean;
  }) => void;
}

/**
 * Panel unificado de identidad visual para TODA la pieza infográfica (1 a 5 escenas):
 * - 1 Estilo Visual general para todas las escenas
 * - Brand DTCG (Mis Brands del Tutor + Brands del Estilo)
 * - Logo del cliente acoplado a la cabecera
 * - 1 Fondo compartido y estilo de imagen IA para mantener continuidad visual en todo el Reel/Story
 */
export function InfographicPieceStylePanel({
  brand,
  profile,
  course,
  courseId = 'draft',
  courseTitle,
  pieceHook,
  lockedCampaignStyleId,
  sharedBackgroundImageUrl = '',
  sharedOverlayOpacity = 0.72,
  sharedImageStyle = 'realistic',
  sharedShowLogo = true,
  aspectRatio = '9:16',
  sceneCount,
  onBrandChange,
  onAspectRatioChange,
  onSharedVisualChange,
}: InfographicPieceStylePanelProps) {
  const activeStyleId = lockedCampaignStyleId || brand.visualStyleId || 'editorial';
  const activeStyle = getLandingStyle(activeStyleId) || LANDING_STYLES[0];
  const ownBrands: StyleBrand[] = extractTutorBrands(profile);
  const styleBrands: StyleBrand[] = activeStyle?.brands || [];
  const imageStyleMeta = INFOGRAPHIC_IMAGE_STYLE_META[sharedImageStyle] || INFOGRAPHIC_IMAGE_STYLE_META.realistic;

  const isOwnBrandSelected = ownBrands.some(
    (b) => b.name?.toLowerCase() === (brand.brandName || '').toLowerCase(),
  );
  const selectedBrandKey = brand.brandName
    ? isOwnBrandSelected
      ? `own:${brand.brandName}`
      : `style:${brand.brandName}`
    : ownBrands[0]?.name
      ? `own:${ownBrands[0].name}`
      : styleBrands[0]?.name
        ? `style:${styleBrands[0].name}`
        : '';

  const brandVisualCue = `Estilo visual "${activeStyle?.name || activeStyleId}" (${
    brand.themeMode === 'dark'
      ? 'atmósfera oscura elegante y contrastada'
      : 'atmósfera luminosa editorial limpia'
  }). Identidad cromática del Brand "${brand.brandName || activeStyle?.name || activeStyleId}": color primario ${brand.primary}, secundario ${brand.secondary}, acento ${brand.accent}, superficie ${brand.surface}.`;

  const handleStyleChange = (nextStyleId: string) => {
    const nextBrand = resolveInfographicBrandFromSystem({
      visualStyleId: nextStyleId,
      brandName: brand.brandName,
      profile,
      course,
      logoUrlOverride: brand.logoUrl,
    });
    onBrandChange(nextBrand);
  };

  const handleBrandSelect = (brandValue: string) => {
    const cleanName = brandValue.replace(/^(own:|style:)/, '');
    const nextBrand = resolveInfographicBrandFromSystem({
      visualStyleId: activeStyleId,
      brandName: cleanName,
      profile,
      course,
      logoUrlOverride: brand.logoUrl,
    });
    onBrandChange(nextBrand);
  };

  return (
    <div className="rounded-xl border border-primary/25 bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div>
          <Label className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 text-primary" />
            Identidad Visual de la Pieza ({sceneCount} {sceneCount === 1 ? 'escena' : 'escenas'})
          </Label>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            Estilo, Brand, logo y fondo compartidos por todas las escenas para dar continuidad profesional.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="w-4 h-4 rounded-full border border-border"
            style={{ backgroundColor: brand.surface }}
            title={`Fondo: ${brand.surface}`}
          />
          <span
            className="w-4 h-4 rounded-full border border-border"
            style={{ backgroundColor: brand.primary }}
            title={`Primario: ${brand.primary}`}
          />
          <span
            className="w-4 h-4 rounded-full border border-border"
            style={{ backgroundColor: brand.accent }}
            title={`Acento: ${brand.accent}`}
          />
        </div>
      </div>

      {/* Selector de Formato / Proporción (9:16, 4:5, 1:1, 16:9) */}
      {onAspectRatioChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2">
          <div>
            <Label className="text-[10px] font-bold uppercase text-muted-foreground block">
              Formato / Proporción de Salida
            </Label>
            <span className="text-[10px] text-muted-foreground">
              {INFOGRAPHIC_ASPECT_RATIOS.find((r) => r.id === aspectRatio)?.useCase || 'Vertical Story / Reel'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {INFOGRAPHIC_ASPECT_RATIOS.map((ratio) => (
              <button
                key={ratio.id}
                type="button"
                onClick={() => onAspectRatioChange(ratio.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors ${
                  aspectRatio === ratio.id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
                title={`${ratio.label} (${ratio.resolution})`}
              >
                {ratio.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Fila 1: Estilo Visual + Brand del Tutor/Estilo + Logo */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            Estilo Visual General {lockedCampaignStyleId ? '(Campaña)' : ''}
          </Label>
          <Select
            value={activeStyleId}
            onValueChange={handleStyleChange}
            disabled={Boolean(lockedCampaignStyleId)}
          >
            <SelectTrigger className="h-9 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANDING_STYLES.map((st) => (
                <SelectItem key={st.id} value={st.id} className="text-xs">
                  {st.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            Brand ({ownBrands.length > 0 ? `${ownBrands.length} tuyos + estilo` : 'del estilo'})
          </Label>
          <Select value={selectedBrandKey} onValueChange={handleBrandSelect}>
            <SelectTrigger className="h-9 text-xs bg-background">
              <SelectValue placeholder="Seleccionar Brand" />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {ownBrands.length > 0 && (
                <>
                  <div className="px-2 py-1 text-[10px] font-bold uppercase text-primary">
                    Mis Brands (Tutor)
                  </div>
                  {ownBrands.map((b) => (
                    <SelectItem key={`own:${b.name}`} value={`own:${b.name}`} className="text-xs">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: b.palette?.primary || '#3B2D86' }}
                        />
                        <span>{b.name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </>
              )}
              {styleBrands.length > 0 && (
                <>
                  <div className="px-2 py-1 text-[10px] font-bold uppercase text-muted-foreground">
                    Brands de {activeStyle?.name}
                  </div>
                  {styleBrands.map((b) => (
                    <SelectItem key={`style:${b.name}`} value={`style:${b.name}`} className="text-xs">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: b.palette?.primary || '#3B2D86' }}
                        />
                        <span>{b.name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </>
              )}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase text-foreground">Logo del cliente</p>
            <p className="text-[10px] text-muted-foreground truncate">
              {brand.logoUrl ? 'Logo detectado y acoplado' : 'Cargá tu logo en Configuración'}
            </p>
          </div>
          <Switch
            checked={sharedShowLogo && Boolean(brand.logoUrl)}
            disabled={!brand.logoUrl}
            onCheckedChange={(checked) => onSharedVisualChange({ showLogo: checked })}
          />
        </div>
      </div>

      {/* Fila 2: Fondo compartido de TODAS las escenas + Estilo de Imagen IA */}
      <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-primary" /> Fondo Compartido (todas las escenas)
          </Label>
          <div className="flex items-center gap-2">
            {sharedBackgroundImageUrl && (
              <button
                type="button"
                onClick={() => onSharedVisualChange({ backgroundImageUrl: '' })}
                className="text-[10px] font-semibold text-danger hover:underline"
              >
                Quitar fondo
              </button>
            )}
            <Select
              value={sharedImageStyle}
              onValueChange={(v) => onSharedVisualChange({ imageStyle: v as InfographicImageStyle })}
            >
              <SelectTrigger className="h-8 w-[190px] text-[11px] bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(INFOGRAPHIC_IMAGE_STYLE_META) as [InfographicImageStyle, { label: string }][]).map(
                  ([key, meta]) => (
                    <SelectItem key={key} value={key} className="text-xs">
                      Estilo IA: {meta.label}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        <ImageEditor
          url={sharedBackgroundImageUrl}
          onUpdate={(val) => onSharedVisualChange({ backgroundImageUrl: val })}
          label="Fondo único de la Infografía"
          channel="social"
          courseId={courseId}
          courseTitle={courseTitle}
          keywords={pieceHook || courseTitle || 'infografia'}
          description={pieceHook || courseTitle}
          aiPromptHint={`Fondo atmosférico unificado para infografía sobre "${courseTitle || pieceHook || 'formación digital'}". ${imageStyleMeta.promptHint}. ${brandVisualCue} Evitar texto incrustado y mantener composición limpia para lectura de tipografía encima.`}
        />

        {sharedBackgroundImageUrl && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span>Velo de contraste sobre el fondo (aplicado a todas las escenas)</span>
              <span className="font-bold tabular-nums">{Math.round(sharedOverlayOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={92}
              value={Math.round(sharedOverlayOpacity * 100)}
              onChange={(e) => onSharedVisualChange({ backgroundOverlayOpacity: Number(e.target.value) / 100 })}
              className="w-full accent-primary"
            />
          </div>
        )}
      </div>
    </div>
  );
}
