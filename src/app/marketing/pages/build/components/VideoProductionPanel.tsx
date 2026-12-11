'use client';

import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';import { Button } from '@/components/ui/button';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Clapperboard, Sparkles, Wand2, Plus, GripVertical, Settings2, Image as ImageIcon, Volume2, Mic2, 
  Trash2, Copy, MonitorPlay, AlertTriangle, ExternalLink, Download, FileAudio, FileDown,
  Captions, User2, Loader2, PlayCircle, FileText
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AudioUploader } from './AudioUploader';
import { VideoPromptModal, EDITOR_NAMES } from './VideoPromptModal';
import { getSystemVideoPalettes, getAllVideoBrandPalettes, resolveVideoBrandPalette } from '@/lib/video/brand-palettes';
import { DesktopRenderBanner } from '@/components/marketing/DesktopRenderBanner';
import {
  getDesktopDownloadUrl,
  isFastoriaDesktopAvailable,
  pieceContainsInfographic,
} from '@/lib/desktop/desktop-bridge';
import { resolveEffectiveVoiceForPiece } from '@/lib/languages';

interface VideoProductionPanelProps {
  asset: any;
  sIdx: number;
  pageId: string;
  isRenderingVideo: string | null;
  renderedVideos: Record<number, string | null>;
  updateAsset: (channel: 'landings' | 'emails' | 'socials' | 'ads', variantIdx: number, field: string, value: any, subIndex?: number) => void;
  onGenerateVideo: (s: any, sIdx: number) => void;
  onGenerateVideoIA: (s: any, sIdx: number) => void;
  onGenerateLongVideo?: (s: any, sIdx: number) => void;
  onGeneratePrompt?: (s: any, sIdx: number) => void;
  onDeleteVideo: (sIdx: number) => void;
  googleToken?: string | null;
  onRefreshGoogleToken?: () => Promise<string | null>;
  adns?: Record<string, any>;
  jobProgress?: { progress: number; stage: string } | null;
  profile?: any;
  onSave?: (newAssets?: any, silent?: boolean) => void;
  allAssets?: any;
}

/**
 * Componente modular para el manejo de la producción de video:
 * Guion Maestro, Locutor IA y controles de Renderizado.
 */
export function VideoProductionPanel({
  asset: s,
  sIdx,
  pageId,
  isRenderingVideo,
  renderedVideos,
  updateAsset,
  onGenerateVideo,
  onGenerateVideoIA,
  onGenerateLongVideo,
  onGeneratePrompt,
  onDeleteVideo,
  googleToken,
  onRefreshGoogleToken,
  adns = {},
  jobProgress,
  profile,
  onSave,
  allAssets
}: VideoProductionPanelProps) {
  
  const [showConfirm, setShowConfirm] = useState(false);
  const [promptModalOpen, setPromptModalOpen] = useState(false);
  const isCurrentlyRendering = isRenderingVideo === `${sIdx}`;
  const videoUrl = renderedVideos[sIdx] || s.production_notes?.video_url;
  const videoEngine = s.production_notes?.video_engine || 'ffmpeg';
  const exportEngine = s.production_notes?.export_engine || 'seedance';
  const hasPrompt = !!s.production_notes?.video_prompt;
  const hasInfographic = pieceContainsInfographic(s);
  const isDesktopApp = isFastoriaDesktopAvailable();
  const activeAdnId = s.production_notes?.adnId || s.adnId || '01_CINEMA';
  const activeAdn = adns[activeAdnId];
  const inheritedAdnMusicUrl =
    activeAdn?.background_music_url || activeAdn?.default_blueprint?.background_music_url || '';
  const effectiveAudioUrl = s.production_notes?.audio_url || inheritedAdnMusicUrl;
  const isUsingAdnDefaultMusic = !s.production_notes?.audio_url && Boolean(inheritedAdnMusicUrl);

  const pieceLanguage =
    s.language ||
    s.production_notes?.language ||
    allAssets?.language ||
    'es-AR';
  const effectiveVoiceForPiece = resolveEffectiveVoiceForPiece(
    s.production_notes?.voice_id,
    pieceLanguage,
    sIdx,
    Boolean(s.production_notes?.voice_manual),
  );

  const normalizeVoiceSelectValue = (rawVoice?: string): string => {
    const v = (rawVoice || '').toLowerCase();
    if (!v) return 'tomas';
    if (v.includes('tomas')) return 'tomas';
    if (v.includes('elena')) return 'elena';
    if (v.includes('jorge')) return 'jorge';
    if (v.includes('dalia')) return 'dalia';
    if (v.includes('gonzalo')) return 'gonzalo';
    if (v.includes('salome')) return 'salome';
    if (v.includes('alvaro') || v === 'mateo') return 'alvaro';
    if (v.includes('elvira') || v === 'sofia') return 'elvira';
    if (v.includes('ximena')) return 'ximena';
    if (v.includes('paloma')) return 'paloma';
    if (v.includes('alonso')) return 'alonso';
    if (v.includes('guy')) return 'guy';
    if (v.includes('jenny')) return 'jenny';
    return rawVoice || 'tomas';
  };

  // Handler robusto para descarga con refresco de token
  const handleDownload = async (id: string, fileName: string, specificUrl?: string) => {
    try {
      let finalId = id;
      const targetUrl = specificUrl || videoUrl;

      // Manejar enlace directo si aún está en storage temporal o explícitamente se pide
      if (finalId === 'firebase_storage' || (targetUrl && targetUrl.startsWith('http') && !targetUrl.includes('drive.google.com') && (!finalId || finalId === 'null'))) {
         if (!targetUrl) {
            alert("El enlace del video no está disponible.");
            return;
         }
         window.open(targetUrl, '_blank');
         return;
      }

      // Si el ID viene vacío, intentar extraerlo de la URL del video como emergencia
      if (!finalId && targetUrl) {
        const driveIdMatch = targetUrl.match(/\/d\/([^/?#]+)/) || targetUrl.match(/[?&]id=([^&#]+)/);
        if (driveIdMatch?.[1]) finalId = driveIdMatch[1];
      }

      if (!finalId) {
        alert("El ID del video aún no se ha registrado. Por favor, espera un segundo a que se guarde o regenera el video.");
        return;
      }

      const freshToken = onRefreshGoogleToken ? await onRefreshGoogleToken() : (googleToken || localStorage.getItem('evo_google_token'));
      if (!freshToken || freshToken === 'null') {
        alert("No se pudo obtener el acceso a Google Drive. Por favor, intenta de nuevo.");
        return;
      }

      const proxyUrl = new URL(
        `/api/video/download?id=${encodeURIComponent(finalId)}&name=${encodeURIComponent(fileName)}&token=${encodeURIComponent(freshToken)}`,
        window.location.origin,
      ).toString();
      window.open(proxyUrl, '_blank');
    } catch (err: any) {
      alert("Error de autenticación: " + err.message);
    }
  };

  // Detectar si es un archivo ZIP
  const isZip = videoUrl?.toLowerCase().includes('.zip');

  return (
    <div className="p-6 rounded-xl border border-dashed space-y-6 bg-card overflow-x-auto" style={{ borderColor: isCurrentlyRendering ? '#760464' : '#d9d9d9' }}>

      {/* Configuración Global de Video */}
      <div className="flex items-center gap-4 mb-2">
        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center border border-primary/20">
          <Clapperboard className="h-5 w-5" />
        </div>
        <div>
          <h4 className="text-sm font-black text-foreground uppercase tracking-tighter">
            {videoEngine === 'infographic' ? 'Motor de Infografía Animada' : 'Motor de Producción de Video'}
          </h4>
          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
            {videoEngine === 'infographic'
              ? 'Estilo Visual + Brand DTCG · Exportación MP4 local'
              : 'Configura el ADN y la Post-Producción'}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Select
            value={videoEngine}
            onValueChange={(val) => {
              updateAsset('socials', sIdx, 'production_notes', {
                ...(s.production_notes || {}),
                video_engine: val
              });
              if (onSave && allAssets?.socials) {
                const updatedSocials = [...allAssets.socials];
                updatedSocials[sIdx] = {
                  ...updatedSocials[sIdx],
                  production_notes: {
                    ...(updatedSocials[sIdx]?.production_notes || {}),
                    video_engine: val
                  }
                };
                onSave({ ...allAssets, socials: updatedSocials }, true);
              }
            }}
          >
            <SelectTrigger className="h-9 bg-white border-2 border-primary text-[9px] font-black uppercase text-primary px-3 shadow-lg">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white border-border text-foreground">
              <SelectItem value="ffmpeg" className="text-[10px] font-bold uppercase">FFmpeg (Motor Propio)</SelectItem>
              <SelectItem value="infographic" className="text-[10px] font-bold uppercase">Infografía Animada (Desktop)</SelectItem>
              <SelectItem value="long" className="text-[10px] font-bold uppercase">Seedance (AI Video)</SelectItem>
              <SelectItem value="prompt" className="text-[10px] font-bold uppercase">Solo Prompt (Externos)</SelectItem>
            </SelectContent>
          </Select>
          {videoEngine !== 'infographic' && (
          <Select
            value={s.production_notes?.adnId || s.adnId || '01_CINEMA'}
            onValueChange={(val) => {
              updateAsset('socials', sIdx, 'adnId', val);
              updateAsset('socials', sIdx, 'production_notes', {
                ...(s.production_notes || {}),
                adnId: val
              });
              if (onSave && allAssets?.socials) {
                const updatedSocials = [...allAssets.socials];
                updatedSocials[sIdx] = {
                  ...updatedSocials[sIdx],
                  adnId: val,
                  production_notes: {
                    ...(updatedSocials[sIdx]?.production_notes || {}),
                    adnId: val
                  }
                };
                onSave({ ...allAssets, socials: updatedSocials }, true);
              }
            }}
          >
            <SelectTrigger className="h-9 bg-primary border-2 border-primary text-[9px] font-black uppercase text-white px-4 shadow-lg">
              <SelectValue placeholder="ADN" />
            </SelectTrigger>
            <SelectContent className="bg-white border-border text-foreground">
              {Object.values(adns).map((adn: any) => (
                <SelectItem key={adn.id} value={adn.id} className="text-[10px] uppercase font-bold">
                  {adn.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          )}

          {videoEngine !== 'infographic' && (
          <Select
            value={s.production_notes?.brandPaletteId || 'adn'}
            onValueChange={(val) => {
              const palette = resolveVideoBrandPalette(val, null, profile);
              const brandColors = palette ? {
                name: palette.name,
                primary: palette.primary,
                secondary: palette.secondary,
                accent: palette.accent,
                outline: palette.outline
              } : null;
              updateAsset('socials', sIdx, 'production_notes', {
                ...(s.production_notes || {}),
                brandPaletteId: val,
                brandColors
              });
              if (onSave && allAssets?.socials) {
                const updatedSocials = [...allAssets.socials];
                updatedSocials[sIdx] = {
                  ...updatedSocials[sIdx],
                  production_notes: {
                    ...(updatedSocials[sIdx]?.production_notes || {}),
                    brandPaletteId: val,
                    brandColors
                  }
                };
                onSave({ ...allAssets, socials: updatedSocials }, true);
              }
            }}
          >
            <SelectTrigger className="h-9 bg-white border-2 border-border text-[9px] font-black uppercase text-foreground px-3 shadow-sm">
              <SelectValue placeholder="Paleta" />
            </SelectTrigger>
            <SelectContent className="bg-white border-border text-foreground max-h-72">
              {getAllVideoBrandPalettes(profile).map((palette) => (
                <SelectItem key={palette.id} value={palette.id} className="text-[10px] uppercase font-bold">
                  <div className="flex items-center gap-2">
                    {palette.primary ? (
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                        style={{ backgroundColor: palette.primary }}
                      />
                    ) : (
                      <Clapperboard className="w-2.5 h-2.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{palette.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          )}
        </div>
      </div>

      {/* Estado de Render Local (Fastoria Studio Desktop) vs Nube */}
      {(videoEngine === 'ffmpeg' || videoEngine === 'infographic' || hasInfographic) && (
        <DesktopRenderBanner hasInfographic={hasInfographic} />
      )}

      {/* Banner según motor elegido */}
      {videoEngine !== 'ffmpeg' && videoEngine !== 'long' && videoEngine !== 'infographic' && (
        <div className="flex items-start gap-3 p-4 rounded-2xl border border-primary/30 bg-primary/5">
          <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-[10px] font-black uppercase text-primary tracking-widest">
              {videoEngine === 'omni' ? 'Modo Omni (Gemini)' : 'Modo Prompt para Editores Externos'}
            </p>
            <p className="text-[9px] font-medium text-muted-foreground leading-relaxed">
              {videoEngine === 'omni'
                ? 'Genera el clip directamente con IA a partir del guion afinado por ADN. No se usa música MP3 ni calidad de audio manual: lo resuelve la IA.'
                : 'Escribe el prompt específico del editor (Seedance, Veo, Runway, Pika, Wan) usando tus escenas, persona y subtítulos. Copialo en la herramienta externa.'}
            </p>
          </div>
        </div>
      )}

      {/* Banner específico de Video Largo */}
      {videoEngine === 'long' && (
        <div className="flex items-start gap-3 p-4 rounded-2xl border border-primary/30 bg-primary/5">
          <MonitorPlay className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-[10px] font-black uppercase text-primary tracking-widest">Video Largo (AI Video API · Seedance)</p>
            <p className="text-[9px] font-medium text-muted-foreground leading-relaxed">
              Genera un video continuo de 4–180s en un solo request usando tus escenas editadas, con consistencia de personaje/fondo y audio nativo. Misma voz, ropa y fondo en todo el video.
            </p>
          </div>
        </div>
      )}

      {/* Subida de MP3 (Música de fondo) — FFmpeg e Infografías */}
      {(videoEngine === 'ffmpeg' || videoEngine === 'infographic') && (
        <div className="space-y-2">
          <AudioUploader 
            pageId={pageId} 
            currentAudioUrl={effectiveAudioUrl}
            onUploadComplete={(data) => {
               updateAsset('socials', sIdx, 'production_notes', {
                 ...(s.production_notes || {}),
                 audio_url: data.url,
                 audio_filename: data.filename,
                 audio_duration: data.duration
               });
            }}
          />
          {isUsingAdnDefaultMusic && (
            <p className="text-[10px] font-medium text-muted-foreground px-1">
              Usando la música MP3 por defecto del ADN ({activeAdn?.name || activeAdnId}). Si subís un archivo propio arriba, reemplaza la pista solo para esta pieza.
            </p>
          )}
        </div>
      )}

      {/* Selector de Locutor IA (voz para el guion/prompt) y Calidad de Audio (solo FFmpeg) */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 flex items-center gap-4 bg-muted/30 p-4 rounded-xl border border-border group transition-[background-color,border-color] duration-150 ease-out hover:bg-muted/40">
          <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 border border-primary/20 group-hover:scale-110 transition-transform">
            <Volume2 className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 space-y-0.5">
            <div className="flex items-center gap-2">
              <Mic2 className="h-3.5 w-3.5 text-primary/30" />
              <span className="text-[10px] font-black uppercase text-foreground tracking-widest">Voz del Guion</span>
            </div>
            <p className="text-[9px] font-bold text-muted-foreground italic">{videoEngine === 'ffmpeg' ? 'Locutor IA Neural' : videoEngine === 'long' ? 'Voz consistente en todo el video' : 'Define la voz que se indica en el prompt'}</p>
          </div>
          <Select
            value={s.production_notes?.enable_tts !== false ? normalizeVoiceSelectValue(effectiveVoiceForPiece) : 'off'}
            onValueChange={(val) => {
              updateAsset('socials', sIdx, 'production_notes', {
                ...(s.production_notes || {}),
                enable_tts: val !== 'off',
                voice_id: val === 'off' ? effectiveVoiceForPiece : val,
                voice_manual: val !== 'off'
              });
            }}
          >
            <SelectTrigger className="w-[140px] h-10 bg-white border-border text-foreground text-[10px] font-black focus:ring-primary/50">
              <SelectValue placeholder="Elegir Voz" />
            </SelectTrigger>
            <SelectContent className="bg-white border-border text-foreground">
              <SelectItem value="off" className="text-xs hover:bg-muted focus:bg-muted">Desactivada</SelectItem>
              <SelectItem value="alvaro" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Alvaro (España - Hombre)</SelectItem>
              <SelectItem value="elvira" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Elvira (España - Mujer)</SelectItem>
              <SelectItem value="ximena" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Ximena (España - Mujer)</SelectItem>
              <SelectItem value="paloma" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Paloma (Latino - Mujer)</SelectItem>
              <SelectItem value="alonso" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Alonso (Latino - Hombre)</SelectItem>
              <SelectItem value="jorge" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Jorge (México - Hombre)</SelectItem>
              <SelectItem value="dalia" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Dalia (México - Mujer)</SelectItem>
              <SelectItem value="tomas" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Tomas (Argentina - Hombre)</SelectItem>
              <SelectItem value="elena" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Elena (Argentina - Mujer)</SelectItem>
              <SelectItem value="gonzalo" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Gonzalo (Colombia - Hombre)</SelectItem>
              <SelectItem value="salome" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Salomé (Colombia - Mujer)</SelectItem>
              <SelectItem value="guy" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Guy (English US - Male)</SelectItem>
              <SelectItem value="jenny" className="text-xs hover:bg-muted focus:bg-muted text-success font-bold">Jenny (English US - Female)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {videoEngine === 'ffmpeg' && (
          <div className="w-full md:w-[200px] flex items-center gap-3 bg-muted/30 p-4 rounded-[1.5rem] border border-border">
            <div className="flex-1">
              <p className="text-[8px] font-black uppercase text-muted-foreground tracking-widest">Calidad de Audio</p>
              <p className="text-[10px] font-bold text-foreground">Estudio Pro</p>
            </div>
            <Select
              value={s.production_notes?.audio_effect || 'auto'}
              onValueChange={(val) => {
                updateAsset('socials', sIdx, 'production_notes', {
                  ...(s.production_notes || {}),
                  audio_effect: val
                });
              }}
            >
              <SelectTrigger className="w-[100px] h-9 bg-primary border-none text-white text-[9px] font-black shadow-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-white border-border text-foreground">
                <SelectItem value="auto" className="text-xs font-bold text-primary/40">AUTO (ADN)</SelectItem>
                <SelectItem value="studio" className="text-xs">FORZAR ON</SelectItem>
                <SelectItem value="none" className="text-xs">FORZAR OFF</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Botón Generar / Reemplazar */}
      {!(videoUrl) || videoEngine === 'prompt' ? (
        <>
          {videoEngine === 'prompt' ? (
            <>
              <div className="flex flex-col md:flex-row items-center gap-4 bg-muted/30 p-4 rounded-[1.5rem] border border-border">
                <div className="flex-1 space-y-0.5">
                  <p className="text-[10px] font-black uppercase text-foreground tracking-widest">Editor Externo de Video</p>
                  <p className="text-[9px] font-bold text-muted-foreground italic">Genera el guion afinado por ADN y cópialo en tu herramienta.</p>
                </div>
                <Select
                  value={s.production_notes?.export_engine || 'seedance'}
                  onValueChange={(val) => {
                    updateAsset('socials', sIdx, 'production_notes', {
                      ...(s.production_notes || {}),
                      export_engine: val
                    });
                  }}
                >
                  <SelectTrigger className="w-[170px] h-10 bg-white border-border text-foreground text-[10px] font-black focus:ring-primary/50">
                    <SelectValue placeholder="Herramienta" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-border text-foreground">
                    <SelectItem value="seedance" className="text-xs hover:bg-muted focus:bg-muted">Seedance</SelectItem>
                    <SelectItem value="veo" className="text-xs hover:bg-muted focus:bg-muted">Veo</SelectItem>
                    <SelectItem value="runway" className="text-xs hover:bg-muted focus:bg-muted">Runway</SelectItem>
                    <SelectItem value="pika" className="text-xs hover:bg-muted focus:bg-muted">Pika</SelectItem>
                    <SelectItem value="wan" className="text-xs hover:bg-muted focus:bg-muted">Wan</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Especificaciones del prompt: persona + subtítulos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex items-center gap-3 bg-muted/30 p-3 rounded-xl border border-border">
                  <User2 className="h-4 w-4 text-primary shrink-0" />
                  <div className="flex-1">
                    <p className="text-[9px] font-black uppercase text-foreground tracking-widest">Persona en cámara</p>
                    <p className="text-[8px] font-bold text-muted-foreground">Presentador/a o solo escenas</p>
                  </div>
                  <Select
                    value={s.production_notes?.persona_enabled ? 'si' : 'no'}
                    onValueChange={(val) => {
                      updateAsset('socials', sIdx, 'production_notes', {
                        ...(s.production_notes || {}),
                        persona_enabled: val === 'si'
                      });
                    }}
                  >
                    <SelectTrigger className="w-[80px] h-8 bg-white border-border text-foreground text-[9px] font-black focus:ring-primary/50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-border text-foreground">
                      <SelectItem value="no" className="text-xs">NO</SelectItem>
                      <SelectItem value="si" className="text-xs">SÍ</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-3 bg-muted/30 p-3 rounded-xl border border-border">
                  <Captions className="h-4 w-4 text-primary shrink-0" />
                  <div className="flex-1">
                    <p className="text-[9px] font-black uppercase text-foreground tracking-widest">Subtítulos</p>
                    <p className="text-[8px] font-bold text-muted-foreground">SRT sincronizado en el prompt</p>
                  </div>
                  <Select
                    value={s.production_notes?.subtitles_enabled !== false ? 'si' : 'no'}
                    onValueChange={(val) => {
                      updateAsset('socials', sIdx, 'production_notes', {
                        ...(s.production_notes || {}),
                        subtitles_enabled: val === 'si'
                      });
                    }}
                  >
                    <SelectTrigger className="w-[80px] h-8 bg-white border-border text-foreground text-[9px] font-black focus:ring-primary/50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-border text-foreground">
                      <SelectItem value="no" className="text-xs">NO</SelectItem>
                      <SelectItem value="si" className="text-xs">SÍ</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {s.production_notes?.persona_enabled && (
                <div className="space-y-2">
                  <Label className="text-[9px] font-black uppercase text-muted-foreground tracking-widest">Descripción de la persona (opcional)</Label>
                  <Input
                    value={s.production_notes?.persona_description || ''}
                    onChange={(e) => {
                      updateAsset('socials', sIdx, 'production_notes', {
                        ...(s.production_notes || {}),
                        persona_description: e.target.value
                      });
                    }}
                    placeholder="Ej: mujer de 30s, vestimenta formal-casual, encuadre medio..."
                    className="bg-white border-border text-foreground text-xs font-medium h-10"
                  />
                </div>
              )}

              <Button 
                className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold uppercase tracking-wider text-xs gap-3 transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
                onClick={() => onGeneratePrompt?.(s, sIdx)}
                disabled={isCurrentlyRendering}
              >
                {isCurrentlyRendering ? (
                  <><Loader2 className="h-5 w-5 animate-spin" /> Redactando prompt...</>
                ) : (
                  <><Sparkles className="h-5 w-5" /> Generar Prompt Externo</>
                )}
              </Button>

              {s.production_notes?.video_prompt && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 flex flex-col md:flex-row items-center gap-3">
                    <div className="flex-1 space-y-0.5">
                      <p className="text-[10px] font-black uppercase text-foreground tracking-widest">
                        Prompt generado para {EDITOR_NAMES[exportEngine] || exportEngine}
                        {(s.production_notes?.video_prompt_scenes?.length ?? 0) > 1 && (
                          <span className="ml-2 text-[9px] text-primary">· {s.production_notes.video_prompt_scenes.length} escenas</span>
                        )}
                      </p>
                      <p className="text-[9px] font-bold text-muted-foreground italic">
                        Revisá el prompt y el detalle por escena en el modal específico del editor.
                      </p>
                    </div>
                    <Button
                      className="h-10 rounded-xl bg-primary hover:bg-primary text-white text-[10px] font-black uppercase tracking-widest gap-2 shadow-lg shadow-primary/20 shrink-0"
                      onClick={() => setPromptModalOpen(true)}
                    >
                      <Sparkles className="h-4 w-4" /> Abrir Prompt {EDITOR_NAMES[exportEngine] || exportEngine}
                    </Button>
                  </div>

                  <VideoPromptModal
                    open={promptModalOpen}
                    onOpenChange={setPromptModalOpen}
                    engine={exportEngine}
                    prompt={s.production_notes.video_prompt}
                    perScene={s.production_notes.video_prompt_scenes || []}
                    notes={s.production_notes || {}}
                    sceneCount={s.production_notes.video_prompt_scenes?.length || 0}
                    format={s.type === 'story' || s.type === 'short_video' ? '9:16' : s.type === 'portrait_post' ? '4:5' : s.type === 'single_post' ? '1:1' : '9:16'}
                    isRendering={isCurrentlyRendering}
                    onRegenerate={() => onGeneratePrompt?.(s, sIdx)}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              {hasInfographic && !isDesktopApp ? (
                <Button
                  className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold uppercase tracking-wider text-xs gap-3"
                  onClick={() => window.open(getDesktopDownloadUrl(), '_blank', 'noopener,noreferrer')}
                >
                  <Download className="h-5 w-5" /> Descargar Fastoria Studio Desktop para exportar Infografía
                </Button>
              ) : (
                <Button
                  className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold uppercase tracking-wider text-xs gap-3 transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
                  onClick={() => {
                    if (videoEngine === 'omni' || videoEngine === 'long') onGenerateLongVideo?.(s, sIdx);
                    else onGenerateVideo(s, sIdx);
                  }}
                  disabled={isCurrentlyRendering}
                >
                  {isCurrentlyRendering ? (
                    <><Loader2 className="h-5 w-5 animate-spin" /> {isDesktopApp ? 'Renderizando en local...' : 'Encolando render...'}</>
                  ) : (
                    (videoEngine === 'omni' || videoEngine === 'long')
                      ? <><Sparkles className="h-5 w-5" /> Generar con IA (Seedance)</>
                      : isDesktopApp
                        ? <><MonitorPlay className="h-5 w-5" /> {hasInfographic ? 'Exportar Infografía en Local (Gratis)' : 'Generar Video en Local (Gratis)'}</>
                        : <><MonitorPlay className="h-5 w-5" /> Generar Pack Multimedia (Nube)</>
                  )}
                </Button>
              )}
              
              <Button 
                className="w-full h-12 rounded-xl bg-foreground hover:bg-foreground/90 text-white font-bold uppercase tracking-wider text-[10px] gap-3 transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
                onClick={() => onGeneratePrompt?.(s, sIdx)}
                disabled={isCurrentlyRendering}
              >
                <FileText className="h-4 w-4" /> Solo Exportar Guion (Prompt)
              </Button>
              
              {videoEngine !== 'omni' && videoEngine !== 'long' && (
                <Button 
                  className="w-full h-12 rounded-xl bg-muted text-foreground hover:bg-muted/80 font-bold uppercase tracking-wider text-[10px] gap-3 transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50 border border-border"
                  onClick={() => onGenerateLongVideo?.(s, sIdx)}
                  disabled={isCurrentlyRendering}
                >
                  <Sparkles className="h-4 w-4 text-primary" /> Generar con Inteligencia Artificial
                </Button>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3">
             {s.type === 'carousel' && videoUrl.includes(',') ? (
               <div className="grid grid-cols-2 gap-2">
                 {videoUrl.split(',').map((url: string, uIdx: number) => {
                   const ids = (s.production_notes?.video_drive_id || '').split(',');
                   const id = ids[uIdx]?.trim();
                   return (
                     <Button 
                        key={uIdx}
                        variant="outline"
                        className="h-11 rounded-xl bg-primary/10 hover:bg-primary text-primary hover:text-white border border-primary/20 text-[10px] font-bold uppercase transition-[color,background-color] duration-150 ease-out"
                        onClick={() => {
                          const fileName = `Placa_${uIdx + 1}_${s.marketingName || 'Asset'}.mp4`;
                          handleDownload(id, fileName, url.trim());
                        }}
                      >
                        <Download className="h-3 w-3 mr-1" /> Placa {uIdx + 1}
                      </Button>
                   );
                 })}
               </div>
             ) : (
               <Button 
                  variant="outline"
                  className="w-full h-12 rounded-xl border border-primary/20 bg-primary/10 hover:bg-primary text-primary hover:text-white font-bold uppercase tracking-wider text-xs gap-3 transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.98]"
                  onClick={() => {
                    const ids = (s.production_notes?.video_drive_id || '').split(',');
                    const id = ids[0]?.trim();
                    const fileName = `${s.marketingName || 'Video'}.mp4`;
                    handleDownload(id, fileName, videoUrl);
                  }}
                >
                  <Download className="h-5 w-5" /> Descargar MP4 Final
                </Button>
             )}
          </div>
          <div className="flex gap-2">
            <Button 
               className="flex-1 h-12 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold uppercase tracking-wider text-xs gap-3 border border-primary transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
               onClick={() => {
                 setShowConfirm(false);
                 if (hasInfographic && !isDesktopApp) {
                   window.open(getDesktopDownloadUrl(), '_blank', 'noopener,noreferrer');
                   return;
                 }
                 if (videoEngine === 'omni') onGenerateVideoIA(s, sIdx);
                 else if (videoEngine === 'long') onGenerateLongVideo?.(s, sIdx);
                 else onGenerateVideo(s, sIdx);
               }}
               disabled={isCurrentlyRendering}
            >
              {isCurrentlyRendering ? (
                <><Loader2 className="h-5 w-5 animate-spin" /> {isDesktopApp ? 'Regenerando en local...' : 'Actualizando...'}</>
              ) : hasInfographic && !isDesktopApp ? (
                <><Download className="h-5 w-5" /> Usar Fastoria Studio Desktop</>
              ) : isDesktopApp ? (
                <><MonitorPlay className="h-5 w-5" /> Regenerar en Local (Gratis)</>
              ) : (
                <><MonitorPlay className="h-5 w-5" /> Regenerar Todo</>
              )}
            </Button>
            <Button 
              variant="outline"
              className={cn(
                "w-12 h-12 rounded-xl border transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]",
                showConfirm 
                  ? "bg-danger border-danger text-white hover:bg-danger" 
                  : "border-danger/20 text-danger hover:bg-danger/10 hover:text-danger"
              )}
              onClick={() => {
                if (showConfirm) {
                  onDeleteVideo(sIdx);
                  setShowConfirm(false);
                } else {
                  setShowConfirm(true);
                  setTimeout(() => setShowConfirm(false), 3000);
                }
              }}
              disabled={isCurrentlyRendering}
            >
              {showConfirm ? <Trash2 className="h-5 w-5 animate-pulse" /> : <Trash2 className="h-5 w-5" />}
            </Button>
          </div>
        </div>
      )}

      {isCurrentlyRendering && jobProgress && (
        <div className="space-y-2 mt-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">{jobProgress.stage}</span>
            <span className="text-[10px] font-black text-foreground tabular-nums">{jobProgress.progress}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-border overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary to-success transition-[width] duration-300 ease-out"
              style={{ width: `${jobProgress.progress}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
