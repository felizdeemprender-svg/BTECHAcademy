'use client';

import React, { useState } from 'react';
import { Sparkles, Loader2, ExternalLink, Plus, Trash2, Palette, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  createDefaultInfographicSpec,
  encodeInfographicPayload,
  extractTutorBrands,
  INFOGRAPHIC_ARCHETYPES,
  INFOGRAPHIC_IMAGE_STYLE_META,
  INFOGRAPHIC_SCENE_ROLE_META,
  InfographicArchetype,
  InfographicAspectRatio,
  InfographicBrandTokens,
  InfographicSceneRole,
  InfographicSceneSpec,
  resolveInfographicBrandFromSystem,
} from '@/domain/infographics/types';
import { getLandingStyle, LANDING_STYLES, type StyleBrand } from '@/lib/landing-styles';
import { ImageEditor } from '@/components/courses/ImageEditor';
import { ImageStyleSelector } from '@/components/images/ImageStyleSelector';
import { useAuth } from '@/components/auth-context';
import { useToast } from '@/hooks/use-toast';

interface InfographicSceneEditorProps {
  spec: InfographicSceneSpec;
  brand: InfographicBrandTokens;
  aspectRatio?: InfographicAspectRatio;
  courseId?: string;
  courseTitle?: string;
  funnelPhase?: string;
  language?: string;
  landingUrl?: string;
  landingContext?: string;
  targetAudience?: string;
  mentorUrl?: string;
  /** Cuando true, Estilo/Brand/Logo/Fondo viven en el panel superior único de la pieza. */
  usePieceLevelStyle?: boolean;
  sceneRole?: InfographicSceneRole;
  sceneIndex?: number;
  sceneTotal?: number;
  /** Resumen de las escenas vecinas para mantener continuidad narrativa al regenerar una escena. */
  storyContext?: string;
  /** Regenera la secuencia narrativa completa, conservando opcionalmente la variante elegida. */
  onRegeneratePiece?: (archetype: InfographicArchetype) => void | Promise<void>;
  isPieceGenerating?: boolean;
  /** Cuando la campaña fijó un único estilo visual, se bloquea o muestra el estilo de campaña. */
  lockedCampaignStyleId?: string | null;
  onChange: (nextSpec: InfographicSceneSpec) => void;
  onBrandChange?: (nextBrand: InfographicBrandTokens) => void;
  onPieceCopyGenerated?: (copy: { hook: string; caption: string }) => void;
}

export function InfographicSceneEditor({
  spec,
  brand,
  aspectRatio = '9:16',
  courseId = 'draft',
  courseTitle,
  funnelPhase,
  language = 'es-AR',
  landingUrl,
  landingContext,
  targetAudience,
  mentorUrl,
  usePieceLevelStyle = false,
  sceneRole,
  sceneIndex,
  sceneTotal,
  storyContext,
  onRegeneratePiece,
  isPieceGenerating = false,
  lockedCampaignStyleId,
  onChange,
  onBrandChange,
  onPieceCopyGenerated,
}: InfographicSceneEditorProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [isGenerating, setIsGenerating] = useState(false);

  const activeStyleId = lockedCampaignStyleId || brand.visualStyleId || 'editorial';
  const activeStyle = getLandingStyle(activeStyleId) || LANDING_STYLES[0];
  const ownBrands: StyleBrand[] = extractTutorBrands(profile);
  const styleBrands: StyleBrand[] = activeStyle?.brands || [];
  const effectiveRole: InfographicSceneRole = sceneRole || spec.sceneRole || 'standalone';
  const effectiveIndex = sceneIndex || spec.sceneIndex || 1;
  const effectiveTotal = sceneTotal || spec.sceneTotal || 1;
  const isIntermediateScene = effectiveRole === 'hook' || effectiveRole === 'body';

  const patch = (partial: Partial<InfographicSceneSpec>) => {
    onChange({
      ...spec,
      sceneRole: effectiveRole,
      sceneIndex: effectiveTotal > 1 ? effectiveIndex : undefined,
      sceneTotal: effectiveTotal > 1 ? effectiveTotal : undefined,
      ...partial,
    });
  };

  const regenerateSceneWithAI = async (targetArchetype: InfographicArchetype, isVariantSwitch = false) => {
    if (!user) {
      if (!isVariantSwitch) {
        toast({ variant: 'destructive', title: 'Sesión requerida', description: 'Iniciá sesión para generar textos con IA.' });
      }
      return;
    }
    setIsGenerating(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/infographics/generate-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          courseTitle: courseTitle || 'Programa de formación digital',
          funnelPhase: funnelPhase || 'Captación y diagnóstico',
          archetype: targetArchetype,
          sceneArchetypes: [targetArchetype],
          sceneRole: effectiveRole,
          sceneIndex: effectiveIndex,
          sceneTotal: effectiveTotal,
          storyContext,
          sceneCount: 1,
          language,
          ...(targetAudience ? { targetAudience } : {}),
          ...(landingContext ? { landingContext } : {}),
          ...(landingUrl ? { landingUrl } : {}),
          ...(mentorUrl ? { mentorUrl } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'No se pudo generar la infografía con IA.');
      }
      const generated = json.data?.scenes?.[0];
      if (generated) {
        onChange({
          ...generated,
          archetype: targetArchetype,
          sceneRole: effectiveRole,
          sceneIndex: effectiveTotal > 1 ? effectiveIndex : undefined,
          sceneTotal: effectiveTotal > 1 ? effectiveTotal : undefined,
          landingUrl: generated.landingUrl || landingUrl || spec.landingUrl,
          backgroundImageUrl: spec.backgroundImageUrl,
          backgroundOverlayOpacity: spec.backgroundOverlayOpacity,
          heroImageUrl: spec.heroImageUrl,
          imageStyle: spec.imageStyle,
          showLogo: spec.showLogo,
        });
        // Solo actualizar gancho/cuerpo de la pieza si es escena única o escena 1 (no pisar gancho desde escena intermedia)
        if (onPieceCopyGenerated && (effectiveTotal === 1 || effectiveIndex === 1) && (json.data?.hook || json.data?.caption)) {
          onPieceCopyGenerated({
            hook: json.data.hook || generated.hook || '',
            caption: json.data.caption || '',
          });
        }
        toast({
          title: isVariantSwitch ? 'Contenido adaptado a la variante' : 'Escena redactada con IA',
          description: isVariantSwitch
            ? 'Se regeneró el contenido manteniendo la continuidad del Reel.'
            : 'Textos, estructura y continuidad actualizados.',
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error de generación', description: err.message });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleArchetypeChange = (nextArch: InfographicArchetype) => {
    const fresh = createDefaultInfographicSpec(nextArch, {
      sceneRole: effectiveRole,
      sceneIndex: effectiveTotal > 1 ? effectiveIndex : undefined,
      sceneTotal: effectiveTotal > 1 ? effectiveTotal : undefined,
      kicker: spec.kicker,
      hook: spec.hook,
      highlightWord: spec.highlightWord,
      backgroundImageUrl: spec.backgroundImageUrl,
      backgroundOverlayOpacity: spec.backgroundOverlayOpacity,
      heroImageUrl: spec.heroImageUrl,
      imageStyle: spec.imageStyle,
      showLogo: spec.showLogo,
      proofLine: spec.proofLine,
      cta: isIntermediateScene ? '' : spec.cta,
    });
    onChange(fresh);
    if (onRegeneratePiece && effectiveTotal <= 1) {
      void onRegeneratePiece(nextArch);
    } else {
      void regenerateSceneWithAI(nextArch, true);
    }
  };

  const handleStyleChange = (nextStyleId: string) => {
    if (!onBrandChange) return;
    const nextBrand = resolveInfographicBrandFromSystem({
      visualStyleId: nextStyleId,
      brandName: brand.brandName,
      profile,
      logoUrlOverride: brand.logoUrl,
    });
    onBrandChange(nextBrand);
  };

  const handleBrandSelect = (brandValue: string) => {
    if (!onBrandChange) return;
    const cleanName = brandValue.replace(/^(own:|style:)/, '');
    const nextBrand = resolveInfographicBrandFromSystem({
      visualStyleId: activeStyleId,
      brandName: cleanName,
      profile,
      logoUrlOverride: brand.logoUrl,
    });
    onBrandChange(nextBrand);
  };

  const handleAutogenerateAI = () => {
    if (onRegeneratePiece && effectiveTotal <= 1) {
      void onRegeneratePiece(spec.archetype);
      return;
    }
    void regenerateSceneWithAI(spec.archetype, false);
  };

  const openFullPreview = () => {
    const encoded = encodeInfographicPayload({ spec, brand, aspectRatio });
    window.open(
      `/render/infographics/${spec.archetype}?p=${encodeURIComponent(encoded)}&mode=live&format=${aspectRatio}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  const updateItem = (idx: number, field: 'label' | 'detail', val: string) => {
    const next = [...(spec.items || [])];
    next[idx] = { ...(next[idx] || { label: '' }), [field]: val };
    patch({ items: next });
  };

  const addItem = () => {
    if ((spec.items?.length || 0) >= 5) return;
    patch({ items: [...(spec.items || []), { label: 'Nuevo punto clave', detail: '' }] });
  };

  const removeItem = (idx: number) => {
    const next = [...(spec.items || [])];
    next.splice(idx, 1);
    patch({ items: next });
  };

  const updateTableRow = (idx: number, field: 'metric' | 'leftValue' | 'rightValue', val: string) => {
    const rows = [...(spec.tableRows || [])];
    rows[idx] = { ...(rows[idx] || { metric: '', leftValue: '', rightValue: '' }), [field]: val };
    patch({ tableRows: rows });
  };

  const addTableRow = () => {
    const rows = [...(spec.tableRows || [])];
    if (rows.length >= 5) return;
    rows.push({ metric: 'Nueva variable', leftValue: 'Antes', rightValue: 'Con método' });
    patch({ tableRows: rows });
  };

  const removeTableRow = (idx: number) => {
    const rows = [...(spec.tableRows || [])];
    if (rows.length <= 2) return;
    rows.splice(idx, 1);
    patch({ tableRows: rows });
  };

  const imageStyleMeta = INFOGRAPHIC_IMAGE_STYLE_META[spec.imageStyle || 'realistic'];
  const supportsHeroImage = spec.archetype === 'hero_spotlight' || spec.archetype === 'mockup_showcase';
  const brandVisualCue = `Estilo visual "${activeStyle?.name || activeStyleId}" (${
    brand.themeMode === 'dark'
      ? 'atmósfera oscura elegante y contrastada'
      : 'atmósfera luminosa editorial limpia'
  }). Identidad cromática del Brand "${brand.brandName || activeStyle?.name || activeStyleId}": color primario ${brand.primary}, secundario ${brand.secondary}, acento ${brand.accent}, superficie ${brand.surface}.`;

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-5">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label className="text-[11px] font-bold uppercase tracking-wider text-foreground">
            {effectiveTotal > 1 ? `Escena ${effectiveIndex} de ${effectiveTotal}` : 'Escena Infográfica'}
          </Label>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
            {INFOGRAPHIC_SCENE_ROLE_META[effectiveRole].label}
          </span>
          {!usePieceLevelStyle && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-muted text-muted-foreground border border-border">
              Estilo: {activeStyle?.name || activeStyleId}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="h-8 text-[11px] font-semibold gap-1.5" onClick={openFullPreview}>
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir 1080p
          </Button>
          <Button type="button" size="sm" className="h-8 text-[11px] font-semibold gap-1.5" onClick={handleAutogenerateAI} disabled={isGenerating || isPieceGenerating}>
            {isGenerating || isPieceGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {isGenerating
              ? 'Adaptando escena con IA...'
              : effectiveTotal > 1
                ? 'Redactar esta escena con IA'
                : isPieceGenerating
                  ? 'Regenerando con IA...'
                  : 'Redactar escena con IA'}
          </Button>
          {onRegeneratePiece && effectiveTotal > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-[11px] font-semibold gap-1.5"
              onClick={() => void onRegeneratePiece(spec.archetype)}
              disabled={isGenerating || isPieceGenerating}
            >
              {isPieceGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {isPieceGenerating ? 'Regenerando Reel...' : 'Regenerar Reel completo'}
            </Button>
          )}
        </div>
      </div>

      {/* 1. Estilo Visual + Brand DTCG + Logo (solo si NO está en modo panel único de pieza) */}
      {!usePieceLevelStyle && (
      <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 text-primary" /> Estilo, Brand del Sistema y Logo
          </Label>
          <div className="flex items-center gap-2">
            <Label htmlFor="show-logo-switch" className="text-[10px] font-semibold text-muted-foreground cursor-pointer">
              Mostrar Logo
            </Label>
            <Switch
              id="show-logo-switch"
              checked={spec.showLogo !== false}
              onCheckedChange={(checked) => patch({ showLogo: checked })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">
              Estilo Visual {lockedCampaignStyleId ? '(definido por la campaña)' : ''}
            </Label>
            <Select value={activeStyleId} onValueChange={handleStyleChange} disabled={Boolean(lockedCampaignStyleId)}>
              <SelectTrigger className="h-9 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANDING_STYLES.map((st) => (
                  <SelectItem key={st.id} value={st.id} className="text-xs">
                    {st.name} ({st.tokens.themeMode === 'dark' ? 'Oscuro' : 'Claro'})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">
              Brand (Mis Brands + Brands del Estilo)
            </Label>
            <Select
              value={brand.brandName ? (ownBrands.some((b) => b.name === brand.brandName) ? `own:${brand.brandName}` : `style:${brand.brandName}`) : undefined}
              onValueChange={handleBrandSelect}
            >
              <SelectTrigger className="h-9 text-xs bg-background">
                <SelectValue placeholder={brand.brandName || 'Elegir Brand del sistema'} />
              </SelectTrigger>
              <SelectContent>
                {ownBrands.length > 0 && (
                  <>
                    <div className="px-2 py-1 text-[10px] font-bold uppercase text-muted-foreground">Mis Brands (Perfil)</div>
                    {ownBrands.map((b) => (
                      <SelectItem key={`own-${b.name}`} value={`own:${b.name}`} className="text-xs">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: b.palette.primary }} />
                          <span>{b.name}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </>
                )}
                <div className="px-2 py-1 text-[10px] font-bold uppercase text-muted-foreground">
                  Brands de {activeStyle?.name}
                </div>
                {styleBrands.map((b) => (
                  <SelectItem key={`style-${b.name}`} value={`style:${b.name}`} className="text-xs">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: b.palette.primary }} />
                      <span>{b.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {spec.showLogo !== false && (
          <div className="flex items-center gap-3 pt-1">
            {brand.logoUrl ? (
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <div className="h-8 px-2 rounded-md border border-border bg-white flex items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={brand.logoUrl} alt="Logo" className="h-5 max-w-[90px] object-contain" />
                </div>
                <span>Logo del perfil acoplado automáticamente a la infografía.</span>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Tu perfil aún no tiene logo cargado (podés subirlo en Configuración de Marca y se acoplará automáticamente).
              </p>
            )}
          </div>
        )}
      </div>
      )}

      {/* 2. Variante Infográfica (5 variantes del estilo) + Duración */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            Variante de esta escena (al cambiar se regenera con IA)
          </Label>
          <Select value={spec.archetype} onValueChange={(v) => handleArchetypeChange(v as InfographicArchetype)} disabled={isGenerating}>
            <SelectTrigger className="h-9 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INFOGRAPHIC_ARCHETYPES.map((arch) => (
                <SelectItem key={arch.id} value={arch.id} className="text-xs">
                  {arch.label} — {arch.shortDesc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">Duración (seg)</Label>
          <Input
            type="number"
            min={3}
            max={12}
            step={0.5}
            value={spec.durationSec}
            onChange={(e) => patch({ durationSec: Math.max(3, Math.min(12, Number(e.target.value) || 6)) })}
            className="h-9 text-xs bg-background tabular-nums"
          />
        </div>
      </div>

      {/* 3. Imágenes de la infografía (en modo pieza solo muestra Visual Protagonista si la variante lo soporta; el fondo es único de la pieza) */}
      {(!usePieceLevelStyle || supportsHeroImage) && (
      <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-primary" />{' '}
            {usePieceLevelStyle ? 'Imagen Protagonista de esta escena' : 'Imágenes (Fondo y Visual Protagonista)'}
          </Label>
          {!usePieceLevelStyle && (
            <ImageStyleSelector
              value={spec.imageStyle || 'realistic'}
              onValueChange={(imageStyle) => patch({ imageStyle })}
              className="h-8 w-[200px] text-[11px] bg-background"
            />
          )}
        </div>

        <div className={`grid grid-cols-1 ${!usePieceLevelStyle && supportsHeroImage ? 'md:grid-cols-2' : ''} gap-4`}>
          {/* Imagen de Fondo (solo en modo escena suelta; en piezas infográficas vive arriba en el panel único) */}
          {!usePieceLevelStyle && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Imagen de Fondo (opcional)</Label>
              {spec.backgroundImageUrl && (
                <button
                  type="button"
                  onClick={() => patch({ backgroundImageUrl: '' })}
                  className="text-[10px] font-semibold text-danger hover:underline"
                >
                  Quitar fondo
                </button>
              )}
            </div>
            <ImageEditor
              url={spec.backgroundImageUrl || ''}
              onUpdate={(val) => patch({ backgroundImageUrl: val })}
              label="Fondo de Infografía"
              channel="social"
              courseId={courseId}
              courseTitle={courseTitle}
              imageStyle={spec.imageStyle || 'realistic'}
              showImageStyleSelector={false}
              keywords={spec.hook}
              description={spec.hook}
              aiPromptHint={`Fondo atmosférico para infografía sobre "${courseTitle || spec.hook}". ${imageStyleMeta.promptHint}. ${brandVisualCue} Evitar texto incrustado y mantener composición limpia para lectura de tipografía encima.`}
            />
            {spec.backgroundImageUrl && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>Velo de contraste sobre el fondo</span>
                  <span className="font-bold tabular-nums">{Math.round((spec.backgroundOverlayOpacity ?? 0.72) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={92}
                  value={Math.round((spec.backgroundOverlayOpacity ?? 0.72) * 100)}
                  onChange={(e) => patch({ backgroundOverlayOpacity: Number(e.target.value) / 100 })}
                  className="w-full accent-primary"
                />
              </div>
            )}
          </div>
          )}

          {/* Imagen Protagonista (en hero_spotlight / mockup_showcase) */}
          {supportsHeroImage && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                  Imagen Protagonista (acoplada al logo)
                </Label>
                {spec.heroImageUrl && (
                  <button
                    type="button"
                    onClick={() => patch({ heroImageUrl: '' })}
                    className="text-[10px] font-semibold text-danger hover:underline"
                  >
                    Quitar imagen
                  </button>
                )}
              </div>
              <ImageEditor
                url={spec.heroImageUrl || ''}
                onUpdate={(val) => patch({ heroImageUrl: val })}
                label="Visual Protagonista"
                channel="social"
                courseId={courseId}
                courseTitle={courseTitle}
                imageStyle={spec.imageStyle || 'realistic'}
                showImageStyleSelector={false}
                keywords={spec.cardTitle || spec.hook}
                description={spec.hook}
                aiPromptHint={`Imagen protagonista principal sobre "${courseTitle || spec.hook}". ${imageStyleMeta.promptHint}. ${brandVisualCue} Integrar iluminación y tonos armónicos con el Brand para acoplarse al logo de la marca.`}
              />
            </div>
          )}
        </div>
      </div>
      )}

      {/* 4. Textos principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">Etiqueta superior (Kicker)</Label>
          <Input value={spec.kicker || ''} onChange={(e) => patch({ kicker: e.target.value })} className="h-9 text-xs bg-background" />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">Palabra resaltada del titular</Label>
          <Input value={spec.highlightWord || ''} onChange={(e) => patch({ highlightWord: e.target.value })} className="h-9 text-xs bg-background" />
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-[10px] font-bold uppercase text-muted-foreground">Titular Principal (Hook)</Label>
        <Input value={spec.hook} onChange={(e) => patch({ hook: e.target.value })} className="h-9 text-xs bg-background font-medium" />
      </div>

      {/* Campos por variante */}
      {supportsHeroImage && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Título de Tarjeta / Visual</Label>
            <Input value={spec.cardTitle || ''} onChange={(e) => patch({ cardTitle: e.target.value })} className="h-9 text-xs bg-background" />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Subtítulo</Label>
            <Input value={spec.cardSubtitle || ''} onChange={(e) => patch({ cardSubtitle: e.target.value })} className="h-9 text-xs bg-background" />
          </div>
        </div>
      )}

      {spec.archetype === 'comparison_table' && (
        <div className="space-y-2.5 rounded-lg border border-border p-3 bg-muted/20">
          <div className="flex items-center justify-between">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">
              Tabla Comparativa (Columnas y Filas)
            </Label>
            {(spec.tableRows?.length || 0) < 5 && (
              <Button type="button" variant="ghost" size="sm" className="h-7 text-[11px] gap-1" onClick={addTableRow}>
                <Plus className="h-3 w-3" /> Añadir fila
              </Button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((colIdx) => (
              <Input
                key={colIdx}
                value={(spec.tableHeaders || ['Variable', 'Sin Método', 'Con Sistema'])[colIdx]}
                onChange={(e) => {
                  const nextHeaders: [string, string, string] = [
                    ...(spec.tableHeaders || ['Variable', 'Sin Método', 'Con Sistema']),
                  ] as [string, string, string];
                  nextHeaders[colIdx] = e.target.value;
                  patch({ tableHeaders: nextHeaders });
                }}
                className="h-8 text-[11px] font-bold uppercase bg-background"
              />
            ))}
          </div>
          {(spec.tableRows || []).map((row, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <Input
                value={row.metric}
                onChange={(e) => updateTableRow(idx, 'metric', e.target.value)}
                placeholder="Variable"
                className="col-span-4 h-8 text-xs bg-background"
              />
              <Input
                value={row.leftValue}
                onChange={(e) => updateTableRow(idx, 'leftValue', e.target.value)}
                placeholder="Columna 1"
                className="col-span-3 h-8 text-xs bg-background"
              />
              <Input
                value={row.rightValue}
                onChange={(e) => updateTableRow(idx, 'rightValue', e.target.value)}
                placeholder="Columna 2"
                className="col-span-4 h-8 text-xs bg-background font-semibold"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="col-span-1 h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => removeTableRow(idx)}
                disabled={(spec.tableRows?.length || 0) <= 2}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {spec.archetype === 'stat_impact' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Prefijo</Label>
            <Input value={spec.statPrefix || ''} onChange={(e) => patch({ statPrefix: e.target.value })} placeholder="+" className="h-9 text-xs bg-background" />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Número KPI</Label>
            <Input type="number" value={spec.statNumericEnd ?? 340} onChange={(e) => patch({ statNumericEnd: Number(e.target.value) || 0 })} className="h-9 text-xs bg-background tabular-nums" />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Sufijo</Label>
            <Input value={spec.statSuffix || ''} onChange={(e) => patch({ statSuffix: e.target.value })} placeholder="%" className="h-9 text-xs bg-background" />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Donut (%)</Label>
            <Input
              type="number"
              min={5}
              max={100}
              value={spec.statDonutPercent ?? 86}
              onChange={(e) => patch({ statDonutPercent: Math.max(5, Math.min(100, Number(e.target.value) || 80)) })}
              className="h-9 text-xs bg-background tabular-nums"
            />
          </div>
          <div className="space-y-1 col-span-2 sm:col-span-4">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Descripción del Dato</Label>
            <Input value={spec.statLabel || ''} onChange={(e) => patch({ statLabel: e.target.value })} className="h-9 text-xs bg-background" />
          </div>
        </div>
      )}

      {spec.archetype !== 'comparison_table' && spec.archetype !== 'before_after' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">
              Puntos / Pasos ({spec.items?.length || 0})
            </Label>
            {(spec.items?.length || 0) < 5 && (
              <Button type="button" variant="ghost" size="sm" className="h-7 text-[11px] gap-1" onClick={addItem}>
                <Plus className="h-3 w-3" /> Añadir punto
              </Button>
            )}
          </div>
          {(spec.items || []).map((item, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <Input value={item.label} onChange={(e) => updateItem(idx, 'label', e.target.value)} placeholder={`Título punto ${idx + 1}`} className="col-span-6 h-8 text-xs bg-background" />
              <Input value={item.detail || ''} onChange={(e) => updateItem(idx, 'detail', e.target.value)} placeholder="Detalle opcional" className="col-span-5 h-8 text-xs bg-background" />
              <Button type="button" variant="ghost" size="icon" className="col-span-1 h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => removeItem(idx)} disabled={(spec.items?.length || 0) <= 1}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Prueba social / Puente narrativo y CTA */}
      <div className={`grid grid-cols-1 ${isIntermediateScene ? '' : 'sm:grid-cols-2'} gap-3`}>
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            {isIntermediateScene ? 'Puente narrativo hacia la siguiente escena' : 'Línea de autoridad / cierre'}
          </Label>
          <Input value={spec.proofLine || ''} onChange={(e) => patch({ proofLine: e.target.value })} className="h-9 text-xs bg-background" />
          {isIntermediateScene && (
            <p className="text-[10px] text-muted-foreground">
              Escena intermedia ({effectiveIndex}/{effectiveTotal}): el botón CTA de venta aparece únicamente en la última escena del Reel.
            </p>
          )}
        </div>
        {!isIntermediateScene && (
          <div className="space-y-1">
            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Botón CTA (cierre)</Label>
            <Input value={spec.cta || ''} onChange={(e) => patch({ cta: e.target.value })} className="h-9 text-xs bg-background" />
          </div>
        )}
      </div>
    </div>
  );
}
