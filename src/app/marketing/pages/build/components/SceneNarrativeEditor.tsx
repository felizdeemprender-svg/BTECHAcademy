'use client';

import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { 
  Sparkles, 
  Trash2, 
  Mic2, 
  Volume2,
  ImageOff
} from 'lucide-react';
import { ImageEditor } from '@/components/courses/ImageEditor';
import { Switch } from '@/components/ui/switch';
import { InfographicSceneEditor } from '@/components/infographics/InfographicSceneEditor';
import { InfographicPieceStylePanel } from '@/components/infographics/InfographicPieceStylePanel';
import { SceneVoiceRecorder } from '@/components/marketing/SceneVoiceRecorder';
import {
  CAMPAIGN_FIVE_VARIANTS,
  createDefaultInfographicSpec,
  InfographicImageStyle,
  resolveInfographicAspectRatioForSocial,
  resolveInfographicBrandFromSystem,
  resolveNarrativeRolesForSequence,
} from '@/domain/infographics/types';
import type { InfographicArchetype } from '@/domain/infographics/types';
import type { InfographicSceneArchetypeOverride } from '@/lib/marketing/infographic-reel';

interface SceneNarrativeEditorProps {
  asset: any;
  sIdx: number;
  selectedCourseId: string | null;
  courseTitle?: string;
  profile?: any;
  course?: any;
  landingUrl?: string;
  mentorUrl?: string;
  updateAsset: (channel: 'socials', variantIdx: number, field: string, value: any, subIndex?: number) => void;
  onPersistSocial?: (patch: Record<string, any>) => void;
  isGeneratingBreakdown: string | null;
  onGenerateBreakdown: (
    variant: any,
    index: number,
    channel: 'socials',
    selectedLandingIndex?: number,
    sceneArchetypeOverride?: InfographicSceneArchetypeOverride,
  ) => void | Promise<void>;
}

/**
 * Componente modular para la edición de la lista de escenas / placas.
 * Maneja tanto la parte visual (imagen) como la narrativa (texto en pantalla y voz).
 */
export function SceneNarrativeEditor({
  asset: s,
  sIdx,
  selectedCourseId,
  courseTitle,
  profile,
  course,
  landingUrl,
  mentorUrl,
  updateAsset,
  onPersistSocial,
  isGeneratingBreakdown,
  onGenerateBreakdown
}: SceneNarrativeEditorProps) {
  
  const items = (s.slides && s.slides.length > 0) ? s.slides : ((s.scenes && s.scenes.length > 0) ? s.scenes : []);
  const isGeneratingThis = isGeneratingBreakdown === `socials-${sIdx}`;
  const videoEngine = s.production_notes?.video_engine || 'ffmpeg';
  const isInfographicEngine = videoEngine === 'infographic';
  const isAiEngine = videoEngine !== 'ffmpeg' && videoEngine !== 'infographic';
  const lockedCampaignStyleId = s.production_notes?.campaign_infographic_style_id || null;
  const infographicBrand =
    s.production_notes?.infographic_brand ||
    resolveInfographicBrandFromSystem({
      visualStyleId: lockedCampaignStyleId || s.production_notes?.infographic_style_id,
      brandName: s.production_notes?.infographic_brand_name,
      profile,
      course,
      fallbackBrandColors: s.production_notes?.brandColors,
    });
  const infographicAspect = resolveInfographicAspectRatioForSocial(s);
  const sharedBgUrl: string =
    s.production_notes?.shared_background_image_url ??
    items.find((it: any) => it?.infographicSpec?.backgroundImageUrl)?.infographicSpec?.backgroundImageUrl ??
    '';
  const sharedOverlayOpacity: number =
    typeof s.production_notes?.shared_background_overlay === 'number'
      ? s.production_notes.shared_background_overlay
      : (items[0]?.infographicSpec?.backgroundOverlayOpacity ?? 0.72);
  const sharedImageStyle: InfographicImageStyle =
    (s.production_notes?.shared_image_style as InfographicImageStyle) ||
    items[0]?.infographicSpec?.imageStyle ||
    'realistic';
  const sharedShowLogo: boolean =
    s.production_notes?.shared_show_logo !== undefined
      ? Boolean(s.production_notes.shared_show_logo)
      : (items[0]?.infographicSpec?.showLogo ?? true);

  const sequenceRoles = resolveNarrativeRolesForSequence(items.length || 1);

  const rebalanceInfographicItems = (
    rawList: any[],
    overrides?: {
      backgroundImageUrl?: string;
      backgroundOverlayOpacity?: number;
      imageStyle?: InfographicImageStyle;
      showLogo?: boolean;
    },
  ) => {
    const roles = resolveNarrativeRolesForSequence(rawList.length || 1);
    const bg = overrides?.backgroundImageUrl !== undefined ? overrides.backgroundImageUrl : sharedBgUrl;
    const ov = overrides?.backgroundOverlayOpacity !== undefined ? overrides.backgroundOverlayOpacity : sharedOverlayOpacity;
    const imgSt = overrides?.imageStyle !== undefined ? overrides.imageStyle : sharedImageStyle;
    const logoFlag = overrides?.showLogo !== undefined ? overrides.showLogo : sharedShowLogo;

    return rawList.map((slideItem: any, idx: number) => {
      const role = roles[idx] || 'standalone';
      const segmentLabel = role === 'hook' || role === 'standalone' ? 'GANCHO' : role === 'cta' ? 'CTA' : 'VALOR';
      if (!slideItem?.infographicSpec && !isInfographicEngine) return slideItem;
      const baseSpec =
        slideItem?.infographicSpec ||
        createDefaultInfographicSpec(CAMPAIGN_FIVE_VARIANTS[idx % CAMPAIGN_FIVE_VARIANTS.length], {
          hook: slideItem?.text || s.hook || 'Construí tu sistema paso a paso',
        });
      return {
        ...slideItem,
        segment: segmentLabel,
        sceneType: 'infographic',
        infographicSpec: {
          ...baseSpec,
          sceneRole: role,
          sceneIndex: rawList.length > 1 ? idx + 1 : undefined,
          sceneTotal: rawList.length > 1 ? rawList.length : undefined,
          backgroundImageUrl: bg,
          backgroundOverlayOpacity: ov,
          imageStyle: imgSt,
          showLogo: logoFlag,
          cta: role === 'hook' || role === 'body' ? '' : (baseSpec.cta || ''),
        },
      };
    });
  };

  return (
    <div className="space-y-6">
      {isInfographicEngine && (
        <InfographicPieceStylePanel
          brand={infographicBrand}
          profile={profile}
          course={course}
          courseId={selectedCourseId || 'draft'}
          courseTitle={courseTitle}
          pieceHook={s.hook}
          lockedCampaignStyleId={lockedCampaignStyleId}
          sharedBackgroundImageUrl={sharedBgUrl}
          sharedOverlayOpacity={sharedOverlayOpacity}
          sharedImageStyle={sharedImageStyle}
          sharedShowLogo={sharedShowLogo}
          aspectRatio={infographicAspect}
          sceneCount={items.length || 1}
          onAspectRatioChange={(nextRatio) => {
            const nextNotes = {
              ...(s.production_notes || {}),
              infographic_aspect_ratio: nextRatio,
            };
            updateAsset('socials', sIdx, 'production_notes', nextNotes);
            onPersistSocial?.({ production_notes: nextNotes });
          }}
          onBrandChange={(nextBrand) => {
            const nextNotes = {
              ...(s.production_notes || {}),
              infographic_brand: nextBrand,
              infographic_style_id: nextBrand.visualStyleId || lockedCampaignStyleId || 'editorial',
              infographic_brand_name: nextBrand.brandName,
            };
            updateAsset('socials', sIdx, 'production_notes', nextNotes);
            onPersistSocial?.({ production_notes: nextNotes });
          }}
          onSharedVisualChange={(visualPatch) => {
            const nextNotes = {
              ...(s.production_notes || {}),
              ...(visualPatch.backgroundImageUrl !== undefined
                ? { shared_background_image_url: visualPatch.backgroundImageUrl }
                : {}),
              ...(visualPatch.backgroundOverlayOpacity !== undefined
                ? { shared_background_overlay: visualPatch.backgroundOverlayOpacity }
                : {}),
              ...(visualPatch.imageStyle !== undefined
                ? { shared_image_style: visualPatch.imageStyle }
                : {}),
              ...(visualPatch.showLogo !== undefined
                ? { shared_show_logo: visualPatch.showLogo }
                : {}),
            };
            const syncedItems = rebalanceInfographicItems(items, visualPatch);
            updateAsset('socials', sIdx, 'production_notes', nextNotes);
            updateAsset('socials', sIdx, 'slides', syncedItems);
            onPersistSocial?.({
              production_notes: nextNotes,
              slides: syncedItems,
              scenes: syncedItems,
            });
          }}
        />
      )}

      <div className="flex items-center justify-between gap-4 mb-2">
        <p className="text-[10px] text-muted-foreground font-medium leading-relaxed max-w-md italic">
          {isInfographicEngine
            ? '* Secuencia continua: Escena 1 abre el gancho, escenas intermedias desarrollan valor/datos/tabla y la última cierra con CTA.'
            : '* Cada placa visual representa un segmento de tu video o carrusel.'}
        </p>
      </div>

      <div className="grid gap-12">
        {items.map((sl: any, i: number) => {
          const isInfographicScene =
            isInfographicEngine || sl.sceneType === 'infographic' || Boolean(sl.infographicSpec);
          const effectiveRole = sequenceRoles[i] || 'standalone';
          const currentInfographicSpec = {
            ...(sl.infographicSpec ||
              createDefaultInfographicSpec(s.production_notes?.infographic_archetype || 'hero_spotlight', {
                hook: sl.text || s.hook || 'Construí tu sistema paso a paso',
                heroImageUrl: sl.imageUrl || course?.imageUrl || course?.heroImage || '',
                durationSec: Math.max(3, Math.min(12, Number(sl.duration) || 6)),
              })),
            ...(isInfographicEngine
              ? {
                  sceneRole: effectiveRole,
                  sceneIndex: items.length > 1 ? i + 1 : undefined,
                  sceneTotal: items.length > 1 ? items.length : undefined,
                  backgroundImageUrl: sharedBgUrl,
                  backgroundOverlayOpacity: sharedOverlayOpacity,
                  imageStyle: sharedImageStyle,
                  showLogo: sharedShowLogo,
                }
              : {}),
          };
          const siblingStoryContext =
            items.length > 1
              ? items
                  .map((other: any, otherIdx: number) => {
                    if (otherIdx === i) return null;
                    const r = sequenceRoles[otherIdx] || 'body';
                    const h = other?.infographicSpec?.hook || other?.text || '';
                    return h ? `Escena ${otherIdx + 1}/${items.length} (${r}): "${h}"` : null;
                  })
                  .filter(Boolean)
                  .join('\n')
              : undefined;

          return (
          <div key={i} className="group relative grid md:grid-cols-12 gap-8 items-start animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* 1. SECCIÓN VISUAL (PANTALLA) */}
            <div className={isInfographicScene ? 'md:col-span-12 space-y-3' : 'md:col-span-4 space-y-3'}>
              <div className="flex items-center justify-between px-1">
                <Label className="text-xs font-black uppercase text-foreground tracking-wider flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-muted/40 flex items-center justify-center text-[10px] text-muted-foreground">{i + 1}</span>
                  {isInfographicScene ? 'Escena Infográfica HTML' : isAiEngine ? 'Ref. Visual' : 'Escena Visual'}
                </Label>
                <div className="flex items-center gap-3">
                  {!isAiEngine && !isInfographicEngine && (
                    <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          const newItems = [...items];
                          newItems[i] = { ...newItems[i], sceneType: 'image', infographicSpec: undefined };
                          updateAsset('socials', sIdx, 'slides', newItems);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                          !isInfographicScene ? 'bg-card text-foreground border border-border' : 'text-muted-foreground'
                        }`}
                      >
                        Imagen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const newItems = [...items];
                          newItems[i] = {
                            ...newItems[i],
                            sceneType: 'infographic',
                            infographicSpec: currentInfographicSpec,
                            duration: currentInfographicSpec.durationSec,
                          };
                          updateAsset('socials', sIdx, 'slides', newItems);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                          isInfographicScene ? 'bg-primary text-white' : 'text-muted-foreground'
                        }`}
                      >
                        Infografía HTML
                      </button>
                    </div>
                  )}
                  {isAiEngine && (
                    <div className="flex items-center gap-2 bg-muted/30 px-2 py-1 rounded-lg border border-border">
                      <Label htmlFor={`use-visual-${i}`} className="text-[9px] font-bold text-muted-foreground cursor-pointer">
                        {sl.use_visual_reference !== false ? 'Usar Referencia' : 'Solo Texto'}
                      </Label>
                      <Switch 
                        id={`use-visual-${i}`}
                        checked={sl.use_visual_reference !== false} 
                        onCheckedChange={(checked) => {
                          const newItems = [...items];
                          newItems[i] = { 
                            ...newItems[i], 
                            use_visual_reference: checked,
                            ...(checked ? {} : { imageUrl: '' })
                          };
                          updateAsset('socials', sIdx, 'slides', newItems);
                        }} 
                      />
                    </div>
                  )}
                  {items.length > 1 && (
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-6 w-6 text-muted-foreground hover:text-danger hover:bg-danger/10 rounded-full transition-colors"
                      onClick={() => {
                        const rawRemaining = [...items];
                        rawRemaining.splice(i, 1);
                        const nextSlides = isInfographicEngine
                          ? rebalanceInfographicItems(rawRemaining)
                          : rawRemaining;
                        updateAsset('socials', sIdx, 'slides', nextSlides);
                        onPersistSocial?.({ slides: nextSlides, scenes: nextSlides });
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
              
              {isInfographicScene ? (
                <InfographicSceneEditor
                  spec={currentInfographicSpec}
                  brand={infographicBrand}
                  aspectRatio={infographicAspect}
                  courseId={selectedCourseId || 'draft'}
                  courseTitle={courseTitle}
                  funnelPhase={s.phase || s.marketingName}
                  language={s.language || s.production_notes?.language || 'es-AR'}
                  landingUrl={landingUrl}
                  landingContext={[course?.title, course?.subtitle, course?.description].filter(Boolean).join(' — ')}
                  targetAudience={course?.targetAudience}
                  mentorUrl={mentorUrl}
                  usePieceLevelStyle={isInfographicEngine}
                  sceneRole={effectiveRole}
                  sceneIndex={i + 1}
                  sceneTotal={items.length}
                  storyContext={siblingStoryContext}
                  onRegeneratePiece={
                    isInfographicEngine
                      ? (archetype: InfographicArchetype) =>
                          onGenerateBreakdown(s, sIdx, 'socials', -1, {
                            sceneIndex: i + 1,
                            archetype,
                          })
                      : undefined
                  }
                  isPieceGenerating={isInfographicEngine && isGeneratingThis}
                  lockedCampaignStyleId={lockedCampaignStyleId}
                  onPieceCopyGenerated={({ hook, caption }) => {
                    if (hook) updateAsset('socials', sIdx, 'hook', hook);
                    if (caption) updateAsset('socials', sIdx, 'caption', caption);
                    onPersistSocial?.({
                      ...(hook ? { hook } : {}),
                      ...(caption ? { caption } : {}),
                    });
                  }}
                  onBrandChange={(nextBrand) => {
                    const nextNotes = {
                      ...(s.production_notes || {}),
                      infographic_brand: nextBrand,
                      infographic_style_id: nextBrand.visualStyleId || lockedCampaignStyleId || 'editorial',
                      infographic_brand_name: nextBrand.brandName,
                    };
                    updateAsset('socials', sIdx, 'production_notes', nextNotes);
                    onPersistSocial?.({ production_notes: nextNotes });
                  }}
                  onChange={(nextSpec) => {
                    const newItems = [...items];
                    newItems[i] = {
                      ...newItems[i],
                      sceneType: 'infographic',
                      infographicSpec: nextSpec,
                      title: nextSpec.hook,
                      text: nextSpec.hook,
                      duration: nextSpec.durationSec,
                    };
                    updateAsset('socials', sIdx, 'slides', newItems);
                  }}
                />
              ) : sl.use_visual_reference !== false ? (
                <div className="relative">
                  {!(sl.voiceover?.trim() || sl.text?.trim() || s.caption?.trim()) && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-background/80 backdrop-blur-sm rounded-xl px-4 text-center border-2 border-border">
                      <ImageOff className="h-6 w-6 mb-2 opacity-50" />
                      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Deshabilitado</p>
                      <p className="text-[9px] mt-1 font-medium text-muted-foreground">Genera el guion o escribe un texto primero para poder buscar referencias.</p>
                    </div>
                  )}
                  <div className={`rounded-xl bg-muted/40 border-2 border-border transition-all duration-500 ${!(sl.voiceover?.trim() || sl.text?.trim() || s.caption?.trim()) ? 'opacity-50 pointer-events-none' : ''}`}>
                    <ImageEditor 
                      url={sl.imageUrl}
                      onUpdate={(val) => {
                        const newItems = [...items];
                        newItems[i] = { ...newItems[i], imageUrl: val };
                        updateAsset('socials', sIdx, 'slides', newItems);
                      }}
                      label={`Visual ${i + 1}`}
                      channel="social"
                      courseId={selectedCourseId || 'draft'}
                      courseTitle={courseTitle}
                      keywords={sl.voiceover || sl.text}
                      description={sl.text}
                      aiPromptHint={`Imagen para un video del curso "${courseTitle || ''}". La escena trata sobre: ${sl.voiceover || sl.text || 'contenido educativo'}`}
                      adnId={s.adnId || s.production_notes?.adnId}
                      allowPromptEdit={true}
                      promptValue={sl.imagePrompt || ''}
                      onPromptChange={(p) => {
                        const newItems = [...items];
                        newItems[i] = { ...newItems[i], imagePrompt: p };
                        updateAsset('socials', sIdx, 'slides', newItems);
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-muted/10 border-2 border-dashed border-border transition-all duration-500 h-[180px] flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <div className="w-10 h-10 rounded-full bg-muted/30 flex items-center justify-center">
                    <ImageOff className="h-5 w-5 opacity-50" />
                  </div>
                  <div className="text-center px-4">
                    <p className="text-xs font-bold">Sin Referencia Visual</p>
                    <p className="text-[10px] mt-1 opacity-70">La IA generará la escena libremente basándose en los parámetros de cámara y acción.</p>
                  </div>
                </div>
              )}
            </div>

            {/* 2. SECCIÓN NARRATIVA (GUION) */}
            {!isInfographicScene && (
            <div className="md:col-span-8 space-y-4 pt-2">
              <div className={`grid ${s.type === 'carousel' ? 'md:grid-cols-2' : 'grid-cols-1'} gap-4`}>
                {/* Mostrar Voiceover Individual en todos los formatos para Narrativa Dual */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase text-primary flex items-center gap-2 mb-1">
                    <Mic2 className="h-3 w-3" /> Guion Narrativo (Voz)
                  </Label>
                  <Textarea 
                    value={sl.voiceover || (i === 0 && !sl.voiceover ? (s.production_notes?.voiceover || s.voiceover || '') : '')}
                    onChange={(e) => {
                      const newItems = [...items];
                      newItems[i] = { ...newItems[i], voiceover: e.target.value };
                      updateAsset('socials', sIdx, 'slides', newItems);
                    }}
                    placeholder="Escribe lo que la voz debe decir en esta escena..."
                    className="bg-white border border-border text-foreground placeholder:text-muted-foreground/40 min-h-[100px] text-sm font-medium focus-visible:ring-1 focus-visible:ring-primary/50 rounded-2xl p-4"
                  />
                  {i === 0 && !sl.voiceover && (s.production_notes?.voiceover || s.voiceover) && (
                    <p className="text-[9px] text-warn/80 italic font-medium">
                      * Usando guion maestro como base.
                    </p>
                  )}
                  <SceneVoiceRecorder
                    courseId={selectedCourseId || 'draft'}
                    socialIndex={sIdx}
                    sceneIndex={i}
                    voiceAudioUrl={sl.voiceAudioUrl}
                    onRecorded={({ url, durationSec }) => {
                      const newItems = [...items];
                      newItems[i] = {
                        ...newItems[i],
                        voiceAudioUrl: url,
                        voiceDuration: durationSec,
                        duration: Math.max(2.5, Number((durationSec + 0.6).toFixed(1))),
                      };
                      updateAsset('socials', sIdx, 'slides', newItems);
                    }}
                    onClear={() => {
                      const newItems = [...items];
                      newItems[i] = {
                        ...newItems[i],
                        voiceAudioUrl: undefined,
                        voiceDuration: undefined,
                      };
                      updateAsset('socials', sIdx, 'slides', newItems);
                    }}
                  />
                </div>

                  <div className="grid grid-cols-1 gap-4">
                    {isAiEngine ? (
                      <div className="space-y-4 bg-primary/5 p-4 rounded-2xl border border-primary/20">
                        <Label className="text-[10px] font-black uppercase text-primary flex items-center gap-2 mb-2">
                          <Sparkles className="h-3 w-3" /> Parámetros de Cámara y Acción (IA)
                        </Label>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <Label className="text-[9px] font-bold text-muted-foreground uppercase">Sujeto / Acción</Label>
                            <Input value={sl.subject_action || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], subject_action: e.target.value }; updateAsset('socials', sIdx, 'slides', n); }} placeholder="Ej: Mentor explicando a cámara..." className="text-xs font-medium h-9 bg-white" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[9px] font-bold text-muted-foreground uppercase">Encuadre</Label>
                            <Input value={sl.framing || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], framing: e.target.value }; updateAsset('socials', sIdx, 'slides', n); }} placeholder="Ej: close-up, medium shot..." className="text-xs font-medium h-9 bg-white" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[9px] font-bold text-muted-foreground uppercase">Mov. Cámara</Label>
                            <Input value={sl.camera_movement || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], camera_movement: e.target.value }; updateAsset('socials', sIdx, 'slides', n); }} placeholder="Ej: slow push-in, static..." className="text-xs font-medium h-9 bg-white" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[9px] font-bold text-muted-foreground uppercase">Iluminación / Entorno</Label>
                            <Input value={sl.lighting || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], lighting: e.target.value }; updateAsset('socials', sIdx, 'slides', n); }} placeholder="Ej: luz cálida cinemática..." className="text-xs font-medium h-9 bg-white" />
                          </div>
                        </div>
                        <div className="space-y-2 mt-4 pt-4 border-t border-primary/10">
                          <Label className="text-[9px] font-bold text-muted-foreground uppercase">Texto Superpuesto en Video (Opcional)</Label>
                          <Input value={sl.text || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], text: e.target.value }; updateAsset('socials', sIdx, 'slides', n); }} placeholder="Ej: 3 CLAVES PARA EMPEZAR..." className="text-xs font-bold uppercase h-9 bg-white" />
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          {(() => {
                            const curDuration = parseFloat(sl.duration) || 4.5;
                            const titleParts = (sl.text || '').split(/\r?\n|\\n|\|/).map((p: string) => p.trim()).filter(Boolean);
                            const titleWords = (sl.text || '').trim().split(/\s+/).filter(Boolean);
                            const titleRounds = titleParts.length >= 2 ? titleParts.length : (titleWords.length > 5 && curDuration >= 2.8 ? 2 : 1);

                            return (
                              <div className="flex items-center justify-between">
                                <Label className="text-[10px] font-black uppercase text-primary flex items-center gap-2 mb-1">
                                  <Volume2 className="h-3 w-3" /> Texto de Impacto (Pantalla)
                                </Label>
                                <div className="flex items-center gap-2">
                                  <Badge variant="outline" className="text-[9px] font-bold text-muted-foreground">
                                    {titleRounds} {titleRounds === 1 ? 'ronda' : 'rondas'} ({curDuration}s)
                                  </Badge>
                                  <span className="text-[9px] text-muted-foreground font-medium hidden sm:inline-block">
                                    Usa <strong>*palabra*</strong> para resaltar o <strong>|</strong> para rotar
                                  </span>
                                </div>
                              </div>
                            );
                          })()}
                          <Textarea 
                            value={sl.text || ''}
                            onChange={(e) => {
                              const newItems = [...items];
                              newItems[i] = { ...newItems[i], text: e.target.value };
                              updateAsset('socials', sIdx, 'slides', newItems);
                            }}
                            placeholder="Frase de impacto... Ej: ¿NEGOCIO *FRENADO*? o Frase 1 | *FRASE 2*"
                            className="bg-white border border-border text-foreground placeholder:text-muted-foreground/40 min-h-[60px] text-sm font-black focus-visible:ring-1 focus-visible:ring-primary/50 rounded-2xl p-4"
                          />
                        </div>
                        <div className="space-y-2">
                          {(() => {
                            const curDuration = parseFloat(sl.duration) || 4.5;
                            const subParts = (sl.subtitle || '').split(/\r?\n|\\n|\|/).map((p: string) => p.trim()).filter(Boolean);
                            const titleParts = (sl.text || '').split(/\r?\n|\\n|\|/).map((p: string) => p.trim()).filter(Boolean);
                            const titleWords = (sl.text || '').trim().split(/\s+/).filter(Boolean);
                            const titleRounds = titleParts.length >= 2 ? titleParts.length : (titleWords.length > 5 && curDuration >= 2.8 ? 2 : 1);
                            const subRounds = subParts.length >= 2 ? subParts.length : (titleRounds > 1 && (sl.subtitle || '').trim().split(/\s+/).length >= 6 ? 2 : 1);
                            const canAutoSplit = subParts.length <= 1 && (sl.subtitle || '').trim().split(/\s+/).length >= 6 && curDuration >= 3.0;

                            return (
                              <div className="flex items-center justify-between">
                                <Label className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-2 mb-1 opacity-80">
                                  <Sparkles className="h-3 w-3 text-primary" /> Subtítulo Dinámico
                                </Label>
                                <div className="flex items-center gap-2">
                                  <Badge variant="outline" className="text-[9px] font-bold text-muted-foreground">
                                    {subRounds} {subRounds === 1 ? 'ronda' : 'rondas'} ({curDuration}s)
                                  </Badge>
                                  {canAutoSplit && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const words = (sl.subtitle || '').trim().split(/\s+/);
                                        const mid = Math.ceil(words.length / 2);
                                        const newSub = `${words.slice(0, mid).join(' ')} | ${words.slice(mid).join(' ')}`;
                                        const newItems = [...items];
                                        newItems[i] = { ...newItems[i], subtitle: newSub };
                                        updateAsset('socials', sIdx, 'slides', newItems);
                                      }}
                                      className="text-[9px] font-bold text-primary hover:underline cursor-pointer"
                                    >
                                      Dividir con | en 2 rondas
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                          <Textarea 
                            value={sl.subtitle || ''}
                            onChange={(e) => {
                              const newItems = [...items];
                              newItems[i] = { ...newItems[i], subtitle: e.target.value };
                              updateAsset('socials', sIdx, 'slides', newItems);
                            }}
                            placeholder="Subtítulo dinámico... Usa '|' o salto de línea para rotar (ej: Frase 1 | Frase 2)"
                            className="bg-white border border-border text-foreground placeholder:text-muted-foreground/40 min-h-[50px] text-xs font-medium focus-visible:ring-1 focus-visible:ring-muted-foreground/50 p-3 rounded-xl"
                          />
                        </div>
                      </>
                    )}
                  </div>
              </div>

               {/* Ajustes tácticos rápidos con alerta de sincronía de voz */}
               {(() => {
                 const voiceText = (sl.voiceover || '').trim();
                 const wordCount = voiceText ? voiceText.split(/\s+/).length : 0;
                 const curDuration = parseFloat(sl.duration) || 4.5;
                  // Cadencia natural: 2.2 palabras por segundo
                  // Ventana dinámica automática: [3.5s, 5.5s]. Si la locución requiere entre 5.5s y 6.5s, se comprime en 5.5s.
                  let optimalDuration = curDuration;
                  if (wordCount > 0) {
                    const rawSeconds = wordCount / 2.2;
                    if (rawSeconds <= 3.5) {
                      optimalDuration = 3.5;
                    } else if (rawSeconds <= 6.5) {
                      optimalDuration = Math.min(5.5, Math.round(rawSeconds * 10) / 10);
                    } else {
                      optimalDuration = Math.round(rawSeconds * 10) / 10;
                    }
                  }
                  const theoreticalSeconds = wordCount > 0 ? (wordCount / 2.2) : 0;
                  const isTooFast = theoreticalSeconds > 6.5 && curDuration < 5.5 && wordCount >= 16;
                  const isTooSlow = curDuration > 6.0 && wordCount > 0 && (wordCount / curDuration) < 1.0;

                 return (
                   <div className="flex flex-col gap-3 px-6 py-4 bg-muted/40 rounded-[1.5rem] border border-border mt-auto">
                     <div className="flex flex-wrap items-center justify-between gap-4">
                       <div className="flex items-center gap-3">
                         <div className="flex flex-col gap-1.5">
                            <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest">Duración (seg)</span>
                            <Input 
                               type="number"
                               step="0.1"
                               value={sl.duration || 4.5}
                               onChange={(e) => {
                                  const newItems = [...items];
                                  newItems[i] = { ...newItems[i], duration: e.target.value };
                                  updateAsset('socials', sIdx, 'slides', newItems);
                               }}
                               className="w-20 h-8 bg-white text-xs font-black border-border text-foreground rounded-xl shadow-lg"
                            />
                         </div>
                         {wordCount > 0 && Math.abs(curDuration - optimalDuration) >= 1.2 && (
                           <button
                             type="button"
                             onClick={() => {
                               const newItems = [...items];
                               newItems[i] = { ...newItems[i], duration: optimalDuration };
                               updateAsset('socials', sIdx, 'slides', newItems);
                             }}
                             className="text-[9px] font-bold text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 px-2.5 py-1.5 rounded-lg transition-colors mt-4 self-end"
                             title="Ajustar duración a la cadencia natural del guion"
                           >
                             Sincronizar ({optimalDuration}s)
                           </button>
                         )}
                       </div>

                       <div className="flex flex-col gap-1.5 flex-1 max-w-[200px]">
                          <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest">Marca de Agua / Crédito</span>
                          <Input 
                             value={sl.watermark || ''}
                             onChange={(e) => {
                                const newItems = [...items];
                                newItems[i] = { ...newItems[i], watermark: e.target.value };
                                updateAsset('socials', sIdx, 'slides', newItems);
                             }}
                             placeholder="@cuenta"
                             className="h-8 bg-white text-xs font-bold border-border text-success rounded-xl px-3 shadow-lg"
                          />
                       </div>

                       <div className="flex flex-col gap-1.5">
                          <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest">Segmento</span>
                          <Badge variant="secondary" className="text-[9px] h-8 px-4 bg-primary/10 border border-primary/20 text-primary font-bold uppercase">
                            {sl.segment || 'VALOR'}
                          </Badge>
                       </div>
                     </div>

                     {/* Alerta contextual de desfase de locución */}
                     {isTooFast && (
                       <div className="text-[9px] font-medium text-warn flex items-center gap-1.5 bg-warn/10 border border-warn/20 px-3 py-1.5 rounded-lg">
                         <span>Atencion: Guion extenso ({wordCount} palabras). Para mantener el dinamismo se recomienda acotar el texto o extender la escena a {optimalDuration}s.</span>
                       </div>
                     )}
                     {isTooSlow && (
                       <div className="text-[9px] font-medium text-muted-foreground flex items-center gap-1.5 bg-muted/60 border border-border px-3 py-1.5 rounded-lg">
                         <span>ℹ️ Escena prolongada ({curDuration}s) para solo {wordCount} palabras. Recomendado: {optimalDuration}s para mayor dinamismo.</span>
                       </div>
                     )}
                   </div>
                 );
               })()}
            </div>
            )}

            {/* Decoración lateral de línea de tiempo */}
            {i < items.length - 1 && (
              <div className="hidden md:block absolute left-[16.6%] bottom-[-48px] w-0.5 h-12 bg-gradient-to-b from-muted to-transparent" />
            )}
          </div>
          );
        })}
      </div>

      {(!isInfographicEngine || items.length < 5) && (
        <Button 
          variant="outline" 
          className="w-full h-12 rounded-xl border-dashed border-2 text-muted-foreground hover:text-foreground font-bold text-xs" 
          onClick={() => {
            let nextSlide: any;
            if (isInfographicEngine) {
              const used = new Set(items.map((it: any) => it?.infographicSpec?.archetype).filter(Boolean));
              const nextArch =
                CAMPAIGN_FIVE_VARIANTS.find((v) => !used.has(v)) ||
                CAMPAIGN_FIVE_VARIANTS[items.length % CAMPAIGN_FIVE_VARIANTS.length];
              const newSpec = createDefaultInfographicSpec(nextArch, {
                heroImageUrl: course?.imageUrl || course?.heroImage || '',
                backgroundImageUrl: sharedBgUrl,
                backgroundOverlayOpacity: sharedOverlayOpacity,
                imageStyle: sharedImageStyle,
                showLogo: sharedShowLogo,
              });
              nextSlide = {
                segment: 'VALOR',
                sceneType: 'infographic',
                infographicSpec: newSpec,
                title: newSpec.hook,
                text: newSpec.hook,
                subtitle: '',
                watermark: '',
                voiceover: '',
                duration: newSpec.durationSec,
                imageUrl: '',
              };
            } else {
              nextSlide = {
                segment: items.length === 0 ? 'GANCHO' : 'VALOR',
                title: '',
                text: '',
                subtitle: '',
                voiceover: '',
                duration: 4.5,
                imageUrl: '',
              };
            }
            const nextItems = isInfographicEngine
              ? rebalanceInfographicItems([...items, nextSlide])
              : [...items, nextSlide];
            updateAsset('socials', sIdx, 'slides', nextItems);
            onPersistSocial?.({ slides: nextItems, scenes: nextItems, isGenerated: true });
          }}
        >
          {isInfographicEngine
            ? `+ Agregar Escena Infográfica al Reel (${items.length}/5)`
            : '+ Agregar Placa Visual'}
        </Button>
      )}
    </div>
  );
}
