import { NextRequest, NextResponse } from 'next/server';
import { GenerateVideoUseCase } from '@/domain/video/use-cases/generate-video-use-case';
import { FirestoreVideoJobRepository } from '@/data/firestore/video-job-repo';
import { workerPayloadSchema } from './schema';
import { isCampaignInfographicPiece } from '@/lib/marketing/campaign-piece-format';

export const maxDuration = 300;

/**
 * POST /api/video/worker
 * Endpoint protegido para Google Cloud Tasks / Invocación Directa Asíncrona.
 * Procesa en background la generación de piezas de campaña, imágenes y video.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Autenticación M2M (Machine to Machine)
    const authHeader = req.headers.get('Authorization');
    const expectedSecret = process.env.WORKER_SECRET;
    const isProduction = process.env.NODE_ENV === 'production';
    
    // En producción se exige estrictamente WORKER_SECRET configurado
    if (isProduction && !expectedSecret) {
      console.error('[VideoWorker] Error de configuracion: WORKER_SECRET no definido en produccion.');
      return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
    }
    
    const secret = expectedSecret || 'fastoria-video-worker-local-secret';
    if (authHeader !== `Bearer ${secret}`) {
      console.error('[VideoWorker] Intento de acceso no autorizado.');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 2. Extraer y Validar Payload con Zod
    let rawPayload: any;
    try {
      rawPayload = await req.json();
    } catch {
      return NextResponse.json({ error: 'JSON mal formado en la peticion' }, { status: 400 });
    }

    console.log('[VideoWorker] Iniciando tarea en background:', JSON.stringify(rawPayload).substring(0, 200) + '...');

    const parsed = workerPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      console.warn('[VideoWorker] Payload invalido:', parsed.error.format());
      return NextResponse.json({ 
        error: 'Payload invalido', 
        details: parsed.error.flatten() 
      }, { status: 400 });
    }

    const payload = parsed.data;
    const { action, data, uid, role } = payload;
    const googleToken = payload.googleToken || data?.googleToken;

    // 3. Orquestador Unificado de Campañas
    if (action === 'generate-full-campaign' || action === 'draft-full-campaign' || action === 'process-campaign') {
      let { campaignId, targetAudience, campaignMission } = payload;
      if (!campaignId) {
        return NextResponse.json({ error: 'Falta parametro campaignId' }, { status: 400 });
      }
      // Parámetro unificado: por defecto genera imágenes, salvo que explícitamente se indique false
      const autoGenerateImages = payload.autoGenerateImages !== false && data?.autoGenerateImages !== false;
      console.log(`[VideoWorker] Procesando campana: ${campaignId} (Imagenes automaticas: ${autoGenerateImages ? 'SI' : 'NO'})`);
      
      const { generateVariantContent } = await import('@/ai/flows/generate-variant-content');
      const { adminDb, adminStorage, saveBufferAndGetPublicUrl } = await import('@/firebase/admin');
      
      // 0. Recolectar datos del producto/campaña
      const spDoc = await adminDb.collection('campaigns').doc(campaignId).get();
      let courseTitle = 'Curso/Producto';
      let productData = { price: 0, productType: 'course' };
      let courseId = '';
      let courseDescription = '';
      let landingContext = '';
      let targetSpId = '';
      let spData: any = {};
      let landingDocData: any = null;

      if (spDoc.exists) {
        spData = spDoc.data() || {};
        courseTitle = spData.title || courseTitle;
        productData.price = spData.price || 0;
        productData.productType = spData.productType || 'course';
        courseId = spData.courseId || spData.productId || spData.salesPageId || campaignId;
        
        // 1. Cargar contexto real de la Landing Page desde salesPages
        targetSpId = spData.salesPageId || spData.courseId || courseId;
        if (targetSpId) {
          try {
            const spRef = await adminDb.collection('salesPages').doc(targetSpId).get();
            if (spRef.exists) {
              landingDocData = spRef.data() || {};
              const sp = landingDocData;
              const isV2 =
                Array.isArray(sp.content?.sections) &&
                sp.content.sections.some((s: any) => typeof s?.id === 'string' && s.id.trim().length > 0);
              
              let headline = '';
              let subheadline = '';
              let benefits = '';
              let targetAud = sp.targetAudience || '';
              let sectionsText = '';
              let aboutMentor = '';

              if (isV2) {
                const sections: any[] = sp.content.sections;
                const heroSec = sections.find((s: any) => s.id?.startsWith('hero') || s.type === 'heroVideo');
                headline = heroSec?.title || heroSec?.headline || sp.title || '';
                subheadline = heroSec?.content || heroSec?.subheadline || heroSec?.subtitle || '';

                const benefitsSec = sections.find((s: any) => s.id?.startsWith('benefits') || s.type === 'benefits');
                if (Array.isArray(benefitsSec?.bullets)) {
                  benefits = benefitsSec.bullets.join('; ');
                }

                const mentorSec = sections.find((s: any) => s.id?.startsWith('mentor') || s.type === 'mentorProfile');
                if (mentorSec) {
                  aboutMentor = `${mentorSec.title || ''}: ${mentorSec.content || ''}`.trim();
                }

                sectionsText = sections.map((sec: any) => {
                  const bullets = Array.isArray(sec.bullets || sec.microBullets) ? (sec.bullets || sec.microBullets).join(' | ') : '';
                  const text = sec.content || sec.paragraph || '';
                  return `[${sec.title || sec.headline || sec.id || 'Sección'}]: ${text} ${bullets ? `(Detalles: ${bullets})` : ''}`.trim();
                }).join('\n');
              } else {
                const landing = sp.aiContent?.landings?.[0] || {};
                headline = landing.headline || sp.title || '';
                subheadline = landing.subheadline || '';
                benefits = Array.isArray(landing.benefits) ? landing.benefits.join('; ') : '';
                targetAud = targetAud || landing.targetAudience || '';
                aboutMentor = landing.aboutMentor || '';

                if (Array.isArray(landing.sections)) {
                  sectionsText = landing.sections.map((sec: any) => {
                    const bullets = Array.isArray(sec.microBullets || sec.bullets) ? (sec.microBullets || sec.bullets).join(' | ') : '';
                    return `[${sec.title || 'Sección'}]: ${sec.paragraph || sec.content || ''} ${bullets ? `(Claves: ${bullets})` : ''}`;
                  }).join('\n');
                }
              }

              courseTitle = headline || sp.title || courseTitle;
              courseDescription = `${headline}. ${subheadline}. ${sectionsText}`.trim();
              if (targetAud && (!targetAudience || targetAudience.includes('Público interesado en'))) {
                targetAudience = targetAud;
              }

              landingContext = `
TITULAR DE LA LANDING: "${headline}"
SUBTÍTULO / PROMESA: "${subheadline}"
PÚBLICO OBJETIVO: "${targetAud || targetAudience}"
DOLORES, BLOQUEOS Y PROBLEMAS QUE RESUELVE:
${sectionsText}
BENEFICIOS PRINCIPALES: ${benefits}
ENFOQUE / MENTOR: ${aboutMentor || 'Feliz de Emprender: Expertos en guiar a profesionales holísticos'}
              `.trim();
              
              if (sp.price) productData.price = sp.price;
            }
          } catch (spErr) {
            console.warn('[VideoWorker] Error cargando salesPage para contexto de landing:', spErr);
          }
        }

        // 2. Cargar o complementar con datos del curso vinculado si existe
        const linkedCourseId = landingDocData?.courseId || spData.courseId;
        if (linkedCourseId && linkedCourseId !== targetSpId && linkedCourseId !== 'combo') {
          try {
            const courseDoc = await adminDb.collection('courses').doc(linkedCourseId).get();
            if (courseDoc.exists) {
              const cData = courseDoc.data() || {};
              productData.price = productData.price || cData.price || 0;
              if (!courseDescription) {
                courseDescription = cData.description || '';
              } else if (cData.description) {
                courseDescription = `${cData.description}\n\nDetalles de la Landing:\n${courseDescription}`.trim();
              }
              if (!courseTitle || courseTitle === 'Curso Online') {
                courseTitle = cData.title || courseTitle;
              }
            } else {
              const followupDoc = await adminDb.collection('followups').doc(linkedCourseId).get();
              if (followupDoc.exists) {
                const fData = followupDoc.data() || {};
                productData.price = productData.price || fData.price || 0;
                if (!courseDescription) {
                  courseDescription = fData.goal || fData.description || '';
                }
              }
            }
          } catch (cErr) {
            console.warn('[VideoWorker] Error cargando curso vinculado:', cErr);
          }
        }
      }
      
      const assets = data || {};
      let socials = assets.socials || [];
      const { coordinationPlan } = payload;
      
      socials = socials.map((s: any) => ({ ...s, id: s.id || Math.random().toString(36).substring(2, 10), salesPageId: targetSpId || courseId }));

      let campaignStrategy = coordinationPlan || null;
      let funnelPhaseMap: Record<string, string> = {};

      if (campaignStrategy) {
        socials.forEach((social: any) => {
          if (social.funnelPhase) funnelPhaseMap[social.id] = social.funnelPhase;
        });
      } else {
        const { planCampaignSocials } = await import('@/ai/flows/plan-campaign-socials');
        socials = await planCampaignSocials({ socials, courseTitle, targetAudience: targetAudience || 'General', campaignMission: campaignMission || 'venta', uid: uid || '', role: role || 'mentor' });
        
        const { generateCoordinationPlan } = await import('@/ai/flows/generate-coordination-plan');
        try {
          console.log(`[VideoWorker] Disenando estrategia de embudo (Timeline) para ${socials.length} videos...`);
          campaignStrategy = await generateCoordinationPlan({
            campaignTitle: courseTitle,
            strategyType: 'flash_sale',
            durationDays: Math.max(7, socials.length),
            targetAudience,
            availableVideos: socials.map((s: any) => s.id),
            productData
          });
          
          if (campaignStrategy?.timeline) {
            campaignStrategy.timeline.forEach((event: any) => {
              if (event.socialSchedule) {
                Object.values(event.socialSchedule).forEach((sch: any) => {
                  if (sch.videoName) funnelPhaseMap[sch.videoName] = event.phase;
                });
              }
            });
          }
        } catch (err) {
          console.error('[VideoWorker] Error generando Timeline estrategico:', err);
        }
      }

      const processCampaign = async () => {
        try {
          // Leer checkpoint inicial UNA sola vez (en vez de N lecturas dentro del bucle)
          const initialCampSnap = await adminDb.collection('campaigns').doc(campaignId).get();
          const initialPersistedSocials: any[] = initialCampSnap.data()?.videoSkeletons || [];
          const adnAudioCache = new Map<string, string>();
          const resolveAdnAudioUrl = async (adnId: string): Promise<string> => {
            if (adnAudioCache.has(adnId)) return adnAudioCache.get(adnId) || '';
            let url = '';
            try {
              const ovDoc = await adminDb.collection('config_adns').doc(adnId).get();
              if (ovDoc.exists && typeof ovDoc.data()?.background_music_url === 'string') {
                url = ovDoc.data()!.background_music_url;
              }
            } catch {
              // fallback silencioso
            }
            if (!url) {
              try {
                const { loadAdnConfig } = await import('@/lib/adn-utils');
                const adnLoaded = await loadAdnConfig(adnId);
                url =
                  adnLoaded?.background_music_url ||
                  adnLoaded?.default_blueprint?.background_music_url ||
                  '';
              } catch {
                // fallback silencioso
              }
            }
            adnAudioCache.set(adnId, url);
            return url;
          };

          // Hidratar piezas ya completadas desde el checkpoint inicial
          const pendingIndices: number[] = [];
          for (let i = 0; i < socials.length; i++) {
            const social = socials[i];
            const alreadyGenerated = initialPersistedSocials.find(
              (s: any) => s.marketingName === social.marketingName && s.isGenerated === true,
            );
            const alreadyHasVisual =
              Boolean(alreadyGenerated?.production_notes?.shared_background_image_url) ||
              (alreadyGenerated?.scenes || alreadyGenerated?.slides || []).some(
                (sc: any) => Boolean(sc?.imageUrl || sc?.infographicSpec?.backgroundImageUrl),
              );
            if (alreadyGenerated && (!autoGenerateImages || alreadyHasVisual)) {
              console.log(`[VideoWorker] Saltando pieza ya generada: ${social.marketingName}`);
              socials[i] = alreadyGenerated;
            } else {
              pendingIndices.push(i);
            }
          }

          await adminDb.collection('campaigns').doc(campaignId).update({
            'videoSkeletons': socials,
            ...(campaignStrategy ? { campaignStrategy } : {}),
            updatedAt: new Date().toISOString()
          });

          // Procesar una pieza individual (infografia o video) sin mutar Firestore concurrentemente
          const processSinglePiece = async (i: number): Promise<boolean> => {
            const social = socials[i];
            const isInfographicPiece = isCampaignInfographicPiece(social);
            const funnelPhase = social.funnelPhase || funnelPhaseMap[social.id] || 'Concientizacion General';
            const campaignLanguage = payload.language || spData.language || landingDocData?.language || social.language || 'es-AR';
            console.log(`[VideoWorker] Redactando script para ${social.platform} - ${social.marketingName} (Fase: ${funnelPhase}, Idioma: ${campaignLanguage})...`);
            const directives = `DIRECTIVA ESTRATEGICA DEL EMBUDO: Este video debe enfocarse estrictamente en la fase psicologica de "${funnelPhase}". Adapta el gancho, el tono y el CTA para cumplir este objetivo.`;

            try {
              if (isInfographicPiece) {
                const { generateInfographicContent } = await import('@/ai/flows/generate-infographic-content');
                const { getAppBaseUrl } = await import('@/lib/app-url');
                const targetLandingId =
                  social.landingId && social.landingId !== 'mentor'
                    ? String(social.landingId)
                    : targetSpId || spData?.salesPageId || data?.salesPageId || '';
                const resolvedLandingUrl = targetLandingId
                  ? `${getAppBaseUrl().replace(/\/+$/, '')}/v/${targetLandingId}`
                  : undefined;
                const requestedSceneCount = Math.max(
                  1,
                  Math.min(5, Number(social.production_notes?.infographic_scene_count) || 1),
                );
                const requestedArchetypes = Array.isArray(social.production_notes?.infographic_scene_archetypes)
                  ? social.production_notes.infographic_scene_archetypes
                  : undefined;
                const rawLandingCtx =
                  typeof landingContext === 'string' ? landingContext : JSON.stringify(landingContext || {});
                const infoContent = await generateInfographicContent({
                  courseTitle: (courseTitle || 'Programa de formación').slice(0, 160),
                  landingContext: rawLandingCtx.slice(0, 3500),
                  targetAudience: (targetAudience || 'Emprendedores y profesionales digitales').slice(0, 800),
                  funnelPhase: String(funnelPhase || 'Captación').slice(0, 160),
                  archetype: social.production_notes?.infographic_archetype,
                  ...(requestedArchetypes ? { sceneArchetypes: requestedArchetypes } : {}),
                  sceneCount: requestedSceneCount,
                  pieceContext: [
                    social.marketingName ? `Pieza: ${social.marketingName}.` : '',
                    social.funnelDay ? `Día de campaña: ${social.funnelDay}.` : '',
                    `Fase del embudo: ${funnelPhase}.`,
                    social.funnelAction ? `Objetivo de la acción: ${social.funnelAction}.` : '',
                  ].filter(Boolean).join(' '),
                  language: campaignLanguage,
                  landingUrl: resolvedLandingUrl,
                  tutorId: uid || data?.mentorId || 'system',
                  tutorRole: role || 'mentor',
                });

                const { INFOGRAPHIC_IMAGE_STYLE_META } = await import('@/domain/infographics/types');
                const heroImageFallback =
                  social.productImageUrl ||
                  landingDocData?.heroImage ||
                  landingDocData?.imageUrl ||
                  landingDocData?.coverImage ||
                  spData?.imageUrl ||
                  '';
                const sharedImgStyleKey = (social.production_notes?.shared_image_style || 'realistic') as keyof typeof INFOGRAPHIC_IMAGE_STYLE_META;
                const imageStyleMeta =
                  INFOGRAPHIC_IMAGE_STYLE_META[sharedImgStyleKey] || INFOGRAPHIC_IMAGE_STYLE_META.realistic;
                const sharedLogoFlag = social.production_notes?.shared_show_logo;
                const infoBrand = social.production_notes?.infographic_brand || {};
                const brandVisualCue = `Estilo visual "${infoBrand.visualStyleId || 'editorial'}" (${
                  infoBrand.themeMode === 'dark'
                    ? 'atmósfera oscura elegante y contrastada'
                    : 'atmósfera luminosa editorial limpia'
                }). Identidad cromática del Brand "${infoBrand.brandName || infoBrand.visualStyleId || 'editorial'}": color primario ${infoBrand.primary || '#3B2D86'}, secundario ${infoBrand.secondary || '#6366F1'}, acento ${infoBrand.accent || '#D97706'}, superficie ${infoBrand.surface || '#FBF7F2'}.`;

                let sharedBgUrl: string = social.production_notes?.shared_background_image_url || '';
                const generatedHeroByIdx: Record<number, string> = {};

                if (autoGenerateImages) {
                  const { generateImage } = await import('@/lib/ai/generate-image');
                  const bucket = adminStorage.bucket();
                  const infoAspect: '9:16' = '9:16';

                  const imageTasks: Promise<void>[] = [];

                  // 1. Generar 1 fondo compartido para TODAS las escenas de la pieza respetando Estilo IA + Brand
                  if (!sharedBgUrl) {
                    imageTasks.push(
                      (async () => {
                        try {
                          const bgBase64 = await generateImage({
                            prompt: `Fondo atmosférico unificado para infografía sobre "${courseTitle}". Tema: "${infoContent.hook}". ${imageStyleMeta.promptHint}. ${brandVisualCue} Sin texto ni letras incrustadas, composición limpia y armónica para lectura de tipografía encima.`,
                            keywords: `${courseTitle}, ${infoContent.hook}`,
                            courseTitle,
                            contextHint: `Fondo compartido infografía (${imageStyleMeta.label})`,
                            channel: 'video',
                            uid,
                            role,
                            aspectRatio: infoAspect,
                            imageStyle: sharedImgStyleKey,
                          });
                          const bgRaw = bgBase64.split(',')[1] || bgBase64;
                          const bgFile = `campaigns/${campaignId}/ai_images/info_bg_${Date.now()}_${Math.random().toString(36).substring(7)}.png`;
                          sharedBgUrl = await saveBufferAndGetPublicUrl(
                            bucket,
                            bgFile,
                            Buffer.from(bgRaw, 'base64'),
                            'image/png',
                          );
                        } catch (bgErr: any) {
                          console.warn('[VideoWorker] Falló generación de fondo compartido infográfico:', bgErr?.message || bgErr);
                        }
                      })(),
                    );
                  }

                  // 2. Generar Imagen Protagonista respetando el Estilo IA elegido (ej. Caricatura / 3D / Editorial / Realista) + Brand
                  infoContent.scenes.forEach((spec, idx) => {
                    if (spec.archetype === 'hero_spotlight' || spec.archetype === 'mockup_showcase') {
                      imageTasks.push(
                        (async () => {
                          try {
                            const heroBase64 = await generateImage({
                              prompt: `Imagen protagonista principal para infografía sobre "${courseTitle}". Escena: "${spec.cardTitle || spec.hook}". ${imageStyleMeta.promptHint}. ${brandVisualCue} Sin texto incrustado, alto impacto visual y tonos armónicos con el Brand para acoplarse al logo.`,
                              keywords: `${spec.cardTitle || spec.hook}, ${courseTitle}`,
                              courseTitle,
                              contextHint: `Visual protagonista infografía (${imageStyleMeta.label})`,
                              channel: 'video',
                              uid,
                              role,
                              aspectRatio: '16:9',
                              imageStyle: sharedImgStyleKey,
                            });
                            const heroRaw = heroBase64.split(',')[1] || heroBase64;
                            const heroFile = `campaigns/${campaignId}/ai_images/info_hero_${idx}_${Date.now()}_${Math.random().toString(36).substring(7)}.png`;
                            generatedHeroByIdx[idx] = await saveBufferAndGetPublicUrl(
                              bucket,
                              heroFile,
                              Buffer.from(heroRaw, 'base64'),
                              'image/png',
                            );
                          } catch (heroErr: any) {
                            console.warn(`[VideoWorker] Falló generación de imagen protagonista escena ${idx + 1}:`, heroErr?.message || heroErr);
                          }
                        })(),
                      );
                    }
                  });

                  await Promise.all(imageTasks);
                }

                const infoSlides = infoContent.scenes.map((spec, idx) => {
                  const supportsHero = spec.archetype === 'hero_spotlight' || spec.archetype === 'mockup_showcase';
                  const resolvedHeroUrl = supportsHero
                    ? (generatedHeroByIdx[idx] || spec.heroImageUrl || heroImageFallback || undefined)
                    : undefined;
                  const enrichedSpec = {
                    ...spec,
                    ...(sharedBgUrl ? { backgroundImageUrl: sharedBgUrl } : {}),
                    ...(resolvedHeroUrl ? { heroImageUrl: resolvedHeroUrl } : {}),
                    imageStyle: sharedImgStyleKey,
                    ...(sharedLogoFlag !== undefined ? { showLogo: Boolean(sharedLogoFlag) } : {}),
                  };
                  const segLabel =
                    enrichedSpec.sceneRole === 'cta'
                      ? 'CTA'
                      : idx === 0 || enrichedSpec.sceneRole === 'hook' || enrichedSpec.sceneRole === 'standalone'
                        ? 'GANCHO'
                        : 'VALOR';
                  return {
                    segment: segLabel,
                    sceneType: 'infographic',
                    infographicSpec: enrichedSpec,
                    title: enrichedSpec.hook,
                    text: enrichedSpec.hook,
                    subtitle: '',
                    watermark: '',
                    voiceover: '',
                    duration: enrichedSpec.durationSec,
                    imageUrl: '',
                  };
                });

                socials[i] = {
                  ...social,
                  ...(targetLandingId ? { landingId: targetLandingId, landingUrl: `/v/${targetLandingId}` } : {}),
                  hook: infoContent.hook,
                  caption: infoContent.caption,
                  scenes: infoSlides,
                  slides: infoSlides,
                  production_notes: {
                    ...(social.production_notes || {}),
                    video_engine: 'infographic',
                    enable_tts: false,
                    infographic_archetype: infoContent.scenes[0]?.archetype || 'hero_spotlight',
                    ...(sharedBgUrl ? { shared_background_image_url: sharedBgUrl } : {}),
                    shared_image_style: sharedImgStyleKey,
                  },
                  isGenerated: true,
                };
                return true;
              }

              const aiContent = await generateVariantContent(
                social,
                directives,
                courseTitle,
                courseDescription,
                targetAudience,
                (campaignMission as any) || 'venta',
                landingContext,
                undefined,
                uid,
                role,
                campaignLanguage
              );

              // Generacion automatica de imagenes con IA (si autoGenerateImages es true)
              if (autoGenerateImages) {
                const { generateImage } = await import('@/lib/ai/generate-image');
                const bucket = adminStorage.bucket();

                // 1. Escenas de video (Generación paralela por pieza para evitar timeouts)
                const pieceAdnId = social.adnId || social.production_notes?.adnId;
                const pieceImageStyle = social.production_notes?.image_style;
                if (aiContent.scenes && Array.isArray(aiContent.scenes)) {
                  await Promise.all(aiContent.scenes.map(async (scene: any) => {
                    if (scene.media_hint && !scene.imageUrl) {
                      try {
                        const aspectRatio = (social.platform === 'instagram' || social.platform === 'tiktok') ? '9:16' : (social.platform === 'youtube' ? '16:9' : '1:1');
                        const base64Str = await generateImage({
                          prompt: scene.media_hint,
                          keywords: scene.media_hint,
                          courseTitle,
                          contextHint: `Escena de tipo ${scene.segment_label}. Voz: ${scene.voiceover}`,
                          channel: 'video',
                          uid,
                          role,
                          aspectRatio,
                          adnId: pieceAdnId,
                          imageStyle: pieceImageStyle,
                        });
                        
                        const base64Data = base64Str.split(',')[1] || base64Str;
                        const fileName = `campaigns/${campaignId}/ai_images/${Date.now()}_${Math.random().toString(36).substring(7)}.png`;
                        const imageUrl = await saveBufferAndGetPublicUrl(bucket, fileName, Buffer.from(base64Data, 'base64'), 'image/png');
                        scene.imageUrl = imageUrl;
                      } catch (imgErr: any) {
                        console.warn('[VideoWorker] Fallo auto-generacion de imagen en escena:', imgErr?.message || imgErr);
                      }
                    }
                  }));
                }

                // 2. Placas de carrusel (Generación paralela por pieza)
                if (aiContent.slides && Array.isArray(aiContent.slides)) {
                  await Promise.all(aiContent.slides.map(async (slide: any) => {
                    if (slide.media_hint && !slide.imageUrl) {
                      try {
                        const aspectRatio = (social.platform === 'instagram' || social.platform === 'tiktok') ? '9:16' : (social.platform === 'youtube' ? '16:9' : '1:1');
                        const base64Str = await generateImage({
                          prompt: slide.media_hint,
                          keywords: slide.media_hint,
                          courseTitle,
                          contextHint: `Placa de tipo ${slide.segment_label}. Voz: ${slide.voiceover}`,
                          channel: 'carousel',
                          uid,
                          role,
                          aspectRatio,
                          adnId: pieceAdnId,
                          imageStyle: pieceImageStyle,
                        });
                        
                        const base64Data = base64Str.split(',')[1] || base64Str;
                        const fileName = `campaigns/${campaignId}/ai_images/${Date.now()}_${Math.random().toString(36).substring(7)}.png`;
                        const imageUrl = await saveBufferAndGetPublicUrl(bucket, fileName, Buffer.from(base64Data, 'base64'), 'image/png');
                        slide.imageUrl = imageUrl;
                      } catch (imgErr: any) {
                        console.warn('[VideoWorker] Fallo auto-generacion de imagen en slide:', imgErr?.message || imgErr);
                      }
                    }
                  }));
                }
              }

              const rawScenes = (aiContent.scenes && aiContent.scenes.length > 0) ? aiContent.scenes : (aiContent.slides || []);
              const mappedScenes = rawScenes.map((sc: any) => ({
                segment: sc.segment_label || sc.segment || 'VALOR',
                segment_label: sc.segment_label || sc.segment || 'VALOR',
                title: sc.title || '',
                text: sc.text || '',
                subtitle: sc.subtitle || '',
                watermark: sc.watermark || '',
                voiceover: sc.voiceover || '',
                duration: Math.max(Number(sc.duration) || 4, 2.5),
                imageUrl: sc.imageUrl || '',
                media_hint: sc.media_hint || '',
                production_notes: sc.production_notes || '',
                subject_action: sc.subject_action || '',
                camera_movement: sc.camera_movement || '',
                framing: sc.framing || '',
                lighting: sc.lighting || ''
              }));

              const { resolveEffectiveVoiceForPiece } = await import('@/lib/languages');
              const pieceAdnForMusic = social.production_notes?.adnId || social.adnId || '01_CINEMA';
              const inheritedAudioUrl =
                social.production_notes?.audio_url || (await resolveAdnAudioUrl(pieceAdnForMusic));

              const autoVoiceId = resolveEffectiveVoiceForPiece(
                social.production_notes?.voice_id,
                campaignLanguage,
                i,
                Boolean(social.production_notes?.voice_manual),
              );

              socials[i] = {
                ...social,
                ...aiContent,
                language: campaignLanguage,
                scenes: mappedScenes,
                slides: mappedScenes,
                isGenerated: true,
                isDraft: true,
                status: 'draft',
                production_notes: {
                  ...(aiContent.production_notes || {}),
                  ...(social.production_notes || {}),
                  voice_id: autoVoiceId,
                  enable_tts: social.production_notes?.enable_tts !== false,
                  language: campaignLanguage,
                  ...(inheritedAudioUrl ? { audio_url: inheritedAudioUrl } : {}),
                }
              };
              return true;
            } catch (err: any) {
              console.error(`[VideoWorker] Error procesando ${social.marketingName}:`, err.message);
              return false;
            }
          };

          // Ejecutar en lotes paralelos acotados (concurrencia = 2) con control de saldo y checkpoint por lote
          const WORKER_BATCH_SIZE = 2;
          let pausedForCredits = false;
          for (let b = 0; b < pendingIndices.length; b += WORKER_BATCH_SIZE) {
            const batchIndices = pendingIndices.slice(b, b + WORKER_BATCH_SIZE);

            if (uid && role !== 'admin') {
              try {
                const { checkSufficientCredits } = await import('@/lib/payments/credits');
                const estimatedBatchCost = batchIndices.reduce((sum, idx) => {
                  const isInfo = isCampaignInfographicPiece(socials[idx]);
                  return sum + (isInfo ? (autoGenerateImages ? 0.09 : 0.005) : (autoGenerateImages ? 0.15 : 0.01));
                }, 0);
                const creditStatus = await checkSufficientCredits(uid, estimatedBatchCost, role || 'mentor');
                if (!creditStatus.ok) {
                  console.warn(`[VideoWorker] Pausando campana ${campaignId} por saldo insuficiente antes del lote ${b + 1}/${pendingIndices.length}`);
                  await adminDb.collection('campaigns').doc(campaignId).update({
                    campaignStatus: 'paused_insufficient_credits',
                    statusMessage: `Campana pausada: creditos insuficientes en pieza ${batchIndices[0] + 1} de ${socials.length}. Recarga saldo para continuar.`,
                    updatedAt: new Date().toISOString()
                  });
                  pausedForCredits = true;
                  break;
                }
              } catch (cCheckErr) {
                console.warn('[VideoWorker] Error verificando creditos por lote (no critico):', cCheckErr);
              }
            }

            const results = await Promise.all(batchIndices.map((idx) => processSinglePiece(idx)));
            if (results.some(Boolean)) {
              await adminDb.collection('campaigns').doc(campaignId).update({
                'aiContent.socials': socials,
                'videoSkeletons': socials,
                updatedAt: new Date().toISOString()
              });
            }
          }

          // Verificacion de completitud integral de la campana (sin lectura extra innecesaria)
          const allCompleted = socials.length > 0 && socials.every((s: any) => s.isGenerated === true);

          if (allCompleted) {
            console.log(`[VideoWorker] Procesamiento de campana completado para ${campaignId}`);
            await adminDb.collection('campaigns').doc(campaignId).update({
              campaignStatus: 'drafts_ready',
              statusMessage: null,
              updatedAt: new Date().toISOString()
            });
          } else if (!pausedForCredits) {
            const completedCount = socials.filter((s: any) => s.isGenerated).length;
            console.log(`[VideoWorker] Campana ${campaignId} parcialmente procesada (${completedCount}/${socials.length})`);
            await adminDb.collection('campaigns').doc(campaignId).update({
              campaignStatus: 'partially_generated',
              statusMessage: `Generacion interrumpida: ${completedCount} de ${socials.length} piezas listas. Puedes reanudar para completar el resto.`,
              updatedAt: new Date().toISOString()
            });
          }
        } catch (e) {
          console.error('[VideoWorker] Error fatal procesando campana:', e);
        }
      };

      await processCampaign();
      return NextResponse.json({ success: true, message: 'Campana procesada exitosamente' });
    }

    if (action === 'generate-video') {
      const repo = new FirestoreVideoJobRepository();
      const useCase = new GenerateVideoUseCase(repo);
      
      if (!uid) return NextResponse.json({ error: 'Falta parametro uid' }, { status: 400 });
      console.log(`[VideoWorker] Ejecutando GenerateVideoUseCase para usuario: ${uid}`);
      const result = await useCase.execute((data || payload) as any, uid, role || 'mentor');
      
      console.log(`[VideoWorker] Tarea completada con exito. Job ID: ${result.jobId}`);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'render-v2') {
      const jobId = data?.jobId || payload?.jobId;
      if (!jobId) return NextResponse.json({ error: 'Falta jobId para render-v2' }, { status: 400 });
      const renderRequest = data?.renderRequest || payload?.renderRequest || data;
      console.log(`[VideoWorker] Ejecutando render-v2 con FFmpeg para jobId: ${jobId}`);
      const { runRenderJob } = await import('@/lib/video/render-job');
      await runRenderJob(jobId, renderRequest);
      console.log(`[VideoWorker] Render-v2 finalizado con exito para jobId: ${jobId}`);
      return NextResponse.json({ success: true, jobId });
    }

    return NextResponse.json({ success: false, error: `Accion desconocida: ${action}` }, { status: 400 });

  } catch (error: any) {
    console.error('[VideoWorker] Error catastrofico en background:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
