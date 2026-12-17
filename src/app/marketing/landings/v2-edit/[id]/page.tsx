'use client';

import { cleanUndefined } from '@/lib/clean-undefined';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useFirebase, useCollection, useMemoFirebase } from '@/firebase';
import { doc, getDoc, updateDoc, collection, query } from 'firebase/firestore';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Save, Loader2, Video, ImageIcon, FileText, Settings, Eye, ArrowLeft, Sparkles, DollarSign, AlertTriangle, CreditCard, Landmark, Globe, CheckCircle2, Link2 } from 'lucide-react';
import { validatePaymentLinkUrl, detectPaymentLinkProvider, hasValidTutorWhatsapp } from '@/domain/commerce/adapters/payment-link-adapter';
import { ImageEditor } from '@/components/courses/ImageEditor';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { regenerateSectionV2 } from '@/ai/flows/generate-landing-v2';
import { useAuth } from '@/components/auth-context';
import { buildSectionPrompt, buildContextHint, getSectionsNeedingImages } from '@/lib/landing-images';
import { getLandingStyle, TOKEN_LABELS, TOKEN_DESCRIPTIONS, StyleTokens, StyleBrand } from '@/lib/landing-styles';
import { BrandVisual } from '@/components/landing/brand-visual';
import { SUPPORTED_LANGUAGES, SupportedLanguage } from '@/lib/languages';

export default function V2LandingEditorPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const db = useFirestore();
  const { toast } = useToast();
  const { profile, user } = useAuth();
  const { storage } = useFirebase();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isGeneratingImages, setIsGeneratingImages] = useState(false);
  const [imageGenProgress, setImageGenProgress] = useState('');
  const [landingData, setLandingData] = useState<any>(null);
  const [styleData, setStyleData] = useState<any>(null);
  const [courseData, setCourseData] = useState<any>(null);
   const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [defaultBundleInfos, setDefaultBundleInfos] = useState<Record<string, any>>({});
  
  useEffect(() => {
    if (!landingData?.bundleItems?.length || !db) return;
    const fetchDefaults = async () => {
      const infos: Record<string, any> = {};
      for (const item of landingData.bundleItems) {
        if (!infos[item.productId]) {
           const collectionName = (item.productType === 'followup' || item.productType === 'mentoria_individual') ? 'followups' : 'courses';
           const dRef = doc(db, collectionName, item.productId);
           const snap = await getDoc(dRef);
           if (snap.exists()) {
              infos[item.productId] = snap.data();
           }
        }
      }
      setDefaultBundleInfos(infos);
    };
    fetchDefaults();
  }, [landingData?.bundleItems, db]);
   const [activeUntilStr, setActiveUntilStr] = useState('');
   const [allowedPaymentMethods, setAllowedPaymentMethods] = useState<string[]>(['mercadopago', 'transfer']);
   const [priceMercadoPago, setPriceMercadoPago] = useState<number>(0);
   const [priceTransfer, setPriceTransfer] = useState<number>(0);
   const [priceGetnet, setPriceGetnet] = useState<number>(0);
   const [priceStripe, setPriceStripe] = useState<number>(0);
   const [pricePaymentLink, setPricePaymentLink] = useState<number>(0);
   const [paymentLinkUrl, setPaymentLinkUrl] = useState<string>('');
   const [paymentLinkCurrency, setPaymentLinkCurrency] = useState<'ARS' | 'USD'>('ARS');

   const mentorId = landingData?.mentorId || profile?.uid || user?.uid;
   const paymentMethodsQuery = useMemoFirebase(() => {
     if (!mentorId) return null;
     return query(collection(db, 'users', mentorId, 'paymentMethods'));
   }, [db, mentorId]);
   const { data: rawPaymentMethods } = useCollection(paymentMethodsQuery);

   const isMercadoPagoActive = !!profile?.profile?.mercadopago?.accessToken || !!profile?.mercadopago?.accessToken || (rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'mercadopago' && pm.isActive !== false));
   const isTransferActive = !!profile?.profile?.bankDetails?.cbu || !!profile?.profile?.bankDetails?.alias || !!profile?.bankDetails?.cbu || !!profile?.bankDetails?.alias || (rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'transfer' && pm.isActive !== false));
   const isGetnetActive = !!(rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'getnet' && pm.isActive !== false));
   const isStripeActive = !!(rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'stripe' && pm.isActive !== false));
   const isPaymentLinkActive = !!(rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'payment_link' && pm.isActive !== false));
   const hasTutorWhatsapp = hasValidTutorWhatsapp(profile);
   const [mobileView, setMobileView] = useState<'list' | 'editor'>('list');

  const cleanUndefined = (obj: any): any => {
    if (Array.isArray(obj)) return obj.map(v => v === undefined ? null : cleanUndefined(v));
    if (obj !== null && typeof obj === 'object') {
      if (typeof obj.toDate === 'function' || obj._methodName === 'serverTimestamp' || obj.isEqual || obj instanceof Date) {
        return obj;
      }
      return Object.fromEntries(
        Object.entries(obj)
          .filter(([_, v]) => v !== undefined)
          .map(([k, v]) => [k, cleanUndefined(v)])
      );
    }
    return obj;
  };

  const formatDateTimeLocal = (d: any): string => {
    if (!d) return '';
    const date = d.toDate ? d.toDate() : new Date(d);
    if (isNaN(date.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const updatePageField = (key: string, value: any) => {
    setLandingData((prev: any) => ({ ...prev, [key]: value }));
  };

  useEffect(() => {
    if (!id || !user) return;
    const loadLandingAndStyle = async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/sales-pages/${id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setLandingData(data);
          setActiveUntilStr(formatDateTimeLocal(data.activeUntil));

          const baseP = typeof data.price === 'number' ? data.price : 0;
          const pConfig = data.pricing?.pricesByGateway || {};
          setAllowedPaymentMethods(Array.isArray(data.allowedPaymentMethods) && data.allowedPaymentMethods.length > 0 ? data.allowedPaymentMethods : ['mercadopago', 'transfer']);
          setPriceMercadoPago(data.priceMercadoPago ?? pConfig.mercadopago?.amount ?? baseP);
          setPriceTransfer(data.priceTransfer ?? pConfig.transfer?.amount ?? baseP);
          setPriceGetnet(data.priceGetnet ?? pConfig.getnet?.amount ?? baseP);
          setPriceStripe(data.priceStripe ?? pConfig.stripe?.amount ?? data.pricing?.basePriceUSD ?? 30);
          setPricePaymentLink(pConfig.payment_link?.amount ?? baseP);
          setPaymentLinkUrl(pConfig.payment_link?.paymentUrl || data.paymentLinkUrl || '');
          setPaymentLinkCurrency(pConfig.payment_link?.currency === 'USD' ? 'USD' : 'ARS');
          
          const currentStyleId = data.styleId || 'classic'; // Fallback a classic
          let loadedStyle: any = null;
          if (currentStyleId) {
            // Firestore es la fuente de verdad (los admins editan estilos ahí).
            // Si no existe en Firestore, se usa el estático como fallback.
            const styleSnap = await getDoc(doc(db, 'landingStyles', currentStyleId));
            if (styleSnap.exists()) {
              loadedStyle = styleSnap.data();
              setStyleData(loadedStyle);
            } else {
              const staticStyle = getLandingStyle(currentStyleId);
              if (staticStyle) {
                loadedStyle = staticStyle;
                setStyleData(staticStyle);
              }
            }
          }

          // Si la landing no tiene styleTokens propios, copiar los del estilo
          if (loadedStyle?.tokens && !data.content?.designTokens?.styleTokens) {
            setLandingData((prev: any) => ({
              ...prev,
              content: {
                ...(prev.content || {}),
                designTokens: {
                  ...(prev.content?.designTokens || {}),
                  styleTokens: { ...loadedStyle.tokens }
                }
              }
            }));
          }

          if (data.courseId) {
            let courseSnap = await getDoc(doc(db, 'courses', data.courseId));
            if (courseSnap.exists()) {
              setCourseData(courseSnap.data());
            } else {
              // Si no existe en courses, podría ser una mentoría grupal
              courseSnap = await getDoc(doc(db, 'followups', data.courseId));
              if (courseSnap.exists()) {
                const fData = courseSnap.data();
                setCourseData({
                  ...fData,
                  title: fData.title || fData.goal || 'Mentoría',
                  description: fData.goal || fData.description || ''
                });
              }
            }
          }

          if (data.content?.sections?.length > 0) {
            setActiveSectionId(data.content.sections[0].id);
          }
        } else {
          toast({ variant: 'destructive', title: 'Error', description: 'Landing no encontrada' });
          router.push('/marketing/landings');
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    loadLandingAndStyle();
  }, [db, id, router, toast, user]);

  const handleSave = async () => {
    if (!id || !landingData) return;
    setSaving(true);
    try {
      const pricesByGateway: Record<string, any> = {};
      if (isMercadoPagoActive && allowedPaymentMethods.includes('mercadopago') && priceMercadoPago > 0) {
        pricesByGateway['mercadopago'] = { gatewayId: 'mercadopago', amount: priceMercadoPago, currency: 'ARS', isActive: true };
      }
      if (isTransferActive && allowedPaymentMethods.includes('transfer') && priceTransfer > 0) {
        pricesByGateway['transfer'] = { gatewayId: 'transfer', amount: priceTransfer, currency: 'ARS', isActive: true };
      }
      if (isGetnetActive && allowedPaymentMethods.includes('getnet') && priceGetnet > 0) {
        pricesByGateway['getnet'] = { gatewayId: 'getnet', amount: priceGetnet, currency: 'ARS', isActive: true };
      }
      if (isStripeActive && allowedPaymentMethods.includes('stripe') && priceStripe > 0) {
        pricesByGateway['stripe'] = { gatewayId: 'stripe', amount: priceStripe, currency: 'USD', isActive: true };
      }
      const effectiveAllowedMethods =
        isPaymentLinkActive && hasTutorWhatsapp
          ? allowedPaymentMethods
          : allowedPaymentMethods.filter(m => m !== 'payment_link');

      if (effectiveAllowedMethods.includes('payment_link')) {
        const linkCheck = validatePaymentLinkUrl(paymentLinkUrl);
        if (!linkCheck.valid || !linkCheck.normalizedUrl) {
          toast({
            variant: 'destructive',
            title: 'Link de pago inválido',
            description: linkCheck.error || 'Ingresa una URL https:// válida para habilitar Link de Pago en esta landing.',
          });
          setSaving(false);
          return;
        }
        pricesByGateway['payment_link'] = {
          gatewayId: 'payment_link',
          amount: pricePaymentLink > 0 ? pricePaymentLink : (landingData.price || 0),
          currency: paymentLinkCurrency,
          isActive: true,
          paymentUrl: linkCheck.normalizedUrl,
          providerLabel: linkCheck.providerLabel || 'Link de Pago',
        };
      }

      const updateData = cleanUndefined({
        content: landingData.content,
        price: landingData.price,
        oldPrice: landingData.oldPrice,
        priceMercadoPago: isMercadoPagoActive ? priceMercadoPago : null,
        priceTransfer: isTransferActive ? priceTransfer : null,
        priceGetnet: isGetnetActive ? priceGetnet : null,
        priceStripe: isStripeActive ? priceStripe : null,
        allowedPaymentMethods: effectiveAllowedMethods,
        pricing: {
          basePriceUSD: priceStripe > 0 ? priceStripe : undefined,
          pricesByGateway,
        },
        activeUntil: landingData.activeUntil || null,
        language: landingData.language || 'es-AR',
        isActive: landingData.isActive ?? false,
        status: landingData.status || 'pendiente',
        bundleItems: landingData.bundleItems || undefined,
      });

      const token = await user?.getIdToken();
      const res = await fetch('/api/sales-pages', {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ pageId: id, data: updateData })
      });

      if (!res.ok) throw new Error('Error al guardar los cambios');
      toast({ title: 'Éxito', description: 'Cambios guardados correctamente.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateSection = async () => {
    if (!activeSectionId || !landingData || !courseData) return;
    
    setIsRegenerating(true);
    try {
      const baseId = activeSectionId.split('_')[0];
      const styleSec = baseId === 'bundleGrid' ? { 
  id: 'bundleGrid', 
  name: 'Grilla de Combo', 
  description: 'Muestra los productos incluidos en el paquete.',
  fields: [
    { id: 'headline', label: 'Título', type: 'text' },
    { id: 'subheadline', label: 'Subtítulo', type: 'text' }
  ]
} : styleData?.availableSections?.find((s: any) => s.id === baseId);

      const result = await regenerateSectionV2({
        courseTitle: courseData.title,
        courseDescription: courseData.description || '',
        mentorName: profile?.displayName || 'Tutor',
        targetAudience: landingData.targetAudience || 'Estudiantes',
        styleId: landingData.styleId || 'classic',
        sectionId: activeSectionId,
        sectionName: styleSec?.name || 'Sección',
        sectionDescription: styleSec?.description,
        productType: courseData.productType,
        language: landingData.language || 'es-AR'
      });

      // Maintain existing image and video URLs so they are not lost
      const currentSection = landingData.content.sections.find((s: any) => s.id === activeSectionId);
      
      const newSections = landingData.content.sections.map((s: any) => 
        s.id === activeSectionId ? { 
          ...s, 
          ...result,
          imageUrl: result.imageUrl || currentSection?.imageUrl,
          videoUrl: result.videoUrl || currentSection?.videoUrl
        } : s
      );
      
      setLandingData({
        ...landingData,
        content: { ...landingData.content, sections: newSections }
      });
      toast({ title: 'Éxito', description: 'Sección regenerada con IA.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleGenerateAllImages = async () => {
    if (!landingData?.content?.sections || !courseData || !storage) return;
    setIsGeneratingImages(true);
    try {
      const pendingSections = getSectionsNeedingImages(landingData.content.sections, styleData);
      if (pendingSections.length === 0) {
        toast({ title: 'Sin imágenes pendientes', description: 'Todas las secciones ya tienen imagen.' });
        return;
      }

      const ctx = {
        styleName: styleData?.name || 'Classic',
        styleDescription: styleData?.description || '',
        palette: {
          primary: landingData.content.designTokens?.primary || '#3B2D86',
          accent: landingData.content.designTokens?.accent || '#FACC15',
          secondary: landingData.content.designTokens?.secondary || '#F8FAFC',
        },
        courseTitle: courseData.title,
      };

      const updatedSections = [...landingData.content.sections];

      for (let i = 0; i < pendingSections.length; i++) {
        const sec = pendingSections[i];
        setImageGenProgress(`${i + 1}/${pendingSections.length}: ${sec.baseType}`);

        const prompt = buildSectionPrompt(sec, ctx);
        const contextHint = buildContextHint(sec, ctx);
        const keywords = sec.title || sec.content || sec.baseType;

        const res = await fetch('/api/ai/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: '',
            keywords,
            courseTitle: ctx.courseTitle,
            contextHint,
            engine: 'free',
            channel: 'landing',
            uid: profile?.uid,
            role: profile?.role,
            styleId: landingData?.styleId || styleData?.id,
          }),
        });

        if (!res.ok) {
          console.warn(`[Images] Failed section ${sec.id}: ${res.status}`);
          continue;
        }

        const data = await res.json();
        if (!data.imageDataUrl) {
          console.warn(`[Images] No image data for ${sec.id}`);
          continue;
        }

        const landingId = id || landingData.id || landingData.courseId;
        const storagePath = `landings/${landingId}/assets/ai_${sec.id}_${Date.now()}.jpg`;
        const sRef = ref(storage, storagePath);
        await uploadString(sRef, data.imageDataUrl, 'data_url');
        const downloadUrl = await getDownloadURL(sRef);

        const idx = updatedSections.findIndex((s: any) => s.id === sec.id);
        if (idx >= 0) {
          updatedSections[idx] = { ...updatedSections[idx], imageUrl: downloadUrl };
        }
      }

      setLandingData({
        ...landingData,
        content: { ...landingData.content, sections: updatedSections },
      });

      toast({ title: 'Imágenes generadas', description: `Se procesaron ${pendingSections.length} secciones.` });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsGeneratingImages(false);
      setImageGenProgress('');
    }
  };

  const updateActiveSection = (updates: any) => {
    if (!landingData || !activeSectionId) return;
    const sections = [...(landingData.content?.sections || [])];
    const idx = sections.findIndex((s: any) => s.id === activeSectionId);
    if (idx >= 0) {
      sections[idx] = { ...sections[idx], ...updates };
    } else {
      sections.push({ id: activeSectionId, ...updates });
    }
    setLandingData({
      ...landingData,
      content: {
        ...landingData.content,
        sections
      }
    });
  };

  const updateDesignTokens = (tokens: any) => {
    setLandingData((prev: any) => ({
      ...prev,
      content: {
        ...prev.content,
        designTokens: {
          ...(prev.content?.designTokens || {}),
          ...tokens
        }
      }
    }));
  };

  const applyBrand = (brand: StyleBrand) => {
    updateDesignTokens({
      styleTokens: { ...brand.tokens },
      typography: brand.typography,
      primary: brand.palette.primary,
      secondary: brand.palette.secondary,
      accent: brand.palette.accent,
      brandApplied: brand.name
    });
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="h-[80vh] flex items-center justify-center">
          <Loader2 className="animate-spin text-primary w-10 h-10" />
        </div>
      </DashboardLayout>
    );
  }

  const activeSection = landingData?.content?.sections?.find((s: any) => s.id === activeSectionId) || (activeSectionId === 'footer_0' ? { id: 'footer_0', title: 'Sígueme en mis Redes', content: '', bullets: [] } : undefined);

  const brands = styleData?.brands || [];
  const customBrands = profile?.profile?.brands || profile?.myBrands || [];
  const allAvailableBrands = [...brands, ...customBrands];
  
  const appliedBrandName = landingData?.content?.designTokens?.brandApplied;
  const activeBrand: StyleBrand | undefined =
    (appliedBrandName && allAvailableBrands.find((b: StyleBrand) => b.name === appliedBrandName)) ||
    allAvailableBrands.find((b: StyleBrand) => b.palette?.primary === landingData?.content?.designTokens?.primary && b.typography?.name === landingData?.content?.designTokens?.typography?.name) ||
    undefined;

  const presentBaseIds = new Set((landingData?.content?.sections || []).map((s: any) => s.id.split('_')[0]));
  const missingSections = (styleData?.availableSections || []).filter((s: any) => !presentBaseIds.has(s.id));

  const addSection = (secDef: any) => {
    const baseId = secDef.id;
    const existingCount = (landingData?.content?.sections || []).filter((s: any) => s.id.startsWith(baseId + '_')).length;
    const newSec = {
      id: `${baseId}_${existingCount}`,
      name: secDef.name,
      title: secDef.name,
      subtitle: '',
      content: '',
      bullets: [] as string[],
      isVisible: true,
    };
    setLandingData((prev: any) => ({
      ...prev,
      content: {
        ...prev.content,
        sections: [...(prev.content?.sections || []), newSec],
      },
    }));
    setActiveSectionId(newSec.id);
  };

  return (
    <DashboardLayout>
      <div className="max-w-[1600px] mx-auto pb-20 space-y-6">
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sticky top-0 bg-muted/80 backdrop-blur-md z-10 py-4 border-b border-border/50">
          <div className="flex items-center gap-4 min-w-0">
            <Button variant="ghost" size="icon" onClick={() => router.push('/marketing/landings')} className="rounded-full shrink-0">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-lg lg:text-2xl font-headline font-bold text-foreground truncate">Editor V2: {landingData?.title}</h1>
              <p className="text-xs text-muted-foreground">Modifica los contenidos de cada sección en tiempo real.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 w-full lg:w-auto lg:justify-end justify-end">
            <Button
              onClick={handleGenerateAllImages}
              disabled={isGeneratingImages}
              variant="outline"
              aria-label="Generar imágenes"
              className="rounded-full font-bold border-primary/30 text-primary hover:bg-primary/10 h-10 w-10 px-0 md:w-auto md:px-5"
            >
              {isGeneratingImages ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
              <span className="hidden md:inline">{isGeneratingImages ? imageGenProgress || 'Generando...' : 'Generar Imágenes'}</span>
            </Button>
            <Button variant="outline" onClick={() => window.open(`/v/${id}`, '_blank')} aria-label="Previsualizar landing" className="rounded-full font-bold h-10 w-10 px-0 md:w-auto md:px-5">
              <Eye className="w-4 h-4" />
              <span className="hidden md:inline">Previsualizar</span>
            </Button>
            <Button onClick={handleSave} disabled={saving} aria-label="Guardar cambios" className="rounded-full font-bold bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm h-10 w-10 px-0 md:w-auto md:px-5">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span className="hidden md:inline">Guardar Cambios</span>
            </Button>
          </div>
        </header>

         <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-8 items-start">
           {/* Panel Izquierdo: Lista de Secciones */}
           <Card className="shadow-none border-border/50 bg-white/50 h-full overflow-hidden flex flex-col rounded-2xl">
             {/* Botón de alternancia en mobile */}
             <div className="lg:hidden p-3 border-b border-border/50 bg-muted/50 flex gap-2">
               <Button
                 variant={mobileView === 'list' ? 'default' : 'outline'}
                 size="sm"
                 onClick={() => setMobileView('list')}
                 className="flex-1 font-bold"
               >
                 Secciones
               </Button>
               <Button
                 variant={mobileView === 'editor' ? 'default' : 'outline'}
                 size="sm"
                 onClick={() => setMobileView('editor')}
                 className="flex-1 font-bold"
               >
                 Editor
               </Button>
             </div>
             <div className="p-4 border-b border-border/50 bg-muted/50">
               <h3 className="font-bold text-sm text-foreground">Diseño y Configuración</h3>
             </div>
            <div className="p-3">
              <button
                onClick={() => setActiveSectionId('global_settings')}
                className={cn(
                  "w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-colors",
                  activeSectionId === 'global_settings' 
                    ? "bg-primary text-white shadow-sm"
                    : "hover:bg-muted text-muted-foreground bg-muted border border-border"
                )}
              >
                🎨 Paleta y Tipografía
              </button>
              <button
                onClick={() => setActiveSectionId('page_data')}
                className={cn(
                  "w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-colors mt-2",
                  activeSectionId === 'page_data' 
                    ? "bg-primary text-white shadow-sm"
                    : "hover:bg-muted text-muted-foreground bg-muted border border-border"
                )}
              >
                📄 Datos de la Página
              </button>
              <button
                onClick={() => setActiveSectionId('footer_0')}
                className={cn(
                  "w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-colors mt-2",
                  activeSectionId === 'footer_0' 
                    ? "bg-foreground text-white shadow-sm"
                    : "hover:bg-muted text-muted-foreground bg-muted border border-border"
                )}
              >
                🔗 Pie de Página (Links)
              </button>
            </div>
            <div className="p-4 border-y border-border/50 bg-muted/50">
              <h3 className="font-bold text-sm text-foreground">Estructura de la Página</h3>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-3 space-y-1">
                {[...(landingData?.content?.sections || [])].sort((a: any, b: any) => {
                  const aBase = String(a?.id || '').split('_')[0];
                  const bBase = String(b?.id || '').split('_')[0];
                  const aIdx = styleData?.availableSections?.findIndex((s: any) => s.id === aBase) ?? 999;
                  const bIdx = styleData?.availableSections?.findIndex((s: any) => s.id === bBase) ?? 999;
                  return aIdx - bIdx;
                }).map((sec: any, secIdx: number) => {
                  const baseId = String(sec?.id || '').split('_')[0];
                  const styleSec = baseId === 'bundleGrid' ? { 
  id: 'bundleGrid', 
  name: 'Grilla de Combo', 
  description: 'Muestra los productos incluidos en el paquete.',
  fields: [
    { id: 'headline', label: 'Título', type: 'text' },
    { id: 'subheadline', label: 'Subtítulo', type: 'text' }
  ]
} : styleData?.availableSections?.find((s: any) => s.id === baseId);
                  const displayTitle = styleSec?.name || sec.name || sec.id;
                  
                  return (
                    <button
                      key={`${sec.id || baseId}__${secIdx}`}
                      onClick={() => setActiveSectionId(sec.id)}
                      className={cn(
                        "w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-colors",
                        activeSectionId === sec.id 
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "hover:bg-muted text-muted-foreground"
                      )}
                    >
                      {displayTitle}
                    </button>
                  );
                })}
              </div>
            </ScrollArea>
            {missingSections.length > 0 && (
              <>
                <div className="p-4 border-t border-border/50 bg-muted/50">
                  <h3 className="font-bold text-sm text-foreground">Agregar Secciones</h3>
                </div>
                <div className="p-3 space-y-1">
                  {missingSections.map((sec: any) => (
                    <button
                      key={sec.id}
                      onClick={() => addSection(sec)}
                      className="w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-colors hover:bg-muted text-muted-foreground bg-muted border border-dashed border-border flex items-center justify-between gap-2"
                    >
                      <span>{sec.name}</span>
                      <span className="text-primary font-black text-base leading-none">+</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* Panel Derecho: Editor de la Sección Activa */}
          {(activeSection || activeSectionId === 'global_settings' || activeSectionId === 'page_data') ? (
            <Card className={cn(
              "shadow-sm border-border/50 h-full overflow-hidden flex flex-col rounded-2xl bg-white",
              mobileView === 'list' ? "hidden lg:block" : "block"
            )}>
              <div className="p-6 border-b border-border/50 flex items-center justify-between">
                <h2 className="text-xl font-black text-foreground">
                  {activeSectionId === 'global_settings' ? 'Configuración Visual Global' : activeSectionId === 'page_data' ? 'Datos de la Página' : `Editando: ${(() => {
                    const baseId = activeSection.id?.split('_')[0];
                    const styleSec = baseId === 'bundleGrid' ? { 
  id: 'bundleGrid', 
  name: 'Grilla de Combo', 
  description: 'Muestra los productos incluidos en el paquete.',
  fields: [
    { id: 'headline', label: 'Título', type: 'text' },
    { id: 'subheadline', label: 'Subtítulo', type: 'text' }
  ]
} : styleData?.availableSections?.find((s: any) => s.id === baseId);
                    return styleSec?.name || activeSection?.name || activeSection?.id;
                  })()}`}
                </h2>
                {activeSectionId !== 'global_settings' && activeSectionId !== 'page_data' && activeSectionId !== 'footer' && (
                  <Button 
                    onClick={handleRegenerateSection} 
                    disabled={isRegenerating}
                    size="sm" 
                    variant="outline" 
                    className="ml-auto font-bold text-primary border-primary/20 bg-primary/10 hover:bg-primary/15"
                  >
                    {isRegenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                    Re-escribir con IA
                  </Button>
                )}
              </div>
              <ScrollArea className="flex-1 p-6">
                <div className="max-w-2xl space-y-6">
                  {activeSectionId === 'page_data' ? (
                    <div className="space-y-8">
                      {/* PRECIO Y VENCIMIENTO */}
                      <div className="space-y-4">
                        <Label className="text-lg font-bold text-foreground">Precio y Vencimiento</Label>
                        <p className="text-sm text-muted-foreground">Precio actual, precio ancla (tachado) y cuándo caduca la oferta. El countdown cuenta el tiempo real hasta el vencimiento.</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <Label className="text-xs text-muted-foreground">Precio actual ($)</Label>
                            <Input
                              type="number"
                              value={landingData?.price ?? ''}
                              onChange={(e) => updatePageField('price', e.target.value === '' ? 0 : Number(e.target.value))}
                              className="font-bold text-lg"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs text-muted-foreground">Precio anterior / ancla (tachado $)</Label>
                            <Input
                              type="number"
                              value={landingData?.oldPrice ?? ''}
                              onChange={(e) => updatePageField('oldPrice', e.target.value === '' ? null : Number(e.target.value))}
                              placeholder="Vacío = automático (precio × 2.94)"
                              className="font-bold text-lg"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs text-muted-foreground">Caducidad de la oferta (countdown)</Label>
                          <Input
                            type="datetime-local"
                            value={activeUntilStr}
                            onChange={(e) => {
                              setActiveUntilStr(e.target.value);
                              updatePageField('activeUntil', e.target.value ? new Date(e.target.value) : null);
                            }}
                          />
                        </div>

                        {/* IDIOMA Y MODISMO */}
                        <div className="pt-6 border-t border-border space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
                                <Globe className="h-4 w-4 text-primary" />
                              </div>
                              <div>
                                <Label className="text-sm font-bold text-foreground">Idioma y Modismo del Copy</Label>
                                <p className="text-xs text-muted-foreground">Dialecto aplicado al regenerar textos con IA y heredado por las campañas asociadas.</p>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-muted text-foreground border border-border">
                              {landingData?.language || 'es-AR'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                            {SUPPORTED_LANGUAGES.map((lang) => {
                              const isSelected = (landingData?.language || 'es-AR') === lang.code;
                              return (
                                <button
                                  key={lang.code}
                                  type="button"
                                  onClick={() => updatePageField('language', lang.code)}
                                  className={cn(
                                    "p-3 rounded-xl border text-left transition-[color,background-color,border-color] duration-150 ease-out relative overflow-hidden",
                                    isSelected
                                      ? "border-primary bg-primary/5 shadow-sm"
                                      : "border-border bg-white hover:border-primary/30 hover:bg-muted/20"
                                  )}
                                >
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-muted text-foreground border border-border">
                                      {lang.badge}
                                    </span>
                                    {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                                  </div>
                                  <p className={cn("text-xs font-bold leading-tight", isSelected ? "text-primary" : "text-foreground")}>
                                    {lang.label}
                                  </p>
                                  <p className="text-[9px] text-muted-foreground mt-1 line-clamp-2">
                                    {lang.description}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* MEDIOS DE PAGO Y PRECIOS POR PASARELA */}
                        <div className="pt-6 border-t border-border space-y-4">
                          <div>
                            <Label className="text-base font-bold text-foreground">Medios de Pago y Precios por Pasarela</Label>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Configura el valor específico que se cobrará al alumno según la pasarela que utilice. Las pasarelas locales operan en ARS y las globales en USD.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* Mercado Pago */}
                            <div className={cn("p-4 rounded-xl border transition-[color,background-color,border-color,opacity] duration-150 ease-out", allowedPaymentMethods.includes('mercadopago') ? 'bg-primary/5 border-primary/40' : 'bg-muted/30 border-border opacity-70')}>
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                                    MP
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <p className="font-bold text-xs text-foreground">Mercado Pago</p>
                                      {!isMercadoPagoActive && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-warn/15 text-warn rounded font-semibold">Configurar</span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-muted-foreground">Tarjetas y saldo (ARS)</p>
                                  </div>
                                </div>
                                <Switch
                                  checked={allowedPaymentMethods.includes('mercadopago')}
                                  onCheckedChange={(checked) => {
                                    setAllowedPaymentMethods(prev => checked ? [...prev, 'mercadopago'] : prev.filter(m => m !== 'mercadopago'));
                                  }}
                                />
                              </div>
                              {allowedPaymentMethods.includes('mercadopago') && (
                                <div className="space-y-1">
                                  <Label className="text-[10px] font-bold text-primary uppercase">Precio Cobro MP ($ ARS)</Label>
                                  <div className="relative">
                                    <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-primary" />
                                    <Input
                                      type="number"
                                      value={priceMercadoPago || ''}
                                      onChange={e => setPriceMercadoPago(Number(e.target.value))}
                                      placeholder={String(landingData?.price || 0)}
                                      className="h-9 rounded-lg bg-white pl-8 font-bold text-xs"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Transferencia Bancaria */}
                            <div className={cn("p-4 rounded-xl border transition-[color,background-color,border-color,opacity] duration-150 ease-out", allowedPaymentMethods.includes('transfer') ? 'bg-primary/5 border-primary/40' : 'bg-muted/30 border-border opacity-70')}>
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                                    TB
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <p className="font-bold text-xs text-foreground">Transferencia CBU/CVU</p>
                                      {!isTransferActive && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-warn/15 text-warn rounded font-semibold">Configurar</span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-muted-foreground">Aprobación directa (ARS)</p>
                                  </div>
                                </div>
                                <Switch
                                  checked={allowedPaymentMethods.includes('transfer')}
                                  onCheckedChange={(checked) => {
                                    setAllowedPaymentMethods(prev => checked ? [...prev, 'transfer'] : prev.filter(m => m !== 'transfer'));
                                  }}
                                />
                              </div>
                              {allowedPaymentMethods.includes('transfer') && (
                                <div className="space-y-1">
                                  <Label className="text-[10px] font-bold text-primary uppercase">Precio Transferencia ($ ARS)</Label>
                                  <div className="relative">
                                    <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-primary" />
                                    <Input
                                      type="number"
                                      value={priceTransfer || ''}
                                      onChange={e => setPriceTransfer(Number(e.target.value))}
                                      placeholder={String(landingData?.price || 0)}
                                      className="h-9 rounded-lg bg-white pl-8 font-bold text-xs"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Getnet Santander */}
                            <div className={cn("p-4 rounded-xl border transition-[color,background-color,border-color,opacity] duration-150 ease-out", allowedPaymentMethods.includes('getnet') ? 'bg-primary/5 border-primary/40' : 'bg-muted/30 border-border opacity-70')}>
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                                    GN
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <p className="font-bold text-xs text-foreground">Getnet Santander</p>
                                      {!isGetnetActive && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-warn/15 text-warn rounded font-semibold">Configurar</span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-muted-foreground">Tarjetas bancarias (ARS)</p>
                                  </div>
                                </div>
                                <Switch
                                  checked={allowedPaymentMethods.includes('getnet')}
                                  onCheckedChange={(checked) => {
                                    setAllowedPaymentMethods(prev => checked ? [...prev, 'getnet'] : prev.filter(m => m !== 'getnet'));
                                  }}
                                />
                              </div>
                              {allowedPaymentMethods.includes('getnet') && (
                                <div className="space-y-1">
                                  <Label className="text-[10px] font-bold text-primary uppercase">Precio Getnet ($ ARS)</Label>
                                  <div className="relative">
                                    <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-primary" />
                                    <Input
                                      type="number"
                                      value={priceGetnet || ''}
                                      onChange={e => setPriceGetnet(Number(e.target.value))}
                                      placeholder={String(landingData?.price || 0)}
                                      className="h-9 rounded-lg bg-white pl-8 font-bold text-xs"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Stripe Internacional */}
                            <div className={cn("p-4 rounded-xl border transition-[color,background-color,border-color,opacity] duration-150 ease-out", allowedPaymentMethods.includes('stripe') ? 'bg-primary/5 border-primary/40' : 'bg-muted/30 border-border opacity-70')}>
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                                    ST
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <p className="font-bold text-xs text-foreground">Stripe (Internacional)</p>
                                      {!isStripeActive && (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-warn/15 text-warn rounded font-semibold">Configurar</span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-muted-foreground">Tarjetas globales (USD)</p>
                                  </div>
                                </div>
                                <Switch
                                  checked={allowedPaymentMethods.includes('stripe')}
                                  onCheckedChange={(checked) => {
                                    setAllowedPaymentMethods(prev => checked ? [...prev, 'stripe'] : prev.filter(m => m !== 'stripe'));
                                  }}
                                />
                              </div>
                              {allowedPaymentMethods.includes('stripe') && (
                                <div className="space-y-1">
                                  <Label className="text-[10px] font-bold text-primary uppercase">Precio Internacional (USD $)</Label>
                                  <div className="relative">
                                    <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-primary" />
                                    <Input
                                      type="number"
                                      value={priceStripe || ''}
                                      onChange={e => setPriceStripe(Number(e.target.value))}
                                      placeholder="35"
                                      className="h-9 rounded-lg bg-white pl-8 font-bold text-xs"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Link de Pago Externo (solo configurable si está dado de alta en Métodos de Cobro y con WhatsApp) */}
                            <div className={cn("p-4 rounded-xl border transition-[color,background-color,border-color,opacity] duration-150 ease-out md:col-span-2", (isPaymentLinkActive && hasTutorWhatsapp && allowedPaymentMethods.includes('payment_link')) ? 'bg-primary/5 border-primary/40' : 'bg-muted/30 border-border opacity-70')}>
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                                    <Link2 className="h-4 w-4" />
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <p className="font-bold text-xs text-foreground">Link de Pago Externo</p>
                                      {!isPaymentLinkActive ? (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-danger/15 text-danger rounded font-semibold">Alta requerida en Métodos de Cobro</span>
                                      ) : !hasTutorWhatsapp ? (
                                        <span className="text-[9px] px-1.5 py-0.2 bg-danger/15 text-danger rounded font-semibold">Falta WhatsApp en Perfil</span>
                                      ) : null}
                                    </div>
                                    <p className="text-[10px] text-muted-foreground">
                                      {!isPaymentLinkActive
                                        ? 'Da de alta el medio "Link de Pago" en Métodos de Cobro para habilitarlo en tus landings.'
                                        : !hasTutorWhatsapp
                                          ? 'Configura tu WhatsApp en tu Perfil para habilitarlo en tus landings.'
                                          : 'Getnet Link & Pay, Nave, Ualá Bis, MP Link (exclusivo de esta landing)'}
                                    </p>
                                  </div>
                                </div>
                                <Switch
                                  disabled={!isPaymentLinkActive || !hasTutorWhatsapp}
                                  checked={isPaymentLinkActive && hasTutorWhatsapp && allowedPaymentMethods.includes('payment_link')}
                                  onCheckedChange={(checked) => {
                                    if (!isPaymentLinkActive || !hasTutorWhatsapp) return;
                                    setAllowedPaymentMethods(prev => checked ? [...prev, 'payment_link'] : prev.filter(m => m !== 'payment_link'));
                                  }}
                                />
                              </div>
                              {isPaymentLinkActive && hasTutorWhatsapp && allowedPaymentMethods.includes('payment_link') && (
                                <div className="space-y-3">
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                      <Label className="text-[10px] font-bold text-primary uppercase">URL del Link de Pago (HTTPS)</Label>
                                      {paymentLinkUrl.trim() && validatePaymentLinkUrl(paymentLinkUrl).valid && (
                                        <span className="text-[10px] font-bold text-success">
                                          Detectado: {detectPaymentLinkProvider(paymentLinkUrl.trim())}
                                        </span>
                                      )}
                                    </div>
                                    <Input
                                      type="url"
                                      value={paymentLinkUrl}
                                      onChange={e => setPaymentLinkUrl(e.target.value)}
                                      placeholder="https://www.globalgetnet.com/get-link-and-pay/..."
                                      className="h-9 rounded-lg bg-white font-mono text-xs"
                                    />
                                  </div>
                                  <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                      <Label className="text-[10px] font-bold text-primary uppercase">Precio Link de Pago</Label>
                                      <div className="relative">
                                        <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-primary" />
                                        <Input
                                          type="number"
                                          value={pricePaymentLink || ''}
                                          onChange={e => setPricePaymentLink(Number(e.target.value))}
                                          placeholder={String(landingData?.price || 0)}
                                          className="h-9 rounded-lg bg-white pl-8 font-bold text-xs"
                                        />
                                      </div>
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-[10px] font-bold text-primary uppercase">Moneda</Label>
                                      <select
                                        value={paymentLinkCurrency}
                                        onChange={e => setPaymentLinkCurrency(e.target.value as 'ARS' | 'USD')}
                                        className="w-full h-9 rounded-lg bg-white border border-input px-2.5 text-xs font-bold text-foreground"
                                      >
                                        <option value="ARS">ARS (Argentina)</option>
                                        <option value="USD">USD (Internacional)</option>
                                      </select>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {!isMercadoPagoActive && !isTransferActive && !isGetnetActive && !isStripeActive && !isPaymentLinkActive && (
                            <p className="text-xs text-danger font-medium flex items-center gap-1.5">
                              <AlertTriangle className="h-4 w-4 shrink-0" /> No tienes métodos de cobro activos en tu cuenta. Configúralos en Métodos de Cobro.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : activeSectionId === 'global_settings' ? (
                    <div className="space-y-8">
                      {/* BRANDS */}
                      <div className="space-y-4">
                        <Label className="text-lg font-bold text-foreground">Brand Visual</Label>
                        <p className="text-sm text-muted-foreground">Pack completo: tokens + tipografía + paleta. El brand activo es el que aplica la landing; seleccioná uno para ver su gama completa.</p>
                        <BrandVisual
                          brands={brands}
                          customBrands={customBrands}
                          activeName={activeBrand?.name}
                          onSelect={applyBrand}
                        />
                      </div>

                      {/* TOKENS CSS */}
                      <div className="space-y-4 pt-6 border-t border-muted">
                        <div className="flex items-center justify-between">
                          <Label className="text-lg font-bold text-foreground">Tokens CSS</Label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-xs text-muted-foreground hover:text-muted-foreground"
                            onClick={() => {
                              const updated = { ...landingData };
                              if (activeBrand) {
                                updated.content.designTokens.styleTokens = { ...activeBrand.tokens };
                              } else if (updated.content?.designTokens?.styleTokens) {
                                delete updated.content.designTokens.styleTokens;
                              }
                              setLandingData(updated);
                            }}
                          >
                            Restaurar valores del estilo
                          </Button>
                        </div>
                        <p className="text-sm text-muted-foreground">Valores del brand activo. Se aplican al renderizar la landing; para cambiarlos, seleccioná otro brand arriba.</p>
                        <div className="grid grid-cols-2 gap-3">
                          {styleData?.tokens && Object.entries(TOKEN_LABELS).filter(([key]) => key !== 'extraTokens').map(([key, label]) => {
                            const tokenKey = key as keyof StyleTokens;
                            const styleVal = styleData.tokens[tokenKey];
                            const overrideVal = landingData?.content?.designTokens?.styleTokens?.[tokenKey];
                            const currentVal = overrideVal ?? styleVal;
                            return (
                              <div key={key} className="space-y-1">
                                <label className="text-xs font-medium text-muted-foreground">{label}</label>
                                <div
                                  className="flex h-8 w-full items-center rounded-md border border-input bg-muted px-3 py-1 text-xs font-mono text-foreground"
                                  title={TOKEN_DESCRIPTIONS[tokenKey]}
                                >
                                  {currentVal}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : activeSectionId === 'footer_0' ? (
                    <div className="space-y-4">
                      <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl text-sm text-blue-700 leading-relaxed">
                        <p className="font-bold mb-1">📌 Pie de Página automático</p>
                        <p>Los íconos de redes sociales (Instagram, TikTok, YouTube, etc.) se muestran automáticamente desde tu <strong>perfil de tutor</strong>. No necesitas configurarlos aquí.</p>
                      </div>
                      <div className="flex items-center justify-between p-4 bg-muted border border-muted rounded-xl">
                        <div>
                          <Label className="font-bold text-foreground text-base">Mostrar Pie de Página</Label>
                          <p className="text-sm text-muted-foreground">Muestra u oculta las redes sociales y el copyright en la landing.</p>
                        </div>
                        <Switch 
                          checked={activeSection.isVisible !== false} 
                          onCheckedChange={(checked) => updateActiveSection({ isVisible: checked })}
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                  {/* Visibilidad de la Sección */}
                  {(() => {
                    const baseId = activeSection.id.split('_')[0];
                    const activeSectionStyle = baseId === 'bundleGrid' ? { 
  id: 'bundleGrid', 
  name: 'Grilla de Combo', 
  description: 'Muestra los productos incluidos en el paquete.',
  fields: [
    { id: 'headline', label: 'Título', type: 'text' },
    { id: 'subheadline', label: 'Subtítulo', type: 'text' }
  ]
} : styleData?.availableSections?.find((s: any) => s.id === baseId);
                    
                    if (!activeSectionStyle) return null;

                    return (
                      <div className="flex items-center justify-between p-4 bg-muted border border-muted rounded-xl">
                        <div>
                          <Label className="font-bold text-foreground text-base">Sección Visible</Label>
                          <p className="text-sm text-muted-foreground">
                            {activeSectionStyle.required 
                              ? "Esta sección es obligatoria para este diseño." 
                              : "Muestra u oculta esta sección en la landing page."}
                          </p>
                        </div>
                        <Switch 
                          checked={activeSectionStyle.required ? true : (activeSection.isVisible !== false)} 
                          disabled={activeSectionStyle.required}
                          onCheckedChange={(checked) => updateActiveSection({ isVisible: checked })}
                        />
                      </div>
                    );
                  })()}

                  {/* Inputs de Texto Generales */}
                  {activeSection.title !== undefined && (
                    <div className="space-y-2">
                      <Label className="font-bold text-foreground">Título Principal</Label>
                      <Input 
                        value={activeSection.title}
                        onChange={(e) => updateActiveSection({ title: e.target.value })}
                        className="font-bold text-lg"
                       size="lg" />
                    </div>
                  )}
                  {activeSection.subtitle !== undefined && (
                    <div className="space-y-2">
                      <Label className="font-bold text-foreground">Subtítulo</Label>
                      <Textarea 
                        value={activeSection.subtitle}
                        onChange={(e) => updateActiveSection({ subtitle: e.target.value })}
                        className="min-h-[100px] resize-none"
                      />
                    </div>
                  )}
                  {activeSection.id.startsWith('bundleGrid') && landingData?.bundleItems && (
                    <div className="space-y-4 pt-4 border-t border-muted">
                      <Label className="font-bold text-foreground">Cursos en el Combo</Label>
                      <p className="text-xs text-muted-foreground mb-4">Puedes cambiar el orden y personalizar el texto para esta página de ventas. (Si dejas el texto en blanco, se usará el original del curso).</p>
                      {landingData.bundleItems.map((item: any, idx: number) => (
                        <div key={idx} className="p-4 border rounded-xl space-y-3 bg-white">
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold bg-muted px-2 py-1 rounded">Item {idx + 1} - {defaultBundleInfos[item.productId]?.title || 'Cargando...'}</span>
                            <div className="flex gap-2">
                               <button 
                                 disabled={idx === 0} 
                                 onClick={() => {
                                   const newItems = [...landingData.bundleItems];
                                   const temp = newItems[idx - 1];
                                   newItems[idx - 1] = newItems[idx];
                                   newItems[idx] = temp;
                                   setLandingData({ ...landingData, bundleItems: newItems });
                                 }}
                                 className="text-xs text-primary hover:underline disabled:opacity-50"
                               >Subir</button>
                               <button 
                                 disabled={idx === landingData.bundleItems.length - 1} 
                                 onClick={() => {
                                   const newItems = [...landingData.bundleItems];
                                   const temp = newItems[idx + 1];
                                   newItems[idx + 1] = newItems[idx];
                                   newItems[idx] = temp;
                                   setLandingData({ ...landingData, bundleItems: newItems });
                                 }}
                                 className="text-xs text-primary hover:underline disabled:opacity-50"
                               >Bajar</button>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] uppercase font-bold text-muted-foreground">Título Personalizado</Label>
                            <Input 
                              placeholder={defaultBundleInfos[item.productId]?.title || 'Título original por defecto'} 
                              value={item.customTitle || ''} 
                              onChange={(e) => {
                                const newItems = [...landingData.bundleItems];
                                newItems[idx] = { ...newItems[idx], customTitle: e.target.value };
                                setLandingData({ ...landingData, bundleItems: newItems });
                              }}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] uppercase font-bold text-muted-foreground">Descripción Personalizada</Label>
                            <Textarea 
                              placeholder={defaultBundleInfos[item.productId]?.description || 'Descripción original por defecto'} 
                              value={item.customDescription || ''} 
                              onChange={(e) => {
                                const newItems = [...landingData.bundleItems];
                                newItems[idx] = { ...newItems[idx], customDescription: e.target.value };
                                setLandingData({ ...landingData, bundleItems: newItems });
                              }}
                              className="min-h-[80px]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeSection.id.startsWith('heroVideo') && (
                    <div className="space-y-3 pt-4 border-t border-muted">
                      <Label className="font-bold text-foreground">Oferta Relámpago (Hero)</Label>
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">Sello / Badge superior</Label>
                        <Input
                          value={activeSection.badge || ''}
                          onChange={(e) => updateActiveSection({ badge: e.target.value })}
                          placeholder="Ej: Cupo limitado"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">Micro prueba social (debajo del precio)</Label>
                        <Input
                          value={activeSection.micro || ''}
                          onChange={(e) => updateActiveSection({ micro: e.target.value })}
                          placeholder="Ej: 4.9/5 — 1.200+ alumnos"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">Nota junto al countdown</Label>
                        <Input
                          value={activeSection.timerNote || ''}
                          onChange={(e) => updateActiveSection({ timerNote: e.target.value })}
                          placeholder="Ej: La oferta caduca en 48 horas"
                        />
                      </div>
                    </div>
                  )}
                  {(activeSection.content !== undefined || activeSection.body !== undefined) && (
                    <div className="space-y-2">
                      <Label className="font-bold text-foreground">Cuerpo de Texto</Label>
                      <Textarea 
                        value={activeSection.content || activeSection.body || ''}
                        onChange={(e) => updateActiveSection({ content: e.target.value })}
                        className="min-h-[150px]"
                      />
                    </div>
                  )}
                  {activeSection.id.startsWith('syllabus') ? (
                    <div className="space-y-3 pt-4 border-t border-muted">
                      <Label className="font-bold text-foreground">Módulos del Temario</Label>
                      <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl text-sm text-blue-700">
                        Los módulos de esta sección se sincronizan automáticamente con el contenido de tu curso. Solo puedes editar el título y la descripción principal.
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-4 border-t border-muted">
                      <Label className="font-bold text-foreground flex items-center justify-between">
                        Viñetas / Puntos Clave
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-6 text-xs text-primary"
                          onClick={() => updateActiveSection({ bullets: [...(activeSection.bullets || []), ''] })}
                        >
                          + Añadir Viñeta
                        </Button>
                      </Label>
                      {(activeSection.bullets || []).map((b: string, i: number) => (
                        <div key={i} className="flex gap-2">
                          <Textarea
                            value={b}
                            onChange={(e) => {
                              const newB = [...(activeSection.bullets || [])];
                              newB[i] = e.target.value;
                              updateActiveSection({ bullets: newB });
                            }}
                            className="min-h-[60px] flex-1"
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-danger hover:text-danger hover:bg-danger/10"
                            onClick={() => {
                              const newB = [...(activeSection.bullets || [])];
                              newB.splice(i, 1);
                              updateActiveSection({ bullets: newB });
                            }}
                          >
                            ✕
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inputs Multimedia */}
                  {(() => {
                    const baseId = activeSection.id.split('_')[0];
                    const activeSectionStyle = baseId === 'bundleGrid' ? { 
  id: 'bundleGrid', 
  name: 'Grilla de Combo', 
  description: 'Muestra los productos incluidos en el paquete.',
  fields: [
    { id: 'headline', label: 'Título', type: 'text' },
    { id: 'subheadline', label: 'Subtítulo', type: 'text' }
  ]
} : styleData?.availableSections?.find((s: any) => s.id === baseId);
                    const isHero = baseId === 'heroVideo';
                    const acceptsVideo = isHero || activeSectionStyle?.contentType === 'video' || activeSectionStyle?.contentType === 'mixed';
                    const acceptsImage = isHero || activeSectionStyle?.contentType === 'mixed' || activeSectionStyle?.contentType === 'image';

                    return (
                      <>
                        {acceptsVideo && (
                          <div className="space-y-2 pt-4 border-t border-muted">
                            <Label className="flex items-center gap-2 font-bold text-foreground">
                              <Video className="w-4 h-4 text-primary" />
                              URL del Video (Vimeo, YouTube)
                            </Label>
                            <Input 
                              value={activeSection.videoUrl || ''}
                              onChange={(e) => updateActiveSection({ videoUrl: e.target.value })}
                              placeholder="https://..."
                            />
                          </div>
                        )}
                        {acceptsImage && (
                          <div className="space-y-4 pt-4 border-t border-muted">
                            <Label className="flex items-center gap-2 font-bold text-foreground">
                              <ImageIcon className="w-4 h-4 text-blue-500" />
                              Imagen de la Sección
                            </Label>
                            <ImageEditor 
                              label={`Imagen de ${activeSectionStyle?.name || 'la sección'}`}
                              url={activeSection.imageUrl || ''}
                              onUpdate={(u) => updateActiveSection({ imageUrl: u })}
                              imageStyle={styleData?.defaultImageStyle || 'realistic'}
                              courseId={landingData?.courseId || ''}
                              channel="landing"
                              courseTitle={landingData?.content?.marketingName || landingData?.marketingName || ''}
                              keywords={activeSection.title || ''}
                              description={activeSection.content || activeSection.body || ''}
                              aiPromptHint={`Estilo visual de la landing: ${styleData?.name || 'Moderno'} (${styleData?.description || 'Diseño corporativo'}). Tipo de sección: ${activeSectionStyle?.name || 'Sección'}. Objetivo de la sección: ${activeSectionStyle?.description || 'Mostrar contenido'}. Instrucción: Crea una imagen altamente profesional que conceptualice este texto, usando este estilo. NO copies el texto literalmente en la imagen.`}
                              styleId={landingData?.styleId || styleData?.id}
                              allowPromptEdit={true}
                              promptValue={activeSection.imagePrompt || ''}
                              onPromptChange={(p) => updateActiveSection({ imagePrompt: p })}
                            />
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* CTA para toda sección (Opcional) */}
                  <div className="space-y-4 pt-4 border-t border-muted">
                    <Label className="font-bold text-foreground">Botón de Compra al final de la sección</Label>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5 col-span-2">
                        <Label className="text-xs text-muted-foreground">Texto del botón (Deja vacío si no quieres botón en esta sección)</Label>
                        <Input 
                          value={activeSection.ctaText || ''}
                          onChange={(e) => updateActiveSection({ ctaText: e.target.value })}
                          placeholder="Ej: Inscribirme Ahora"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </ScrollArea>
        </Card>
      ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground bg-muted rounded-2xl border border-dashed border-border/50">
              Selecciona una sección a la izquierda para editarla
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

