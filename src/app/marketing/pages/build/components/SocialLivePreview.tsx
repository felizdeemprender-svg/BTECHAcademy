'use client';

import { useState, useEffect, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Instagram, Twitter, Linkedin, Circle, RotateCcw } from 'lucide-react';
import { InfographicStage } from '@/components/infographics/InfographicStage';
import {
  createDefaultInfographicSpec,
  resolveInfographicAspectRatioForSocial,
  resolveInfographicBrandFromSystem,
  resolveNarrativeRolesForSequence,
} from '@/domain/infographics/types';
import { splitKineticPhrase, splitSubtitlePhases } from '@/lib/video/text-splitter';
import { ADN_FALLBACK_IMAGES } from '@/app/marketing/build/constants';
import { cleanCssColor, resolveVideoBrandPalette } from '@/lib/video/brand-palettes';

const TikTokIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
  </svg>
);

const PlatformIcon = ({ platform, className }: { platform: string, className?: string }) => {
  if (platform?.toLowerCase() === 'instagram') return <Instagram className={className} />;
  if (platform?.toLowerCase() === 'twitter' || platform?.toLowerCase() === 'x') return <Twitter className={className} />;
  if (platform?.toLowerCase() === 'tiktok') return <TikTokIcon className={className} />;
  if (platform?.toLowerCase() === 'linkedin') return <Linkedin className={className} />;
  return <Circle className={className} />;
};

export function resolveCssFont(
  fontFile?: string,
  styleBold?: boolean | number,
  styleItalic?: boolean | number
): { fontFamily: string; fontWeight: string; fontStyle?: string; letterSpacing?: string } {
  const font = (fontFile || '').trim().toLowerCase();

  if (font.includes('bebas')) {
    return {
      fontFamily: '"ADN-BebasNeue", "Bebas Neue", Impact, sans-serif',
      fontWeight: '400',
      letterSpacing: '0.05em'
    };
  }
  if (font.includes('montserrat')) {
    return {
      fontFamily: '"ADN-Montserrat", "Montserrat", sans-serif',
      fontWeight: '900',
      letterSpacing: '-0.02em'
    };
  }
  if (font.includes('impact')) {
    return {
      fontFamily: '"ADN-Impact", Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif',
      fontWeight: '900',
      letterSpacing: '0.04em'
    };
  }
  if (font.includes('georgia')) {
    return {
      fontFamily: '"ADN-Georgia", Georgia, serif',
      fontWeight: '700',
      fontStyle: styleItalic ? 'italic' : 'normal'
    };
  }
  if (font.includes('trebuc')) {
    return {
      fontFamily: '"ADN-Trebuchet", "Trebuchet MS", "Lucida Sans Unicode", sans-serif',
      fontWeight: '800'
    };
  }
  if (font.includes('calibri')) {
    return {
      fontFamily: '"ADN-Calibri", Calibri, Candara, Segoe, sans-serif',
      fontWeight: styleBold ? '700' : '400',
      fontStyle: styleItalic ? 'italic' : 'normal'
    };
  }
  if (font.includes('arialbd') || font.includes('arial-bold')) {
    return {
      fontFamily: '"ADN-Arial", Arial, sans-serif',
      fontWeight: '700'
    };
  }
  if (font.includes('arial')) {
    return {
      fontFamily: '"ADN-Arial", Arial, sans-serif',
      fontWeight: styleBold ? '700' : '400'
    };
  }
  if (font.includes('inter-black') || font.includes('black')) {
    return {
      fontFamily: '"ADN-Inter-Black", "Inter", sans-serif',
      fontWeight: '900'
    };
  }
  if (font.includes('inter-extrabold') || font.includes('extrabold')) {
    return {
      fontFamily: '"ADN-Inter-ExtraBold", "Inter", sans-serif',
      fontWeight: '800'
    };
  }
  if (font.includes('inter-bold') || font.includes('bold')) {
    return {
      fontFamily: '"ADN-Inter-Bold", "Inter", sans-serif',
      fontWeight: '700'
    };
  }
  if (font.includes('inter-semibold') || font.includes('semibold')) {
    return {
      fontFamily: '"ADN-Inter-SemiBold", "Inter", sans-serif',
      fontWeight: '600'
    };
  }
  if (font.includes('inter-medium') || font.includes('medium')) {
    return {
      fontFamily: '"ADN-Inter-Medium", "Inter", sans-serif',
      fontWeight: '500'
    };
  }
  if (font.includes('inter-light') || font.includes('light')) {
    return {
      fontFamily: '"ADN-Inter-Light", "Inter", sans-serif',
      fontWeight: '300'
    };
  }
  if (font.includes('inter-regular') || font.includes('regular') || font.includes('inter')) {
    return {
      fontFamily: '"ADN-Inter-Regular", "Inter", sans-serif',
      fontWeight: '400'
    };
  }

  return {
    fontFamily: '"Inter", system-ui, sans-serif',
    fontWeight: styleBold ? '700' : '400'
  };
}

interface SocialLivePreviewProps {
  social: any;
  tokens?: any;
  adn?: any; // Nueva prop: Configuración del ADN seleccionado
  profile?: any;
  course?: any;
}

export function SocialLivePreview({ social, tokens, adn, profile, course }: SocialLivePreviewProps) {
  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const [infographicReplayKey, setInfographicReplayKey] = useState(0);
  const isCarousel = social.type === 'carousel' || social.type === 'thread' || social.type === 'document';
  const isVertical = social.type === 'story' || social.type === 'short_video';
  const isPortrait = social.type === 'portrait_post' || (isCarousel && social.platform === 'instagram');
  const sourceItems = (social.slides && social.slides.length > 0) ? social.slides : ((social.scenes && social.scenes.length > 0) ? social.scenes : []);
  const slides = sourceItems.length > 0 ? sourceItems : [{ text: social.hook || '', imageUrl: '', segment_label: 'GANCHO' }];
  const slide = slides[currentSlideIdx] || slides[0] || { text: social.hook || '', segment_label: 'GANCHO' };
  const isInfographicSlide =
    social.production_notes?.video_engine === 'infographic' ||
    slide?.sceneType === 'infographic' ||
    Boolean(slide?.infographicSpec);
  const infographicAspect = resolveInfographicAspectRatioForSocial(social);
  const isInfographicPiece = social.production_notes?.video_engine === 'infographic';
  const infoRoles = resolveNarrativeRolesForSequence(slides.length || 1);
  const sharedBgUrl =
    social.production_notes?.shared_background_image_url ??
    slides.find((it: any) => it?.infographicSpec?.backgroundImageUrl)?.infographicSpec?.backgroundImageUrl ??
    '';
  const sharedOverlay =
    typeof social.production_notes?.shared_background_overlay === 'number'
      ? social.production_notes.shared_background_overlay
      : undefined;
  const sharedShowLogo =
    social.production_notes?.shared_show_logo !== undefined
      ? Boolean(social.production_notes.shared_show_logo)
      : undefined;
  const baseInfographicSpec =
    slide?.infographicSpec ||
    createDefaultInfographicSpec(social.production_notes?.infographic_archetype || 'hero_spotlight', {
      hook: slide?.text || social.hook || 'Construí tu sistema paso a paso',
      heroImageUrl: slide?.imageUrl || course?.imageUrl || course?.heroImage || '',
    });
  const infographicSpec = isInfographicPiece
    ? {
        ...baseInfographicSpec,
        sceneRole: infoRoles[currentSlideIdx] || baseInfographicSpec.sceneRole || 'standalone',
        sceneIndex: slides.length > 1 ? currentSlideIdx + 1 : undefined,
        sceneTotal: slides.length > 1 ? slides.length : undefined,
        ...(sharedBgUrl ? { backgroundImageUrl: sharedBgUrl } : {}),
        ...(sharedOverlay !== undefined ? { backgroundOverlayOpacity: sharedOverlay } : {}),
        ...(sharedShowLogo !== undefined ? { showLogo: sharedShowLogo } : {}),
      }
    : baseInfographicSpec;
  const infographicBrand =
    social.production_notes?.infographic_brand ||
    resolveInfographicBrandFromSystem({
      visualStyleId:
        social.production_notes?.campaign_infographic_style_id ||
        social.production_notes?.infographic_style_id,
      brandName: social.production_notes?.infographic_brand_name,
      profile,
      course,
      fallbackBrandColors: social.production_notes?.brandColors,
      logoUrlOverride: tokens?.logoUrl,
    });

  const [activePhaseIdx, setActivePhaseIdx] = useState(0);

  // Reiniciar fase al cambiar de escena/lámina
  useEffect(() => {
    setActivePhaseIdx(0);
  }, [currentSlideIdx, slide.text, slide.subtitle]);

  const slideDuration = parseFloat(slide.duration) || 4.5;
  const rawTitle = slide.title || slide.text || social.hook || 'Escribe el texto aquí...';
  const rawSub = slide.subtitle || '';

  const titleBlocks = useMemo(() => splitKineticPhrase(rawTitle, slideDuration), [rawTitle, slideDuration]);
  const subBlocks = useMemo(() => splitSubtitlePhases(rawSub, slideDuration, titleBlocks), [rawSub, slideDuration, titleBlocks]);

  const maxPhases = Math.max(titleBlocks.length, subBlocks.length, 1);
  const currentPhase = Math.min(activePhaseIdx, maxPhases - 1);

  const currentTitleBlock = titleBlocks[currentPhase] || titleBlocks[0] || { text: rawTitle };
  const currentSubBlock = subBlocks[currentPhase] || subBlocks[0] || { text: rawSub };
  
  // Determinar reglas del ADN para el segmento actual (Modular 2.0 y Legado 1.0)
  const segmentKey = slide.segment_label || (currentSlideIdx === 0 ? 'GANCHO' : currentSlideIdx === slides.length - 1 ? 'CTA' : 'VALOR');
  const typoEngine = adn?.typography_engine || adn?.typography;
  const segmentTypo = typoEngine?.segment_styles?.[segmentKey] || typoEngine?.segment_styles?.GANCHO || {};
  const typoText = segmentTypo.text || {};
  const typoSub = segmentTypo.subtitle || {};

  const adnBase = adn?.ffmpeg_rules?.default || {};
  const adnOverride = adn?.ffmpeg_rules?.[segmentKey] || {};
  const activeRules = { ...adnBase, ...adnOverride };

  const rawFontName = typoText.fontName || activeRules.fontFamily || 'Inter-Bold.ttf';
  const titleFontCss = resolveCssFont(rawFontName, typoText.bold, typoText.italic);
  const subFontCss = resolveCssFont(typoSub.fontName || rawFontName, typoSub.bold, typoSub.italic);

  // Utilidad para convertir FFmpeg color (black@0.5) a CSS rgba
  const ffColorToCss = (ffCol: string, brandColor?: string) => {
    if (!ffCol) return 'transparent';
    const base = ffCol.replace('{brandColor}', brandColor || '#760464');
    return cleanCssColor(base, 'transparent');
  };

  const fontName = activeRules.fontFamily?.replace('.ttf', '') || 'Inter';
  const boxBg = ffColorToCss(activeRules.boxcolor_alpha, tokens?.primary);
  const shadow = activeRules.shadowcolor ? `${activeRules.shadowx || 2}px ${activeRules.shadowy || 2}px 8px ${ffColorToCss(activeRules.shadowcolor)}` : 'none';

  const hasMentor = social.includeMentorUrl ?? (social.landingId === 'mentor');
  const hasLanding = social.includeLandingUrl ?? (social.landingId !== 'mentor');

  // Resolución integral de paleta de colores para el emulador
  const paletteId = social.production_notes?.brandPaletteId;
  const pBrandColors = social.production_notes?.brandColors;
  const resolvedPalette = resolveVideoBrandPalette(paletteId, pBrandColors);

  // Colores nativos limpios según el segmento activo del ADN
  const adnTitleColor = cleanCssColor(typoText.primaryColor) || (activeRules.fontcolor === 'black' ? '#000000' : '#FFFFFF');
  const adnSubColor = cleanCssColor(typoSub.primaryColor) || '#E5E5E5';
  const adnAccentColor = cleanCssColor(typoText.accentColor) || cleanCssColor(typoSub.accentColor) || cleanCssColor(segmentTypo.accentColor) || cleanCssColor(typoText.primaryColor) || '#FFD700';

  // Si se seleccionó una paleta de marca (distinta de ADN preset)
  const isBrandPreset = !!(paletteId && paletteId !== 'adn');

  const effectiveTitleColor = isBrandPreset
    ? (resolvedPalette?.primary || pBrandColors?.primary || tokens?.primary || adnTitleColor)
    : (cleanCssColor(pBrandColors?.primary) || adnTitleColor);

  const effectiveAccentColor = isBrandPreset
    ? (resolvedPalette?.accent || pBrandColors?.accent || tokens?.accent || adnAccentColor)
    : (cleanCssColor(pBrandColors?.accent) || adnAccentColor);

  const effectiveSubColor = isBrandPreset
    ? (resolvedPalette?.secondary || pBrandColors?.secondary || adnSubColor)
    : (cleanCssColor(pBrandColors?.secondary) || adnSubColor);

  const renderEmphasizedText = (rawText: string, defaultColor?: string) => {
    if (!rawText) return null;
    const parts = rawText.split(/\*([^*]+)\*/g);
    return parts.map((part, idx) => {
      if (idx % 2 === 1) {
        return (
          <span
            key={idx}
            className="inline-block transform scale-105 font-black"
            style={{ 
              color: effectiveAccentColor,
              textShadow: '0 2px 4px rgba(0,0,0,0.9), 0 0 10px rgba(0,0,0,0.8), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
            }}
          >
            {part}
          </span>
        );
      }
      return (
        <span 
          key={idx} 
          style={{ 
            color: defaultColor || effectiveTitleColor,
            textShadow: '0 2px 4px rgba(0,0,0,0.9), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
          }}
        >
          {part}
        </span>
      );
    });
  };

  // Construct the preview URL for the linked landing
  const landingUrl = social.landingUrl
    ? social.landingUrl
    : (social.landingId && social.landingId !== 'mentor'
        ? `/v/${social.landingId.split('-')[0]}`
        : (social.landingIdx !== undefined ? `landing-${social.landingIdx + 1}.html` : 'link_en_bio'));

  useEffect(() => {
    if (currentSlideIdx >= slides.length) setCurrentSlideIdx(0);
  }, [slides.length]);
  
  const displayImageUrl = slide.imageUrl || social.imageUrl || social.sampleImageUrl || (adn?.id ? ADN_FALLBACK_IMAGES[adn.id] : undefined) || 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1080&q=80';

  return (
    <div className="sticky top-10 space-y-6">
      {/* Estilos de Tipografías de ADN y Animaciones Inyectados */}
      <style dangerouslySetInnerHTML={{ __html: `
        @font-face {
          font-family: 'ADN-BebasNeue';
          src: url('/fonts/BebasNeue-Regular.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Montserrat';
          src: url('/fonts/Montserrat.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Impact';
          src: url('/fonts/impact.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Georgia';
          src: url('/fonts/georgia.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Trebuchet';
          src: url('/fonts/trebucbd.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Calibri';
          src: url('/fonts/calibri.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Arial';
          src: url('/fonts/arialbd.ttf') format('truetype');
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-Black';
          src: url('/fonts/Inter-Black.ttf') format('truetype');
          font-weight: 900;
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-ExtraBold';
          src: url('/fonts/Inter-ExtraBold.ttf') format('truetype');
          font-weight: 800;
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-Bold';
          src: url('/fonts/Inter-Bold.ttf') format('truetype');
          font-weight: 700;
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-SemiBold';
          src: url('/fonts/Inter-SemiBold.ttf') format('truetype');
          font-weight: 600;
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-Medium';
          src: url('/fonts/Inter-Medium.ttf') format('truetype');
          font-weight: 500;
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-Light';
          src: url('/fonts/Inter-Light.ttf') format('truetype');
          font-weight: 300;
          font-display: swap;
        }
        @font-face {
          font-family: 'ADN-Inter-Regular';
          src: url('/fonts/Inter-Regular.ttf') format('truetype');
          font-weight: 400;
          font-display: swap;
        }
        @keyframes typewriter {
          from { width: 0; }
          to { width: 100%; }
        }
        @keyframes kineticIn {
          0% { transform: scale(0.5) rotate(-10deg); opacity: 0; }
          70% { transform: scale(1.1) rotate(3deg); }
          100% { transform: scale(1) rotate(0); opacity: 1; }
        }
        @keyframes slideIn {
          from { transform: translateX(100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .animate-typewriter {
          overflow: hidden;
          white-space: pre-wrap;
          animation: typewriter 1.5s steps(40, end);
        }
        .animate-kinetic {
          animation: kineticIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .animate-slide-custom {
          animation: slideIn 0.5s ease-out;
        }
      `}} />

      <div className="flex items-center justify-between px-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-border flex items-center justify-center border">
            <PlatformIcon platform={social.platform || 'Instagram'} className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase text-foreground leading-none">{social.platform || 'Red Social'}</p>
            <p className="text-[8px] font-bold text-muted-foreground uppercase tracking-tighter">{social.type?.replace('_', ' ')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {slides.length > 1 && !isCarousel && (
            <div className="flex items-center gap-1">
              {slides.map((_: any, i: number) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCurrentSlideIdx(i)}
                  className={cn(
                    'h-5 px-2 rounded-md text-[9px] font-bold border transition-colors',
                    i === currentSlideIdx
                      ? 'bg-primary text-white border-primary'
                      : 'bg-card text-muted-foreground border-border hover:text-foreground'
                  )}
                >
                  E{i + 1}
                </button>
              ))}
            </div>
          )}
          {isInfographicSlide && (
            <button
              type="button"
              onClick={() => setInfographicReplayKey((k) => k + 1)}
              className="inline-flex items-center gap-1 h-6 px-2 rounded-md bg-card border border-border text-[10px] font-semibold text-foreground hover:bg-muted"
              title="Reiniciar animación de infografía"
            >
              <RotateCcw className="h-3 w-3" />
              Replay
            </button>
          )}
          {isCarousel && <Badge className="bg-success text-white border-none text-[8px] font-black uppercase h-5">{slides.length} PLACAS</Badge>}
        </div>
      </div>

      {isInfographicSlide ? (
        <div
          className={cn(
            'relative mx-auto rounded-xl overflow-hidden border-[10px] border-white bg-muted flex items-center justify-center transition-[width,height] duration-300',
            infographicAspect === '9:16'
              ? 'w-[300px] h-[533px]'
              : infographicAspect === '4:5'
                ? 'w-[320px] h-[400px]'
                : infographicAspect === '1:1'
                  ? 'w-[320px] h-[320px]'
                  : 'w-[380px] h-[222px]'
          )}
        >
          <InfographicStage
            spec={infographicSpec}
            brand={infographicBrand}
            aspectRatio={infographicAspect}
            mode="live"
            loop={true}
            scale={
              infographicAspect === '9:16'
                ? 280 / 1080
                : infographicAspect === '16:9'
                  ? 360 / 1920
                  : 300 / 1080
            }
            replayKey={infographicReplayKey}
          />
        </div>
      ) : (
      <div className={cn(
          "relative mx-auto rounded-xl overflow-hidden border-[10px] border-white bg-muted transition-[width,height,border-color] duration-300 ease-out group/mockup",
          isVertical ? "aspect-[9/16] w-full max-w-[320px]" : 
          isPortrait ? "aspect-[4/5] w-full max-w-[360px]" : "aspect-square w-full"
        )}
      >
        {isCarousel && (
          <>
            <div className="absolute inset-0 translate-x-3 translate-y-3 bg-border rounded-lg z-0 shadow-sm border border-border" />
            <div className="absolute inset-0 translate-x-1.5 translate-y-1.5 bg-border rounded-lg z-0 shadow-sm border border-muted-foreground" />
          </>
        )}

        <div className="absolute inset-0 z-10 flex flex-col bg-foreground">
          {displayImageUrl ? (
            <div key={currentSlideIdx} className="absolute inset-0 block overflow-hidden">
               <img 
                src={displayImageUrl} 
                alt="Mockup" 
                className={cn(
                    "absolute inset-0 w-full h-full object-cover opacity-80 transition-transform [transition-duration:4000ms] ease-linear",
                    adn?.fx?.cameraMovement === 'zoom_in' ? "scale-125 translate-z-0" : 
                    adn?.fx?.cameraMovement === 'zoom_out' ? "scale-100" : "scale-110",
                    "group-hover/mockup:scale-125"
                )}
                style={{
                    transform: adn?.fx?.cameraMovement === 'zoom_in' ? 'scale(1.2)' : 'scale(1.0)',
                    filter: (() => {
                      const gfx = adn?.global_fx?.global_fx || adn?.global_fx || adn?.fx || {};
                      if (gfx.contrast || gfx.saturation || gfx.brightness) {
                        const c = gfx.contrast ?? 1;
                        const s = gfx.saturation ?? 1;
                        const b = 1 + (gfx.brightness ?? 0);
                        const sep = gfx.curves_preset === 'vintage' ? ' sepia(0.25)' : '';
                        const hue = gfx.curves_preset === 'cool' ? ' hue-rotate(10deg)' : '';
                        return `contrast(${c}) saturate(${s}) brightness(${b})${sep}${hue}`;
                      }
                      return adn?.fx?.colorGrade === 'cold' ? 'contrast(1.1) saturate(0.8) hue-rotate(5deg)' :
                        adn?.fx?.colorGrade === 'vibrant' ? 'contrast(1.1) saturate(1.4)' :
                        adn?.fx?.colorGrade === 'vintage' ? 'contrast(0.9) saturate(0.8) sepia(0.2)' :
                        adn?.fx?.colorGrade === 'noir' ? 'grayscale(1) contrast(1.3)' :
                        adn?.fx?.colorGrade === 'modern' ? 'contrast(1.05) saturate(1.15)' : 'none';
                    })()
                }}
              />
            </div>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-muted to-border">
              <svg className="h-12 w-12 text-border opacity-50" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <circle cx="8.5" cy="8.5" r="1.5"/>
                <polyline points="21 15 16 10 5 21"/>
              </svg>
            </div>
          )}

          {/* FILM GRAIN FX Preview */}
          {adn?.fx?.grainIntensity && adn?.fx?.grainIntensity > 0 && (
            <div 
              className="absolute inset-0 z-12 pointer-events-none opacity-[0.08]" 
              style={{
                backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                mixBlendMode: 'overlay'
              }}
            />
          )}

          {/* LOWER THIRD PLATE - Visual Parity (Strict check) */}
          {adn?.fx?.showLowerThird && social.handle && (
            <div className="absolute left-6 bottom-32 z-30 bg-black/40 backdrop-blur-sm px-3 py-1.5 rounded-lg flex items-center gap-2 border border-white/10 animate-in slide-in-from-left duration-500">
               <div className="w-1.5 h-1.5 rounded-full bg-white/60 animate-pulse" />
               <span className="text-[10px] font-black text-white/90 tracking-tight">@{social.handle}</span>
            </div>
          )}

          {/* VIGNETTE FX Preview */}
          {adn?.fx?.vignette && (
            <div className="absolute inset-0 z-15 bg-[radial-gradient(circle,transparent_40%,rgba(0,0,0,0.6)_100%)] pointer-events-none" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/60" />
        </div>

        <div className="absolute inset-0 z-20 p-8 flex flex-col justify-between text-white">
          <div className="flex justify-between items-start">
            <div className="w-10 h-10" />
            {isCarousel && (
              <div className="flex gap-1.5 mt-1 bg-black/40 px-3 py-2 rounded-full backdrop-blur-md border border-white/10 shadow-lg">
                {slides.map((_: any, i: number) => (
                  <button 
                    key={i} 
                    onClick={() => setCurrentSlideIdx(i)}
                    className={cn(
                      "w-2 h-2 rounded-full transition-[background-color,transform] duration-200 ease-out transform", 
                      i === currentSlideIdx ? "bg-white scale-125 shadow-[0_0_8px_rgba(255,255,255,0.8)]" : "bg-white/30 hover:bg-white/50"
                    )} 
                  />
                ))}
              </div>
            )}
            
            <div className="flex flex-col items-end gap-1 mt-2 pointer-events-none">
                <Badge className={cn(
                    "border-none text-[8px] font-black uppercase px-2 mb-1 shadow-lg",
                    segmentKey === 'GANCHO' ? "bg-warn text-white" : 
                    segmentKey === 'CTA' ? "bg-danger text-white" : "bg-success text-white"
                )}>
                    {segmentKey}
                </Badge>
                <div className="text-[10px] font-bold text-white/60 bg-black/20 px-2 py-0.5 rounded-full backdrop-blur-sm">
                    {adn?.name}
                </div>
            </div>
          </div>

          <div className="space-y-4">
            <div 
              key={`${currentSlideIdx}-${segmentKey}`}
              className={cn(
                "p-6 rounded-xl flex flex-col items-center justify-center min-h-[140px] transition-[color,background-color,border-color] duration-200 ease-out",
                activeRules.animation === 'typewriter' ? "animate-typewriter" : 
                activeRules.animation === 'kinetic_in' ? "animate-kinetic" :
                activeRules.animation === 'slide_in' ? "animate-slide-custom" : "animate-in fade-in duration-700"
              )}
              style={{ 
                backgroundColor: activeRules.box ? boxBg : 'transparent',
                textAlign: 'center',
                boxShadow: activeRules.box ? '0 30px 60px -12px rgba(0,0,0,0.6)' : 'none',
                padding: activeRules.boxborderw ? `${activeRules.boxborderw / 3}px` : '1.5rem',
                position: 'relative',
                transform: (() => {
                  const yVal = activeRules.y || '';
                  if (yVal.includes('h*')) {
                    const multiplier = parseFloat(yVal.split('*')[1]) || 0.5;
                    const offset = (multiplier - 0.5) * 100;
                    return `translateY(${offset}%)`;
                  }
                  if (yVal.includes('(h-text_h)/2')) return 'none';
                  return 'none';
                })()
              }}
            >
              {maxPhases > 1 && (
                <div className="flex items-center justify-center gap-1.5 mb-2.5 z-20">
                  {Array.from({ length: maxPhases }).map((_, pIdx) => {
                    const tb = titleBlocks[pIdx];
                    const isCurrent = currentPhase === pIdx;
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePhaseIdx(pIdx);
                        }}
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider transition-[color,background-color,border-color] duration-150 ease-out cursor-pointer",
                          isCurrent 
                            ? "bg-white text-black shadow-lg scale-105" 
                            : "bg-black/50 text-white/70 hover:bg-black/70 hover:text-white"
                        )}
                      >
                        Ronda {pIdx + 1} {tb ? `(${tb.start.toFixed(1)}s - ${tb.end.toFixed(1)}s)` : ''}
                      </button>
                    );
                  })}
                </div>
              )}
              <h4 
                className={cn(
                  "leading-[1.15]",
                  (typoText.uppercase ?? activeRules.uppercase) ? "uppercase" : ""
                )} 
                style={{ 
                  fontFamily: titleFontCss.fontFamily,
                  fontWeight: titleFontCss.fontWeight,
                  fontStyle: titleFontCss.fontStyle,
                  letterSpacing: titleFontCss.letterSpacing,
                  fontSize: `${(typoText.fontSize || activeRules.fontsize || 90) / 4.4}px`,
                  textShadow: shadow,
                  color: effectiveTitleColor
                }}
              >
                {renderEmphasizedText(
                  currentTitleBlock.text,
                  effectiveTitleColor
                )}
              </h4>
              {currentSubBlock?.text && (
                <p 
                  className="mt-2 text-xs leading-relaxed tracking-wide opacity-90"
                  style={{ 
                    fontFamily: subFontCss.fontFamily,
                    fontWeight: subFontCss.fontWeight,
                    fontStyle: subFontCss.fontStyle,
                    letterSpacing: subFontCss.letterSpacing,
                    textShadow: shadow,
                    color: effectiveSubColor
                  }}
                >
                  {renderEmphasizedText(currentSubBlock.text, effectiveSubColor)}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-white/20 backdrop-blur-sm shadow-sm" />
                <span className="text-[8px] font-bold uppercase tracking-widest opacity-80 drop-shadow-md">@{social.handle || 'tu_cuenta'}</span>
              </div>
              <button 
                className="h-9 px-5 rounded-2xl text-[10px] font-black uppercase truncate max-w-[150px] transition-transform hover:scale-105 active:scale-95" 
                style={{ 
                    backgroundColor: effectiveAccentColor || effectiveTitleColor || '#2563EB',
                    color: '#ffffff'
                }}
              >
                {hasLanding ? landingUrl : (hasMentor ? 'link_en_bio' : 'ver_más')}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
      
      <div className="p-8 rounded-xl bg-card border border-border text-sm text-muted-foreground line-clamp-4 leading-relaxed relative overflow-hidden transition-[color,background-color,border-color] duration-150 ease-out">
        <div className="absolute left-0 top-0 w-1.5 h-full bg-muted" />
        <span className="font-bold text-foreground mr-2">@{social.handle || 'tu_cuenta'}</span>
        {social.caption || 'Aquí irá el cuerpo de la publicación...'}
        <div className="mt-4 text-primary font-bold text-xs flex flex-wrap gap-2">
          {hasLanding && <span className="bg-primary/10 text-primary px-3 py-1.5 rounded-xl text-[10px] border border-primary/15">Landing: {landingUrl}</span>}
          {hasMentor && <span className="bg-muted text-foreground px-3 py-1.5 rounded-xl text-[10px] border border-border">Mentor: Link en Bio</span>}
          <div className="flex gap-1.5">
            {social.hashtags?.map((h: string) => h.startsWith('#') ? h : `#${h}`).map((h: string, i: number) => (
                <span key={i} className="text-primary font-black tracking-tight">{h}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

