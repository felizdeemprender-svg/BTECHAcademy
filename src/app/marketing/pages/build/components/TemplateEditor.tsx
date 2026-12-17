'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Layout,
  Instagram,
  Save,
  Loader2,
  CheckCircle2,
  FileText,
  Video,
  AlertCircle,
  AlertTriangle,
  Flame,
  Sparkles,
  Clapperboard,
  Scroll,
  Volume2,
  Music,
  Mic2,
  Hash,
  Link2,
  Plus,
  Trash2,
  FileEdit,
  Download,
  Lock,
  Palette,
  Globe
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ImageEditor } from '@/components/courses/ImageEditor';
import { SocialLivePreview } from './SocialLivePreview';
import { PlatformIcon } from './PlatformIcon';
import { AudioUploader } from './AudioUploader';
import { VideoProductionPanel } from './VideoProductionPanel';
import { PdfProductionPanel } from './PdfProductionPanel';
import {
  getFastoriaDesktop,
  pieceContainsInfographic,
  type DesktopRenderPayload,
} from '@/lib/desktop/desktop-bridge';
import {
  createDefaultInfographicSpec,
  getInfographicDesktopFormat,
  getInfographicResolution,
  resolveInfographicAspectRatioForSocial,
  resolveInfographicBrandFromSystem,
  resolveDefaultReelSequence,
  resolveNarrativeRolesForSequence,
} from '@/domain/infographics/types';
import { resolveEffectiveVoiceForPiece } from '@/lib/languages';
import {
  resolveCampaignDriveFolderChain,
  resolveCampaignStorageFolderNames,
} from '@/lib/video/campaign-storage-path';
import {
  requireCompleteInfographicReel,
  resolveInfographicReelArchetypes,
  type InfographicSceneArchetypeOverride,
} from '@/lib/marketing/infographic-reel';
import { SceneNarrativeEditor } from './SceneNarrativeEditor';
import { getSocialResolution, cleanSocialHandle, getPlatformLabels } from '../utils/marketingUtils';
import { generateVariantContent } from '@/ai/flows/generate-variant-content';
import { generateEmailContent } from '@/ai/flows/generate-email-content';
import { generateAdsContent } from '@/ai/flows/generate-ads-content';
import { SUPPORTED_LANGUAGES } from '@/lib/languages';
// import { adns } from '@/config/adns'; // Eliminado en favor de carga dinámica vía API
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/components/auth-context';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  getSystemVideoPalettes,
  resolveVideoBrandPalette
} from '@/lib/video/brand-palettes';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import { OptimizedValidationReport } from './editor/OptimizedValidationReport';
import { EmailChannelEditor } from './editor/EmailChannelEditor';
import { AdsChannelEditor } from './editor/AdsChannelEditor';
import { LandingSelectorDialog } from './editor/LandingSelectorDialog';
import { SocialChannelEditor } from './editor/SocialChannelEditor';
import { useGoogleDriveAuth } from './editor/useGoogleDriveAuth';

interface TemplateEditorProps {
  campaignTitle?: string;
  targetAudience?: string;
  coordinationPlan?: any;
  generatedAssets: any;
  blueprintData: any;
  activeEmailIdx: number;
  setActiveEmailIdx: (idx: number) => void;
  activeSocialIdx: number;
  setActiveSocialIdx: (idx: number) => void;
  activeAdsIdx: number;
  setActiveAdsIdx: (idx: number) => void;
  selectedCourseId: string | null;
  courses: any[] | null;
  allTags: any[] | null;
  profile: any;
  updateAsset: (channel: 'landings' | 'emails' | 'socials' | 'ads', variantIdx: number, field: string, value: any, subIndex?: number) => void;
  loading: boolean;
  onSave: (overrideAssets?: any, silentAutoSave?: boolean) => void;
  templateDirectives?: string;
  campaignMission?: string;
  adns?: Record<string, any>;
  availableLandings?: any[] | null;
}

export function TemplateEditor({
  campaignTitle,
  targetAudience,
  generatedAssets,
  blueprintData,
  activeEmailIdx, setActiveEmailIdx,
  activeSocialIdx, setActiveSocialIdx,
  activeAdsIdx, setActiveAdsIdx,
  selectedCourseId,
  courses,
  allTags,
  profile,
  updateAsset,
  loading,
  onSave,
  templateDirectives,
  campaignMission,
  coordinationPlan,
  adns = {},
  availableLandings = [],
}: TemplateEditorProps) {
  // ADNs cargados desde el componente padre (page.tsx) para evitar ReferenceError
  const dynamicAdns = adns;
  let authUser: any = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const auth = useAuth();
    authUser = auth?.user || null;
  } catch {
    authUser = null;
  }
  const latestAssetsRef = useRef(generatedAssets);
  useEffect(() => {
    latestAssetsRef.current = generatedAssets;
  }, [generatedAssets]);
  const [batchLocalProgress, setBatchLocalProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
  } | null>(null);

  const normalizedLandingsList: { id: string; title: string; url: string }[] = useMemo(() => {
    const list: { id: string; title: string; url: string }[] = [];
    if (Array.isArray(availableLandings)) {
      availableLandings.forEach((pack: any) => {
        if (pack.aiContent?.landings?.length) {
          pack.aiContent.landings.forEach((l: any, vIdx: number) => {
            list.push({
              id: `${pack.id}-${vIdx}`,
              title: l.marketingName || `${pack.title || 'Landing'} (Variante ${vIdx + 1})`,
              url: `/v/${pack.id}?v=${vIdx}`
            });
          });
        } else if (pack.id) {
          list.push({
            id: pack.id,
            title: pack.title || pack.slug || `Landing ${pack.id.substring(0, 8)}`,
            url: `/v/${pack.id}`
          });
        }
      });
    }
    if (list.length === 0 && selectedCourseId) {
      const courseMatch = courses?.find(c => c.id === selectedCourseId);
      list.push({
        id: selectedCourseId,
        title: courseMatch?.title || 'Landing del Asistente',
        url: `/v/${selectedCourseId}`
      });
    }
    return list;
  }, [availableLandings, selectedCourseId, courses]);

  const [isGeneratingBreakdown, setIsGeneratingBreakdown] = useState<string | null>(null);

  // Estado para el asistente de creación de nueva pieza
  const [newPieceConfig, setNewPieceConfig] = useState({
    name: '',
    platform: 'instagram',
    type: 'story',
    adnId: '01_CINEMA',
    videoEngine: 'ffmpeg',
    infographicStyleId: 'editorial',
    infographicArchetype: 'hero_spotlight',
  });
  const [isRenderingVideo, setIsRenderingVideo] = useState<string | null>(null);
  const [showSocialConfigurator, setShowSocialConfigurator] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<string | null>(null);
  const [renderedVideos, setRenderedVideos] = useState<Record<number, string | null>>({});
  const [jobProgress, setJobProgress] = useState<Record<number, { progress: number; stage: string }>>({});
  const { googleToken, setGoogleToken, ensureGoogleToken } = useGoogleDriveAuth();
  const [showFullReport, setShowFullReport] = useState(false);
  const [landingSelectorState, setLandingSelectorState] = useState<{
    open: boolean;
    variant: any;
    index: number;
    channel: any;
    sceneArchetypeOverride?: InfographicSceneArchetypeOverride;
  } | null>(null);
  const { toast } = useToast();

  const handleDownloadVideo = async (videoUrl: string | undefined | null, fileName: string, explicitDriveIds?: string | null) => {
    try {
      let idsToDownload: string[] = [];

      if (explicitDriveIds) {
        idsToDownload = explicitDriveIds.split(',').map(i => i.trim()).filter(Boolean);
      } else if (videoUrl) {
        const parts = videoUrl.split(',').map(u => u.trim()).filter(Boolean);
        for (const part of parts) {
          const driveIdMatch = part.match(/\/d\/([^/?#]+)/) || part.match(/[?&]id=([^&#]+)/);
          if (driveIdMatch?.[1]) idsToDownload.push(driveIdMatch[1]);
        }
      }

      if (idsToDownload.length === 0) {
        // Fallback: Si no tiene ID de drive pero es URL http directa
        if (videoUrl?.startsWith('http') && !videoUrl.includes('drive.google.com')) {
          const urls = videoUrl.split(',').map(u => u.trim());
          urls.forEach((url, i) => {
            setTimeout(() => window.open(url, '_blank'), i * 800);
          });
          return;
        }
        alert("El link del video no es válido o el ID de Google Drive no está disponible.");
        return;
      }

      const freshToken = await ensureGoogleToken();
      if (!freshToken || freshToken === 'null') {
        alert("No se pudo obtener el acceso a Google Drive. Por favor, intenta de nuevo.");
        return;
      }

      if (idsToDownload.length > 1) {
        toast({ title: "Descarga Múltiple", description: `Iniciando descarga de ${idsToDownload.length} videos. Por favor permite las ventanas emergentes si tu navegador las bloquea.` });
      }

      idsToDownload.forEach((id, index) => {
        const isMulti = idsToDownload.length > 1;
        const partSuffix = isMulti ? `_parte_${index + 1}` : '';
        const nameWithoutExt = fileName.replace('.mp4', '');
        const finalName = `${nameWithoutExt}${partSuffix}.mp4`;

        setTimeout(() => {
          const proxyUrl = new URL(
            `/api/video/download?id=${encodeURIComponent(id)}&name=${encodeURIComponent(finalName)}&token=${encodeURIComponent(freshToken)}`,
            window.location.origin,
          ).toString();
          window.open(proxyUrl, '_blank');
        }, index * 800);
      });

    } catch (err: any) {
      alert("Error al intentar descargar: " + err.message);
    }
  };

  const handleDeleteVideo = async (sIdx: number) => {
    const s = generatedAssets?.socials?.[sIdx];
    if (!s) return;
    const prodNotes = s.production_notes || {};
    const driveId = prodNotes.video_drive_id;

    try {
      const accessToken = await ensureGoogleToken();
      if (!accessToken) throw new Error("Se requiere autenticación de Google para borrar archivos.");

      // 1. Limpieza Física de Drive
      if (driveId) {
        const allIds = driveId.split(',').map((id: string) => id.trim()).filter(Boolean);
        for (const id of allIds) {
          try {
            const res = await fetch(`https://www.googleapis.com/drive/v3/files/${id}`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            if (res.status === 401) {
              localStorage.removeItem('evo_google_token');
              setGoogleToken(null);
              throw new Error("Sesión de Google expirada. Por favor, pulsa Borrar de nuevo.");
            }
          } catch (e: any) {
            console.error(`[Render:Cleanup] Fallo borrado físico de ${id}:`, e);
            if (e.message.includes("Sesión")) throw e;
          }
        }
      }

      // 2. Limpieza de Estado e Interfaz
      setRenderedVideos(prev => ({ ...prev, [sIdx]: null }));

      const newSocials = [...generatedAssets.socials];
      newSocials[sIdx] = {
        ...newSocials[sIdx],
        production_notes: {
          ...prodNotes,
          video_url: null,
          video_drive_id: null,
          video_download_url: null
        }
      };

      const baseAssets = latestAssetsRef.current || generatedAssets;
      const newAssets = { ...baseAssets, socials: newSocials };
      latestAssetsRef.current = newAssets;
      await onSave(newAssets, true);
      toast({ title: 'Video Eliminado', description: 'Registro y archivos limpiados.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo completar la limpieza.' });
    }
  };

  const handleGenerateVideo = async (s: any, sIdx: number) => {
    const currentSocial = latestAssetsRef.current?.socials?.[sIdx] || s;
    if (!currentSocial) return;
    const slides =
      currentSocial.slides && currentSocial.slides.length > 0
        ? currentSocial.slides
        : currentSocial.scenes && currentSocial.scenes.length > 0
          ? currentSocial.scenes
          : s?.slides && s.slides.length > 0
            ? s.slides
            : s?.scenes || [];
    if (slides.length === 0) {
      toast({ variant: 'destructive', title: 'Sin contenido', description: 'Primero genera el desglose de escenas antes de renderizar.' });
      return;
    }

    setIsRenderingVideo(`${sIdx}`);
    setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Iniciando...' } }));

    try {
      const pNotes = currentSocial.production_notes || s.production_notes || {};
      const hasInfographic = pieceContainsInfographic(currentSocial);
      const desktopApi = getFastoriaDesktop();

      if (hasInfographic && !desktopApi) {
        throw new Error(
          'La exportación MP4 de Infografías Animadas es exclusiva de Fastoria Studio Desktop. Descargá y abrí la aplicación de escritorio para renderizar gratis y subir directo a tu Drive.',
        );
      }

      setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 2, stage: 'Verificando conexión con Google Drive...' } }));
      const accessToken = await ensureGoogleToken({ verifyConnectivity: true });
      if (!accessToken) throw new Error('Se requiere conexión activa con Google Drive antes de generar el video o la infografía.');

      // Limpiar videos previos de Drive antes de regenerar
      const oldDriveId = s.production_notes?.video_drive_id;
      if (oldDriveId) {
        const allIds = oldDriveId.split(',').map((id: string) => id.trim()).filter(Boolean);
        for (const id of allIds) {
          try {
            const res = await fetch(`https://www.googleapis.com/drive/v3/files/${id}`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            if (res.status === 401) {
              localStorage.removeItem('evo_google_token');
              setGoogleToken(null);
              throw new Error('Sesión de Google expirada. Por favor, pulsa Regenerar de nuevo.');
            }
          } catch (e: any) {
            if (e.message.includes('Sesión')) throw e;
          }
        }
      }

      // Resolver imágenes base64 → Firebase Storage
      const { initializeFirebase } = await import('@/firebase');
      const { ref, uploadBytes, getDownloadURL } = await import('firebase/storage');
      const { storage } = initializeFirebase();
      const selectedCourse = courses?.find((c: any) => c.id === selectedCourseId);
      const effectivePalette = resolveVideoBrandPalette(
        pNotes.brandPaletteId,
        pNotes.brandColors,
        profile,
        selectedCourse
      );
      const resolvedBrandColors = effectivePalette ? {
        name: effectivePalette.name,
        primary: effectivePalette.primary,
        secondary: effectivePalette.secondary,
        accent: effectivePalette.accent,
        outline: effectivePalette.outline
      } : (pNotes.brandColors || null);
      
      const infographicBrand =
        pNotes.infographic_brand ||
        resolveInfographicBrandFromSystem({
          visualStyleId: pNotes.campaign_infographic_style_id || pNotes.infographic_style_id,
          brandName: pNotes.infographic_brand_name,
          profile,
          course: selectedCourse,
          fallbackBrandColors: resolvedBrandColors,
        });
      const infographicAspect = resolveInfographicAspectRatioForSocial(s);

      const uploadDataImageIfNeeded = async (rawUrl: string | undefined, tag: string): Promise<string | undefined> => {
        if (!rawUrl) return rawUrl;
        if (!rawUrl.startsWith('data:')) return rawUrl;
        try {
          const blob = await fetch(rawUrl).then((r) => r.blob());
          const snap = await uploadBytes(
            ref(storage, `courses/${selectedCourseId}/assets/${tag}_${sIdx}_${Date.now()}.jpg`),
            blob,
          );
          return getDownloadURL(snap.ref);
        } catch (upErr) {
          console.warn(`[TemplateEditor] Falló subida a Storage de ${tag}, manteniendo data URI local:`, upErr);
          return rawUrl;
        }
      };

      const sharedPieceBg = await uploadDataImageIfNeeded(
        pNotes.shared_background_image_url ||
          slides.find((it: any) => it?.infographicSpec?.backgroundImageUrl)?.infographicSpec?.backgroundImageUrl,
        'info_shared_bg',
      );
      const infoRoles = resolveNarrativeRolesForSequence(slides.length || 1);

      const resolvedScenes = await Promise.all(slides.map(async (sl: any, i: number) => {
        const isInfographicScene =
          pNotes.video_engine === 'infographic' ||
          sl.sceneType === 'infographic' ||
          Boolean(sl.infographicSpec);
        let imageUrl = sl.imageUrl || '';
        if (!isInfographicScene && imageUrl.startsWith('data:')) {
          const blob = await fetch(imageUrl).then(r => r.blob());
          const snap = await uploadBytes(ref(storage, `courses/${selectedCourseId}/assets/slide_${sIdx}_${i}_${Date.now()}.jpg`), blob);
          imageUrl = await getDownloadURL(snap.ref);
        }
        let resolvedInfographicSpec =
          sl.infographicSpec ||
          (isInfographicScene
            ? createDefaultInfographicSpec(pNotes.infographic_archetype || 'hero_spotlight', {
                hook: sl.text || currentSocial.hook || 'Construí tu sistema paso a paso',
                heroImageUrl: sl.imageUrl || selectedCourse?.imageUrl || selectedCourse?.heroImage || '',
                backgroundImageUrl: sharedPieceBg || '',
              })
            : undefined);
        if (isInfographicScene && resolvedInfographicSpec) {
          const rawBg = pNotes.video_engine === 'infographic'
            ? (sharedPieceBg || resolvedInfographicSpec.backgroundImageUrl)
            : resolvedInfographicSpec.backgroundImageUrl;
          const bgUrl = await uploadDataImageIfNeeded(rawBg, `info_bg_${i}`);
          const heroUrl = await uploadDataImageIfNeeded(resolvedInfographicSpec.heroImageUrl, `info_hero_${i}`);
          const role = pNotes.video_engine === 'infographic' ? infoRoles[i] : resolvedInfographicSpec.sceneRole;
          resolvedInfographicSpec = {
            ...resolvedInfographicSpec,
            ...(role ? { sceneRole: role } : {}),
            ...(pNotes.video_engine === 'infographic' && slides.length > 1
              ? { sceneIndex: i + 1, sceneTotal: slides.length }
              : {}),
            ...(bgUrl ? { backgroundImageUrl: bgUrl } : {}),
            ...(pNotes.shared_background_overlay !== undefined
              ? { backgroundOverlayOpacity: pNotes.shared_background_overlay }
              : {}),
            ...(pNotes.shared_show_logo !== undefined
              ? { showLogo: Boolean(pNotes.shared_show_logo) }
              : {}),
            ...(heroUrl ? { heroImageUrl: heroUrl } : {}),
          };
        }
          const voiceoverForSlide =
            sl.voiceover ||
            (i === 0 && !slides.some((item: any) => Boolean(item?.voiceover))
              ? pNotes.voiceover || s.voiceover || ''
              : '');
          return {
          sceneType: (isInfographicScene ? 'infographic' : 'image') as 'image' | 'infographic',
          infographicSpec: resolvedInfographicSpec,
          infographicBrand: isInfographicScene ? infographicBrand : undefined,
          infographicAspectRatio: isInfographicScene ? infographicAspect : undefined,
          imageUrl,
          text: sl.text || resolvedInfographicSpec?.hook || '',
          subtitle: sl.subtitle || '',
          watermark: sl.watermark || pNotes.watermark_text || '@felizdeemprender',
          voiceover: voiceoverForSlide,
          voiceAudioUrl: sl.voiceAudioUrl || undefined,
          segment_label: sl.segment || 'VALOR',
          duration: Math.max(Number(resolvedInfographicSpec?.durationSec || sl.duration) || 4.5, 2.5)
        };
      }));
      const jobId = `job_${selectedCourseId}_${sIdx}_${Date.now()}`;

      const pieceLanguage =
        s.language ||
        pNotes.language ||
        latestAssetsRef.current?.language ||
        generatedAssets?.language ||
        'es-AR';
      const activeAdnObj = dynamicAdns[pNotes.adnId || '01_CINEMA'] || {};
      const effectiveVoiceId = resolveEffectiveVoiceForPiece(
        pNotes.voice_id,
        pieceLanguage,
        sIdx,
        Boolean(pNotes.voice_manual),
      );
      const effectiveAudioUrl =
        pNotes.audio_url ||
        activeAdnObj?.background_music_url ||
        activeAdnObj?.default_blueprint?.background_music_url ||
        undefined;

      // ── RUTA LOCAL (Fastoria Studio Desktop — 0 créditos, subida directa a Drive) ──
      if (desktopApi) {
        const hasInfographicInPiece =
          pNotes.video_engine === 'infographic' ||
          resolvedScenes.some((sc: any) => sc?.sceneType === 'infographic');
        const resolution: string = hasInfographicInPiece
          ? getInfographicResolution(infographicAspect)
          : getSocialResolution(s.platform, s.type);
        const format: DesktopRenderPayload['format'] = hasInfographicInPiece
          ? getInfographicDesktopFormat(infographicAspect)
          : resolution === '1080x1350'
            ? 'portrait'
            : resolution === '1080x1080'
              ? 'square'
              : resolution === '1920x1080'
                ? 'horizontal'
                : 'vertical';

        const unsubscribe = desktopApi.onRenderProgress((evt) => {
          if (evt.jobId !== jobId) return;
          setJobProgress((prev) => ({
            ...prev,
            [sIdx]: { progress: evt.progress, stage: evt.stage },
          }));
        });

        try {
          const resolvedCampaignTitle = campaignTitle || selectedCourse?.title || 'Campañas Fastoria';
          const resolvedFunnelDay = currentSocial.funnelDay ?? currentSocial.day;
          const resolvedMarketingName = s.marketingName || 'Pieza_Fastoria';
          const storageFolderPath = resolveCampaignDriveFolderChain(
            resolveCampaignStorageFolderNames(
              resolvedCampaignTitle,
              resolvedFunnelDay,
              resolvedMarketingName,
              s.platform,
              window.location.origin,
            ),
          );
          const localResult = await desktopApi.renderCampaignPiece({
            jobId,
            renderOrigin: window.location.origin,
            resolution,
            format,
            adnConfig: activeAdnObj,
            brandColors: resolvedBrandColors,
            audioUrl: effectiveAudioUrl,
            audioDuration: pNotes.audio_duration,
            enable_tts: pNotes.enable_tts !== false,
            voice_id: effectiveVoiceId,
            audioEffect: pNotes.audio_effect || 'auto',
            isCarousel: s.type === 'carousel',
            platform: s.platform,
            marketingName: resolvedMarketingName,
            campaignTitle: resolvedCampaignTitle,
            funnelDay: resolvedFunnelDay,
            storageFolderPath,
            googleToken: accessToken,
            scenes: resolvedScenes,
          });

          if (!localResult.success || !localResult.videoUrl) {
            throw new Error(localResult.error || 'El render local en Fastoria Studio Desktop falló.');
          }

          setRenderedVideos((prev) => ({ ...prev, [sIdx]: localResult.videoUrl! }));
          const baseAssets = latestAssetsRef.current || generatedAssets;
          const newSocials = [...(baseAssets?.socials || [])];
          newSocials[sIdx] = {
            ...(newSocials[sIdx] || currentSocial),
            production_notes: {
              ...pNotes,
              voice_id: effectiveVoiceId,
              ...(effectiveAudioUrl ? { audio_url: effectiveAudioUrl } : {}),
              video_url: localResult.videoUrl,
              video_drive_id: localResult.videoDriveId,
              video_download_url: localResult.videoDownloadUrl,
              rendered_mode: 'desktop_local',
            },
            slides: resolvedScenes,
          };
          const nextAssets = { ...baseAssets, socials: newSocials };
          latestAssetsRef.current = nextAssets;
          await onSave(nextAssets, true);
          toast({
            title: 'Render Local Completado',
            description: 'MP4 generado en tu equipo (0 créditos) y subido a Google Drive.',
          });
          setIsRenderingVideo(null);
          setJobProgress((prev) => ({ ...prev, [sIdx]: { progress: 100, stage: 'Completado en local' } }));
          return;
        } finally {
          unsubscribe();
        }
      }

      // ── ENCOLAR el job (responde en ~100ms) ──────────────────────────────
      const res = await fetch('/api/video/render-v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          scenes: resolvedScenes,
          resolution: getSocialResolution(s.platform, s.type),
          googleToken: accessToken,
          platform: s.platform,
          audioUrl: effectiveAudioUrl,
          audioDuration: pNotes.audio_duration,
          enable_tts: pNotes.enable_tts !== false,
          voice_id: effectiveVoiceId,
          language: pieceLanguage,
          voiceover: (s.slides?.some((sl: any) => sl.voiceover)) ? '' : (pNotes.voiceover || s.voiceover || ''),
          audioEffect: pNotes.audio_effect || 'auto',
          adnId: pNotes.adnId || '01_CINEMA',
          brandPaletteId: pNotes.brandPaletteId || 'adn',
          brandColors: resolvedBrandColors,
          isCarousel: s.type === 'carousel',
          marketingName: s.marketingName,
          campaignTitle: campaignTitle || selectedCourse?.title || 'Campañas Fastoria',
          funnelDay: currentSocial.funnelDay ?? currentSocial.day,
          salesPageId: generatedAssets?.id || generatedAssets?.campaignId || selectedCourseId,
        })
      });

      const enqueueData = await res.json();
      if (!res.ok || !enqueueData.success) {
        throw new Error(enqueueData.error || 'No se pudo encolar el renderizado.');
      }

      toast({ title: 'Video en Cola', description: 'El renderizado inició en segundo plano. Puedes seguir trabajando.' });

      // ── POLLING: consultar /api/video/job-status cada 4 segundos ─────────
      const pollInterval = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/video/job-status?id=${jobId}`);
          const statusData = await statusRes.json();

          if (!statusData.success) return;

          setJobProgress(prev => ({
            ...prev,
            [sIdx]: { progress: statusData.progress || 0, stage: statusData.stage || '...' }
          }));

          if (statusData.status === 'completed') {
            clearInterval(pollInterval);
            const result = statusData.result || {};

            setRenderedVideos(prev => ({ ...prev, [sIdx]: result.webViewLink }));

            const baseAssets = latestAssetsRef.current || generatedAssets;
            const newSocials = [...(baseAssets?.socials || [])];
            newSocials[sIdx] = {
              ...(newSocials[sIdx] || currentSocial),
              production_notes: {
                ...pNotes,
                video_url: result.webViewLink,
                video_drive_id: result.driveId,
                video_download_url: result.downloadUrl
              },
              slides: resolvedScenes
            };
            const nextAssets = { ...baseAssets, socials: newSocials };
            latestAssetsRef.current = nextAssets;
            await onSave(nextAssets, true);
            toast({ title: 'Video Listo ', description: 'El video ya está disponible en tu panel.' });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 100, stage: 'Completado' } }));

          } else if (statusData.status === 'failed') {
            clearInterval(pollInterval);
            toast({ variant: 'destructive', title: 'Error de Renderizado', description: statusData.error || 'El proceso falló.' });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
          }
        } catch (pollErr) {
          console.error('[Poll] Error consultando estado:', pollErr);
        }
      }, 4000);

      // Seguro: si la pestaña se cierra, el intervalo se auto-limpia
      setTimeout(() => clearInterval(pollInterval), 20 * 60 * 1000); // TTL máximo 20 minutos

    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
      setIsRenderingVideo(null);
      setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
    }
  };


  const handleBatchGenerateLocal = async (includeAlreadyRendered = false) => {
    const desktopApi = getFastoriaDesktop();
    if (!desktopApi) return;
    const socialsList: any[] = generatedAssets?.socials || [];
    const queue = socialsList
      .map((item, idx) => ({ item, idx }))
      .filter(({ item, idx }) => {
        const engine = item?.production_notes?.video_engine || 'ffmpeg';
        if (engine === 'prompt' || engine === 'omni' || engine === 'long') return false;
        const slides = (item?.slides?.length ? item.slides : item?.scenes) || [];
        if (slides.length === 0) return false;
        const existingUrl = renderedVideos[idx] || item?.production_notes?.video_url;
        return includeAlreadyRendered ? true : !existingUrl;
      });

    if (queue.length === 0) {
      toast({ title: 'Sin piezas pendientes', description: 'Todas las piezas de video ya están renderizadas.' });
      return;
    }

    try {
      // Constatar conectividad real con Google Drive ANTES de renderizar el lote
      const verifiedToken = await ensureGoogleToken({ verifyConnectivity: true });
      if (!verifiedToken) {
        throw new Error('No se pudo constatar conexión con Google Drive antes de iniciar el lote.');
      }
      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        const { idx } = queue[qIdx];
        const freshItem = latestAssetsRef.current?.socials?.[idx] || queue[qIdx].item;
        setBatchLocalProgress({
          current: qIdx + 1,
          total: queue.length,
          currentName: freshItem.marketingName || `Pieza ${idx + 1}`,
        });
        await handleGenerateVideo(freshItem, idx);
      }
      toast({
        title: 'Lote de Campaña Completado',
        description: `Se procesaron ${queue.length} piezas en local (0 créditos) y se subieron a Google Drive.`,
      });
    } catch (batchErr: any) {
      toast({
        variant: 'destructive',
        title: 'Conexión con Google Drive requerida',
        description: batchErr?.message || 'No se pudo verificar conectividad con Google Drive.',
      });
    } finally {
      setBatchLocalProgress(null);
    }
  };

  const handleGenerateVideoIA = async (s: any, sIdx: number) => {
    if (!s) return;
    const courseId = selectedCourseId || 'global';
    const jobId = `job_${courseId}_${sIdx}_${Date.now()}`;

    setIsRenderingVideo(`${sIdx}`);
    setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'En cola...' } }));

    try {
      const accessToken = await ensureGoogleToken({ verifyConnectivity: true });
      if (!accessToken) throw new Error('Se requiere conexión activa con Google Drive para guardar el video.');

      const typeToFormat: Record<string, string> = {
        story: '9:16',
        short_video: '9:16',
        portrait_post: '4:5',
        single_post: '1:1',
        carousel: '4:5'
      };
      const formato = typeToFormat[s.type] || '9:16';
      const currentSocial = latestAssetsRef.current?.socials?.[sIdx] || s;
      const pNotes = currentSocial.production_notes || s.production_notes || {};
      const selectedCourse = courses?.find((c: any) => c.id === selectedCourseId);
      const effectivePalette = resolveVideoBrandPalette(
        pNotes.brandPaletteId,
        pNotes.brandColors,
        profile,
        selectedCourse
      );
      const resolvedBrandColors = effectivePalette ? {
        name: effectivePalette.name,
        primary: effectivePalette.primary,
        secondary: effectivePalette.secondary,
        accent: effectivePalette.accent,
        outline: effectivePalette.outline
      } : (pNotes.brandColors || null);

      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cursoId: selectedCourseId,
          formato,
          avatar: 'no',
          engine: 'gemini-omni',
          adnId: pNotes.adnId || '01_CINEMA',
          marketingName: s.marketingName,
          campaignTitle: campaignTitle || selectedCourse?.title || 'Campañas Fastoria',
          funnelDay: currentSocial.funnelDay ?? currentSocial.day,
          googleToken: accessToken,
          salesPageId: generatedAssets?.id || generatedAssets?.campaignId || selectedCourseId,
          isSmokeTest: false,
          audioUrl: pNotes.audio_url,
          scenes: (s.slides && s.slides.length > 0) ? s.slides : ((s.scenes && s.scenes.length > 0) ? s.scenes : []),
          enable_tts: pNotes.enable_tts !== false,
          voiceId: pNotes.voice_id || 'mateo'
        })
      });

      const enqueueData = await res.json();
      if (!res.ok || !enqueueData.success) {
        throw new Error(enqueueData.error || 'No se pudo encolar el video IA.');
      }
      const jobId: string = enqueueData.jobId;

      toast({ title: 'Video IA en Cola', description: 'Gemini Omni está generando el clip (máx 10s). Puedes seguir trabajando.' });

      // ── POLLING: consultar /api/video/job-status cada 4 segundos ─────────
      const pollInterval = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/video/job-status?id=${jobId}`);
          const statusData = await statusRes.json();
          if (!statusData.success) return;

          setJobProgress(prev => ({
            ...prev,
            [sIdx]: { progress: statusData.progress || 0, stage: statusData.stage || '...' }
          }));

          if (statusData.status === 'completed') {
            clearInterval(pollInterval);
            const result = statusData.result || {};

            if (result.webViewLink) {
              setRenderedVideos(prev => ({ ...prev, [sIdx]: result.webViewLink }));
            }

            const newSocials = [...generatedAssets.socials];
            newSocials[sIdx] = {
              ...newSocials[sIdx],
              production_notes: {
                ...pNotes,
                ...(result.webViewLink && {
                  video_url: result.webViewLink,
                  video_drive_id: result.driveId,
                  video_download_url: result.downloadUrl
                }),
                ...(result.prompt && { video_prompt: result.prompt }),
                ...(result.perScene && { video_prompt_per_scene: result.perScene })
              }
            };
            await onSave({ ...generatedAssets, socials: newSocials }, true);
            toast({ title: 'Video IA Listo ', description: 'El clip generado con IA ya está disponible.' });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 100, stage: 'Completado' } }));

          } else if (statusData.status === 'failed') {
            clearInterval(pollInterval);
            toast({ variant: 'destructive', title: 'Error de Video IA', description: statusData.error || 'El proceso falló.' });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
          }
        } catch (pollErr) {
          console.error('[Poll IA] Error consultando estado:', pollErr);
        }
      }, 4000);

      setTimeout(() => clearInterval(pollInterval), 20 * 60 * 1000);

    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
      setIsRenderingVideo(null);
      setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
    }
  };


  // Generar video largo (AI Video API long-video, 4–180s en un solo request)
  const handleGenerateLongVideo = async (s: any, sIdx: number) => {
    if (!s) return;

    setIsRenderingVideo(`${sIdx}`);
    setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'En cola...' } }));

    try {
      const accessToken = await ensureGoogleToken({ verifyConnectivity: true });
      if (!accessToken) throw new Error('Se requiere conexión activa con Google Drive para guardar el video.');

      const formato = mapAssetTypeToFormato(s.type);
      const currentSocial = latestAssetsRef.current?.socials?.[sIdx] || s;
      const pNotes = currentSocial.production_notes || s.production_notes || {};
      const selectedCourse = courses?.find((c: any) => c.id === selectedCourseId);
      const effectivePalette = resolveVideoBrandPalette(
        pNotes.brandPaletteId,
        pNotes.brandColors,
        profile,
        selectedCourse
      );
      const resolvedBrandColors = effectivePalette ? {
        name: effectivePalette.name,
        primary: effectivePalette.primary,
        secondary: effectivePalette.secondary,
        accent: effectivePalette.accent,
        outline: effectivePalette.outline
      } : (pNotes.brandColors || null);
      const slides = s.slides || s.scenes || [];

      // Escenas reales tal como las editó el usuario (multi-escena)
      const scenes = slides.map((sl: any) => ({
        segment: sl.segment || sl.segment_label || 'VALOR',
        text: sl.text || '',
        subtitle: sl.subtitle || '',
        voiceover: sl.voiceover || '',
        watermark: sl.watermark || '',
        imageUrl: sl.imageUrl || '',
        duration: Math.max(Number(sl.duration) || 4.5, 2.5)
      }));

      const totalSceneSeconds = scenes.reduce((acc: number, sl: any) => acc + sl.duration, 0);

      // ── ENCOLAR el job en el circuito (responde ~100ms) ──────────────────
      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cursoId: selectedCourseId,
          formato,
          avatar: 'no',
          engine: 'long',
          adnId: pNotes.adnId || '01_CINEMA',
          marketingName: s.marketingName,
          googleToken: accessToken,
          scenes,
          persona: { enabled: pNotes.persona_enabled ?? false, description: pNotes.persona_description || '' },
          subtitles: pNotes.subtitles_enabled ?? true,
          enable_tts: pNotes.enable_tts !== false,
          voiceId: pNotes.voice_id || 'mateo',
          longDuration: Math.max(totalSceneSeconds, 10),
          isSmokeTest: false
        })
      });

      const enqueueData = await res.json();
      if (!res.ok || !enqueueData.success) {
        throw new Error(enqueueData.error || 'No se pudo encolar el video largo.');
      }
      const jobId: string = enqueueData.jobId;

      toast({ title: 'Video Largo en Cola', description: 'AI Video API está generando el video (4–180s). Puedes seguir trabajando.' });

      // ── POLLING: consultar /api/video/job-status cada 4 segundos ─────────
      const pollInterval = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/video/job-status?id=${jobId}`);
          const statusData = await statusRes.json();
          if (!statusData.success) return;

          setJobProgress(prev => ({
            ...prev,
            [sIdx]: { progress: statusData.progress || 0, stage: statusData.stage || '...' }
          }));

          if (statusData.status === 'completed') {
            clearInterval(pollInterval);
            const result = statusData.result || {};

            setRenderedVideos(prev => ({ ...prev, [sIdx]: result.webViewLink }));

            const newSocials = [...generatedAssets.socials];
            newSocials[sIdx] = {
              ...newSocials[sIdx],
              production_notes: {
                ...pNotes,
                video_url: result.webViewLink,
                video_drive_id: result.driveId,
                video_download_url: result.downloadUrl
              }
            };
            await onSave({ ...generatedAssets, socials: newSocials }, true);
            toast({ title: 'Video Largo Listo ', description: `El video de ${result.durationSeconds || ''}s ya está disponible.` });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 100, stage: 'Completado' } }));

          } else if (statusData.status === 'failed') {
            clearInterval(pollInterval);
            toast({ variant: 'destructive', title: 'Error de Video Largo', description: statusData.error || 'El proceso falló.' });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
          }
        } catch (pollErr) {
          console.error('[Poll Long] Error consultando estado:', pollErr);
        }
      }, 4000);

      setTimeout(() => clearInterval(pollInterval), 20 * 60 * 1000);

    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
      setIsRenderingVideo(null);
      setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
    }
  };


  // Generar prompt afinado por ADN + escenas reales para editores externos (Seedance, Veo, Runway, Pika, Wan)
  const handleGeneratePrompt = async (s: any, sIdx: number) => {
    if (!s) return;

    setIsRenderingVideo(`${sIdx}`);
    setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Redactando prompt especializado...' } }));

    try {
      const formato = mapAssetTypeToFormato(s.type);
      const currentSocial = latestAssetsRef.current?.socials?.[sIdx] || s;
      const pNotes = currentSocial.production_notes || s.production_notes || {};
      const selectedCourse = courses?.find((c: any) => c.id === selectedCourseId);
      const effectivePalette = resolveVideoBrandPalette(
        pNotes.brandPaletteId,
        pNotes.brandColors,
        profile,
        selectedCourse
      );
      const resolvedBrandColors = effectivePalette ? {
        name: effectivePalette.name,
        primary: effectivePalette.primary,
        secondary: effectivePalette.secondary,
        accent: effectivePalette.accent,
        outline: effectivePalette.outline
      } : (pNotes.brandColors || null);
      const exportEngine = pNotes.export_engine || 'seedance';
      const slides = s.slides || s.scenes || [];

      // Escenas reales tal como las editó el usuario (multi-escena)
      const scenes = slides.map((sl: any) => ({
        segment: sl.segment || sl.segment_label || 'VALOR',
        text: sl.text || '',
        subtitle: sl.subtitle || '',
        voiceover: sl.voiceover || '',
        watermark: sl.watermark || '',
        imageUrl: sl.imageUrl || '',
        duration: Math.max(Number(sl.duration) || 4.5, 2.5)
      }));

      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cursoId: selectedCourseId,
          formato,
          avatar: 'no',
          engine: 'export',
          exportEngine,
          adnId: pNotes.adnId || '01_CINEMA',
          marketingName: s.marketingName,
          scenes,
          persona: { enabled: pNotes.persona_enabled ?? false, description: pNotes.persona_description || '' },
          subtitles: pNotes.subtitles_enabled ?? true,
          voiceId: pNotes.voice_id || 'mateo',
          isSmokeTest: false
        })
      });

      const enqueueData = await res.json();
      if (!res.ok || !enqueueData.success) {
        throw new Error(enqueueData.error || 'No se pudo encolar la generación del prompt.');
      }
      const jobId: string = enqueueData.jobId;

      toast({ title: 'Prompt en Redacción', description: `Afínando guion con el ADN para ${exportEngine.toUpperCase()}.` });

      const pollInterval = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/video/job-status?id=${jobId}`);
          const statusData = await statusRes.json();
          if (!statusData.success) return;

          setJobProgress(prev => ({
            ...prev,
            [sIdx]: { progress: statusData.progress || 0, stage: statusData.stage || '...' }
          }));

          if (statusData.status === 'completed') {
            clearInterval(pollInterval);
            const result = statusData.result || {};
            const prompt = result.prompt || '';
            const perScene = Array.isArray(result.perScene) ? result.perScene : [];

            updateAsset('socials', sIdx, 'production_notes', {
              ...pNotes,
              video_prompt: prompt,
              video_prompt_scenes: perScene,
              video_prompt_engine: exportEngine
            });

            toast({ title: 'Prompt Listo ', description: `${perScene.length > 1 ? `${perScene.length} escenas listas. ` : ''}Copialo en ${exportEngine.toUpperCase()} (o el editor que uses).` });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 100, stage: 'Prompt generado' } }));
          } else if (statusData.status === 'failed') {
            clearInterval(pollInterval);
            toast({ variant: 'destructive', title: 'Error generando prompt', description: statusData.error || 'El proceso falló.' });
            setIsRenderingVideo(null);
            setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
          }
        } catch (pollErr) {
          console.error('[Poll Prompt] Error consultando estado:', pollErr);
        }
      }, 4000);

      setTimeout(() => clearInterval(pollInterval), 5 * 60 * 1000);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
      setIsRenderingVideo(null);
      setJobProgress(prev => ({ ...prev, [sIdx]: { progress: 0, stage: 'Error' } }));
    }
  };


  // Mapear tipo de asset → formato del circuito (/api/video/generate)
  const mapAssetTypeToFormato = (type: string): string => {
    switch (type) {
      case 'story':
      case 'short_video':
        return '9:16';
      case 'portrait_post':
        return '4:5';
      case 'single_post':
        return '1:1';
      case 'carousel':
        return '4:5';
      default:
        return '9:16';
    }
  };


  const handleGeneratePdf = async (s: any, sIdx: number) => {
    if (!s) return;
    const slides = (s.slides && s.slides.length > 0) ? s.slides : ((s.scenes && s.scenes.length > 0) ? s.scenes : []);
    if (slides.length === 0) return;

    setIsGeneratingPdf(`${sIdx}`);

    try {
      const { initializeFirebase } = await import('@/firebase');
      const { ref, uploadBytes, getDownloadURL } = await import('firebase/storage');
      const { storage } = initializeFirebase();

      // 1. Resolver imágenes si son base64 (de la edición)
      const resolvedSlides = await Promise.all(slides.map(async (sl: any, i: number) => {
        let imageUrl = sl.imageUrl || '';
        if (imageUrl.startsWith('data:')) {
          const blob = await fetch(imageUrl).then(r => r.blob());
          const snap = await uploadBytes(ref(storage, `pdf_tmp/${selectedCourseId}/${sIdx}_${i}.jpg`), blob);
          imageUrl = await getDownloadURL(snap.ref);
        }
        return { ...sl, imageUrl };
      }));

      // 2. Llamar a la API de PDF
      const res = await fetch('/api/pdf/carousel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slides: resolvedSlides,
          marketingName: s.marketingName,
          designTokens: s.designTokens || blueprintData?.designTokens,
          platform: s.platform,
          hook: s.hook,
          caption: s.caption
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Fallo en la generación del PDF');

      // 3. Guardar URL en el asset
      const newSocials = [...generatedAssets.socials];
      newSocials[sIdx] = {
        ...newSocials[sIdx],
        production_notes: {
          ...(newSocials[sIdx].production_notes || {}),
          pdf_url: data.pdfUrl
        }
      };

      const baseAssets = latestAssetsRef.current || generatedAssets;
      const newAssets = { ...baseAssets, socials: newSocials };
      latestAssetsRef.current = newAssets;
      await onSave(newAssets, true);
      toast({ title: 'PDF Generado', description: 'El documento de LinkedIn está listo.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error PDF', description: err.message });
    } finally {
      setIsGeneratingPdf(null);
    }
  };

  const handleDeletePdf = async (sIdx: number) => {
    const s = generatedAssets?.socials?.[sIdx];
    if (!s) return;

    const newSocials = [...generatedAssets.socials];
    newSocials[sIdx] = {
      ...newSocials[sIdx],
      production_notes: {
        ...(newSocials[sIdx].production_notes || {}),
        pdf_url: null
      }
    };

    const newAssets = { ...generatedAssets, socials: newSocials };
    await onSave(newAssets, true);
    toast({ title: 'PDF Eliminado', description: 'Referencia de archivo borrada.' });
  };

  const normalizeWatermark = (value?: string) => {
    if (!value) {
      return '';
    }

    const cleaned = cleanSocialHandle(value);
    if (!cleaned) {
      return '';
    }

    return cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
  };

  const isPlaceholderWatermark = (value?: string) => {
    const normalized = normalizeWatermark(value);
    return normalized.toLowerCase() === '@usuario';
  };

  const resolveWatermarkHandle = (platform?: string, fallbackHandle?: string, currentWatermark?: string) => {
    const socials = profile?.profile?.socials || {};
    const normalizedPlatform = String(platform || '').toLowerCase();
    const platformKey = normalizedPlatform === 'x' ? 'twitter' : normalizedPlatform;
    const rawProfileHandle = socials?.[platformKey];
    const profileHandle = normalizeWatermark(rawProfileHandle);

    if (profileHandle) {
      return profileHandle;
    }

    const normalizedFallback = normalizeWatermark(fallbackHandle);
    if (normalizedFallback && !isPlaceholderWatermark(normalizedFallback)) {
      return normalizedFallback;
    }

    const normalizedCurrent = normalizeWatermark(currentWatermark);
    if (normalizedCurrent && !isPlaceholderWatermark(normalizedCurrent)) {
      return normalizedCurrent;
    }

    return '';
  };

  const handleGenerateBreakdown = async (
    variant: any,
    index: number,
    channel: 'emails' | 'socials' | 'ads',
    selectedLandingIndex: number = -1,
    sceneArchetypeOverride?: InfographicSceneArchetypeOverride,
  ) => {
    // Si hay más de una landing y no hemos elegido, abrimos el selector.
    if ((channel === 'socials' || channel === 'ads' || channel === 'emails') && generatedAssets?.landings && generatedAssets.landings.length > 1 && selectedLandingIndex === -1) {
      setLandingSelectorState({ open: true, variant, index, channel, sceneArchetypeOverride });
      return;
    }

    setIsGeneratingBreakdown(`${channel}-${index}`);
    try {
      const selectedCourse = courses?.find(c => c.id === selectedCourseId);
      const realDirectives = templateDirectives || `Campana para "${selectedCourse?.title}".`;
      
      const realIndex = selectedLandingIndex === -1 ? 0 : selectedLandingIndex;
      const primaryLanding = generatedAssets?.landings?.[realIndex];
      const campaignLandingContext = primaryLanding
        ? `== CONTEXTO DE LA LANDING PAGE DE VENTA ==\nTítulo: "${primaryLanding.headline}"\nSubtítulo: "${primaryLanding.subheadline}"\nLlamado a la acción: "${primaryLanding.ctaText}"\nBeneficios / FAQs: ${primaryLanding.faqs?.map((f: any) => f.question).join(', ') || 'N/A'}`
        : '';
      const courseContext = selectedCourse
        ? `== PRODUCTO Y LANDING VINCULADA ==\nCurso o programa: "${selectedCourse.title || ''}"\nDescripción: ${selectedCourse.description || 'N/A'}\nPúblico objetivo: ${targetAudience || selectedCourse.targetAudience || 'N/A'}`
        : '';
      const landingContext = [campaignLandingContext, courseContext].filter(Boolean).join('\n\n') ||
        'No hay contexto de landing disponible. Generar el contenido usando la información de la campaña.';
        
      const effectiveAdnId = variant.production_notes?.adnId || variant.adnId || '01_CINEMA';
      const variantWithAdn = {
        ...variant,
        adnId: effectiveAdnId,
        production_notes: {
          ...(variant.production_notes || {}),
          adnId: effectiveAdnId
        }
      };

      const mentorUid = profile?.uid || (courses?.find((c: any) => c.id === selectedCourseId) as any)?.mentorId || '';
      const mentorRole = profile?.role || (profile?.isMentor ? 'mentor' : (profile?.isAdmin ? 'admin' : 'mentor'));
      const pieceLanguage = variant.language || coordinationPlan?.language || courses?.find((c: any) => c.id === selectedCourseId)?.language || 'es-AR';

      // Rama dedicada para Infografías Animadas HTML: usa /api/infographics/generate-content y carga gancho, cuerpo y escenas infográficas
      if (channel === 'socials' && variant.production_notes?.video_engine === 'infographic') {
        const idToken = await authUser?.getIdToken?.();
        if (!idToken) {
          throw new Error('Iniciá sesión para generar contenido infográfico con IA.');
        }
        const existingSlides = (variant.slides?.length ? variant.slides : variant.scenes) || [];
        const sceneCount = Math.max(1, Math.min(5, existingSlides.length || 1));
        const existingArchetypes = resolveInfographicReelArchetypes(
          existingSlides
            .slice(0, sceneCount)
            .map((sl: any) => sl?.infographicSpec?.archetype),
          resolveDefaultReelSequence(sceneCount),
          sceneArchetypeOverride,
        );
        const targetArchetype =
          existingArchetypes[0] ||
          variant.production_notes?.infographic_archetype ||
          'hero_spotlight';

        const appOrigin = (
          process.env.NEXT_PUBLIC_APP_URL ||
          (typeof window !== 'undefined' ? window.location.origin : 'https://fastoria.com.ar')
        ).replace(/\/+$/, '');
        const includeLanding = variant.includeLandingUrl ?? (variant.landingId !== 'mentor');
        const includeMentor = variant.includeMentorUrl ?? (variant.landingId === 'mentor');
        const matchedLanding =
          normalizedLandingsList.find((l) => l.id === variant.landingId) ||
          normalizedLandingsList[realIndex] ||
          normalizedLandingsList[0];
        const rawLandingPath =
          variant.landingUrl ||
          matchedLanding?.url ||
          (blueprintData?.salesPageId ? `/v/${blueprintData.salesPageId}` : '') ||
          (selectedCourseId ? `/v/${selectedCourseId}` : '');
        const resolvedLandingUrl =
          includeLanding && rawLandingPath
            ? rawLandingPath.startsWith('http')
              ? rawLandingPath
              : `${appOrigin}${rawLandingPath.startsWith('/') ? '' : '/'}${rawLandingPath}`
            : undefined;
        const resolvedMentorUrl =
          includeMentor && profile?.username
            ? `${appOrigin}/tutor/${profile.username}`
            : undefined;

        const infoRes = await fetch('/api/infographics/generate-content', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            courseTitle: selectedCourse?.title || variant.marketingName || 'Programa de formación',
            landingContext,
            targetAudience: targetAudience || selectedCourse?.targetAudience || '',
            funnelPhase: variant.funnelPhase || variant.marketingName || 'Captación y diagnóstico',
            archetype: targetArchetype,
            sceneArchetypes: existingArchetypes,
            sceneCount,
            pieceContext: [
              `Regenerar el Reel completo como una sola narrativa coherente de ${sceneCount} escenas.`,
              variant.marketingName ? `Pieza: ${variant.marketingName}.` : '',
              variant.funnelPhase ? `Fase del embudo: ${variant.funnelPhase}.` : '',
              variant.funnelAction ? `Objetivo: ${variant.funnelAction}.` : '',
            ].filter(Boolean).join(' '),
            language: pieceLanguage,
            landingUrl: resolvedLandingUrl,
            mentorUrl: resolvedMentorUrl,
          }),
        });
        const infoJson = await infoRes.json();
        if (!infoRes.ok || !infoJson.success || !infoJson.data) {
          throw new Error(infoJson.error || 'No se pudo redactar la infografía con IA.');
        }

        const generatedScenes = requireCompleteInfographicReel(
          Array.isArray(infoJson.data.scenes) ? infoJson.data.scenes : [],
          sceneCount,
        );
        const fallbackHeroImg = selectedCourse?.imageUrl || selectedCourse?.heroImage || '';
        const sharedBg =
          variant.production_notes?.shared_background_image_url ||
          existingSlides.find((sl: any) => sl?.infographicSpec?.backgroundImageUrl)?.infographicSpec?.backgroundImageUrl ||
          '';
        const sharedOverlay = variant.production_notes?.shared_background_overlay;
        const sharedImgStyle = variant.production_notes?.shared_image_style;
        const sharedLogo = variant.production_notes?.shared_show_logo;
        const roles = resolveNarrativeRolesForSequence(generatedScenes.length || 1);
        const mappedInfoSlides = generatedScenes.map((spec: any, idx: number) => {
          const prevSpec = existingSlides[idx]?.infographicSpec;
          const role = roles[idx] || spec.sceneRole || 'standalone';
          const mergedSpec = {
            ...spec,
            sceneRole: role,
            sceneIndex: generatedScenes.length > 1 ? idx + 1 : undefined,
            sceneTotal: generatedScenes.length > 1 ? generatedScenes.length : undefined,
            ...(sharedBg || prevSpec?.backgroundImageUrl
              ? { backgroundImageUrl: sharedBg || prevSpec?.backgroundImageUrl }
              : {}),
            ...(sharedOverlay !== undefined
              ? { backgroundOverlayOpacity: sharedOverlay }
              : prevSpec?.backgroundOverlayOpacity !== undefined
                ? { backgroundOverlayOpacity: prevSpec.backgroundOverlayOpacity }
                : {}),
            ...(prevSpec?.heroImageUrl || fallbackHeroImg
              ? { heroImageUrl: prevSpec?.heroImageUrl || fallbackHeroImg }
              : {}),
            ...(sharedImgStyle || prevSpec?.imageStyle
              ? { imageStyle: sharedImgStyle || prevSpec?.imageStyle }
              : {}),
            ...(sharedLogo !== undefined
              ? { showLogo: Boolean(sharedLogo) }
              : prevSpec?.showLogo !== undefined
                ? { showLogo: prevSpec.showLogo }
                : {}),
          };
          return {
            segment: role === 'hook' || role === 'standalone' ? 'GANCHO' : role === 'cta' ? 'CTA' : 'VALOR',
            sceneType: 'infographic',
            infographicSpec: mergedSpec,
            title: mergedSpec.hook,
            text: mergedSpec.hook,
            subtitle: '',
            watermark: '',
            voiceover: '',
            duration: Math.max(3, Math.min(12, Number(mergedSpec.durationSec) || 6)),
            imageUrl: '',
          };
        });

        const baseAssets = latestAssetsRef.current || generatedAssets;
        const newSocials = [...(baseAssets?.socials || [])];
        newSocials[index] = {
          ...(newSocials[index] || variant),
          ...(matchedLanding?.id && !newSocials[index]?.landingId ? { landingId: matchedLanding.id } : {}),
          ...(rawLandingPath ? { landingUrl: rawLandingPath } : {}),
          language: pieceLanguage,
          hook: infoJson.data.hook || mappedInfoSlides[0]?.text || '',
          caption: infoJson.data.caption || '',
          slides: mappedInfoSlides,
          scenes: mappedInfoSlides,
          isGenerated: true,
          production_notes: {
            ...(newSocials[index]?.production_notes || variant.production_notes || {}),
            video_engine: 'infographic',
            enable_tts: false,
            infographic_archetype: mappedInfoSlides[0]?.infographicSpec?.archetype || targetArchetype,
          },
        };
        const newAssets = { ...baseAssets, socials: newSocials };
        latestAssetsRef.current = newAssets;
        onSave(newAssets, true);
        toast({
          title: 'Infografía Generada con IA',
          description: 'Gancho, cuerpo y estructura visual actualizados y guardados.',
        });
        return;
      }

      const breakdown = await generateVariantContent(
        variantWithAdn, 
        realDirectives, 
        selectedCourse?.title || '', 
        selectedCourse?.description || '', 
        selectedCourse?.targetAudience || '', 
        (campaignMission as any) || 'venta',
        landingContext,
        undefined,
        mentorUid,
        mentorRole,
        pieceLanguage
      );
      if (channel === 'socials') {
        const sourceArray = (breakdown.scenes && breakdown.scenes.length > 0) ? breakdown.scenes : (breakdown.slides || []);
        const currentPlatform = generatedAssets?.socials?.[index]?.platform || variant.platform;
        const mappedScenes = sourceArray.map((s: any, i: number) => ({
          segment: s.segment_label || 'VALOR',
          title: s.title || '',
          text: s.text || '',
          subtitle: s.subtitle || '',
          watermark: resolveWatermarkHandle(currentPlatform, variant.handle, s.watermark),
          voiceover: s.voiceover || '',
          description: s.description || s.imageUrl || '',
          duration: Math.max(Number(s.duration) || 4.5, 2.5),
          imageUrl: (s.imageUrl?.startsWith('http') ? s.imageUrl : '') || variant.slides?.[i]?.imageUrl || '',
          subject_action: s.subject_action || '',
          camera_movement: s.camera_movement || '',
          framing: s.framing || '',
          lighting: s.lighting || ''
        }));
        const newSocials = [...generatedAssets.socials];
        newSocials[index] = { 
          ...newSocials[index], 
          adnId: effectiveAdnId,
          language: pieceLanguage,
          production_notes: {
            ...(newSocials[index]?.production_notes || {}),
            adnId: effectiveAdnId
          },
          slides: mappedScenes, 
          scenes: mappedScenes,
          hook: breakdown.hook, 
          caption: breakdown.caption 
        };
        const newAssets = { ...generatedAssets, socials: newSocials };
        onSave(newAssets, true);
      }
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error de Generación',
        description: error.message || 'Error al generar desglose.'
      });
    } finally { setIsGeneratingBreakdown(null); }
  };

  const handleGenerateEmail = async (email: any, eIdx: number) => {
    setIsGeneratingBreakdown(`emails-${eIdx}`);
    try {
      const selectedCourse = courses?.find(c => c.id === selectedCourseId);
      const realDirectives = templateDirectives || `Campaña para "${selectedCourse?.title}".`;
      const mentorUid = profile?.uid || (courses?.find((c: any) => c.id === selectedCourseId) as any)?.mentorId || '';
      const mentorRole = profile?.role || (profile?.isMentor ? 'mentor' : (profile?.isAdmin ? 'admin' : 'mentor'));

      const emailBreakdown = await generateEmailContent({
        variant: email,
        directives: realDirectives,
        courseTitle: selectedCourse?.title || '',
        courseDescription: selectedCourse?.description || '',
        targetAudience: selectedCourse?.targetAudience || '',
        mentorName: profile?.profile?.fullName || profile?.profile?.firstName || profile?.displayName || 'Mentor Experto',
        mentorBio: profile?.profile?.bio,
        mentorSocials: profile?.profile?.socials,
        mission: (campaignMission as any) || 'venta',
        uid: mentorUid,
        role: mentorRole
      });
      const newEmails = [...(generatedAssets?.emails || [])];
      newEmails[eIdx] = {
        ...newEmails[eIdx],
        marketingName: emailBreakdown.marketingName || email.marketingName,
        subject: emailBreakdown.subject,
        preheader: emailBreakdown.preheader,
        body: emailBreakdown.body
      };
      const newAssets = { ...generatedAssets, emails: newEmails };
      onSave(newAssets, true);
      toast({ title: 'Correo Generado', description: 'Asunto, preheader y cuerpo redactados.' });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error de Generación',
        description: error.message || 'Error al generar el correo.'
      });
    } finally { setIsGeneratingBreakdown(null); }
  };

  const handleGenerateAds = async (ad: any, aIdx: number) => {
    setIsGeneratingBreakdown(`ads-${aIdx}`);
    try {
      const selectedCourse = courses?.find(c => c.id === selectedCourseId);
      const realDirectives = templateDirectives || `Campaña para "${selectedCourse?.title}".`;
      const mentorUid = profile?.uid || (courses?.find((c: any) => c.id === selectedCourseId) as any)?.mentorId || '';
      const mentorRole = profile?.role || (profile?.isMentor ? 'mentor' : (profile?.isAdmin ? 'admin' : 'mentor'));

      const adBreakdown = await generateAdsContent({
        variant: ad,
        directives: realDirectives,
        courseTitle: selectedCourse?.title || '',
        courseDescription: selectedCourse?.description || '',
        targetAudience: selectedCourse?.targetAudience || '',
        mentorName: profile?.profile?.fullName || profile?.profile?.firstName || profile?.displayName || 'Mentor Experto',
        mission: (campaignMission as any) || 'venta',
        uid: mentorUid,
        role: mentorRole
      });
      const newAds = [...(generatedAssets?.ads || [])];
      newAds[aIdx] = {
        ...newAds[aIdx],
        marketingName: adBreakdown.marketingName || ad.marketingName,
        headlines: adBreakdown.headlines,
        descriptions: adBreakdown.descriptions,
        keywords: adBreakdown.keywords
      };
      const newAssets = { ...generatedAssets, ads: newAds };
      onSave(newAssets, true);
      toast({ title: 'Anuncio Generado', description: 'Titulares, descripciones y keywords redactados.' });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error de Generación',
        description: error.message || 'Error al generar el anuncio.'
      });
    } finally { setIsGeneratingBreakdown(null); }
  };

  if (!generatedAssets) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4 bg-muted rounded-lg border-2 border-dashed border-border">
        <Loader2 className="h-12 w-12 text-primary animate-spin" />
        <div className="text-center">
          <h3 className="text-xl font-bold text-foreground">Cargando contenidos del Pack...</h3>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10 animate-in fade-in">
      <Tabs defaultValue="social" className="w-full">

        <TabsContent value="email">
          <EmailChannelEditor
            emails={generatedAssets?.emails || []}
            activeEmailIdx={activeEmailIdx}
            setActiveEmailIdx={setActiveEmailIdx}
            normalizedLandingsList={normalizedLandingsList}
            isGeneratingBreakdown={isGeneratingBreakdown}
            onGenerateEmail={handleGenerateEmail}
            updateAsset={updateAsset}
          />
        </TabsContent>

        <TabsContent value="social">
          <SocialChannelEditor
            generatedAssets={generatedAssets}
            updateAsset={updateAsset}
            onSave={onSave}
            dynamicAdns={dynamicAdns}
            newPieceConfig={newPieceConfig}
            setNewPieceConfig={setNewPieceConfig}
            showSocialConfigurator={showSocialConfigurator}
            setShowSocialConfigurator={setShowSocialConfigurator}
            handleDownloadVideo={handleDownloadVideo}
            isRenderingVideo={isRenderingVideo}
            renderedVideos={renderedVideos}
            jobProgress={jobProgress}
            isGeneratingBreakdown={isGeneratingBreakdown}
            handleGenerateBreakdown={handleGenerateBreakdown}
            handleGenerateVideo={handleGenerateVideo}
            handleBatchGenerateLocal={handleBatchGenerateLocal}
            batchLocalProgress={batchLocalProgress}
            handleGenerateVideoIA={handleGenerateVideoIA}
            handleGenerateLongVideo={handleGenerateLongVideo}
            handleGeneratePrompt={handleGeneratePrompt}
            handleDeleteVideo={handleDeleteVideo}
            handleGeneratePdf={handleGeneratePdf}
            handleDeletePdf={handleDeletePdf}
            isGeneratingPdf={isGeneratingPdf}
            selectedCourseId={selectedCourseId}
            courses={courses}
            allTags={allTags}
            coordinationPlan={coordinationPlan}
            blueprintData={blueprintData}
            googleToken={googleToken}
            ensureGoogleToken={ensureGoogleToken}
            normalizedLandingsList={normalizedLandingsList}
            profile={profile}
          />
        </TabsContent>

        <TabsContent value="ads">
          <AdsChannelEditor
            ads={generatedAssets?.ads || []}
            activeAdsIdx={activeAdsIdx}
            setActiveAdsIdx={setActiveAdsIdx}
            normalizedLandingsList={normalizedLandingsList}
            isGeneratingBreakdown={isGeneratingBreakdown}
            onGenerateAds={handleGenerateAds}
            updateAsset={updateAsset}
          />
        </TabsContent>
      </Tabs>
      {/* Selector de Landing Base */}
      <LandingSelectorDialog
        state={landingSelectorState}
        landings={generatedAssets?.landings || []}
        onClose={() => setLandingSelectorState(null)}
        onSelect={(variant, index, channel, landingIdx) => {
          setLandingSelectorState(null);
          handleGenerateBreakdown(variant, index, channel, landingIdx, landingSelectorState?.sceneArchetypeOverride);
        }}
      />
    </div>
  );
}
