'use client';

import { useState, useMemo, useEffect, Suspense } from 'react';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import { useAuth } from '@/components/auth-context';
import { useFirestore, useCollection, useMemoFirebase, useFirebase } from '@/firebase';
import { collection, query, where, doc, setDoc, serverTimestamp, getDoc, updateDoc, Timestamp, getDocs, addDoc, orderBy } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { 
  Sparkles, 
  ArrowRight, 
  ArrowLeft, 
  Layout, 
  Loader2, 
  Rocket, 
  DollarSign,
  CheckCircle2,
  Target,
  Zap,
  UserCheck,
  CalendarDays,
  UserPlus,
  AlertTriangle,
  Palette,
  UserCog,
  Wand2,
  Globe,
  Link2
} from 'lucide-react';
import { validatePaymentLinkUrl, detectPaymentLinkProvider, hasValidTutorWhatsapp } from '@/domain/commerce/adapters/payment-link-adapter';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { generateLandingV2 } from '@/ai/flows/generate-landing-v2';
import { generateBuyerPersonas } from '@/ai/flows/generate-buyer-personas';
import { extractDocumentText } from '@/ai/flows/extract-document-text-flow';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { LandingStyle, LandingStyleSection, StyleGroup, STYLE_GROUP_LABELS, STYLE_GROUP_COLORS, StyleBrand } from '@/lib/landing-styles';
import { uploadPendingImagesInObject } from '@/lib/upload-base64';
import { SUPPORTED_LANGUAGES, SupportedLanguage } from '@/lib/languages';

const STRATEGIC_SEGMENTS = [
  { id: 'technical', label: 'Perfiles Técnicos (Hard Skills)', desc: 'Enfoque en dominio de herramientas, código, ingeniería o implementación precisa.' },
  { id: 'health', label: 'Área Salud y Bienestar', desc: 'Enfoque en autoridad profesional, evidencia científica y ética del cuidado.' },
  { id: 'corporate', label: 'Sector Corporativo / B2B', desc: 'Enfoque en eficiencia operativa, liderazgo de equipos, ROI y reporte de resultados.' },
  { id: 'entrepreneurs', label: 'Solopreneurs & Freelancers', desc: 'Enfoque en escala de marca personal, optimización del tiempo y libertad operativa.' },
  { id: 'career_pivot', label: 'Reconversión Profesional', desc: 'Enfoque en seguridad ante la automatización y adquisición rápida de nuevas competencias.' },
  { id: 'academic', label: 'Estudiantes / Académicos', desc: 'Enfoque en profundidad teórica, certificaciones y especialización de alto nivel.' }
];

export default function V2LandingBuilderPage() {
  return (
    <Suspense fallback={<div className="h-screen flex items-center justify-center"><Loader2 className="animate-spin text-primary" /></div>}>
      <V2LandingBuilderContent />
    </Suspense>
  );
}

function V2LandingBuilderContent() {
  const { profile, user } = useAuth();
  const db = useFirestore();
  const { storage } = useFirebase();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingPersonas, setIsGeneratingPersonas] = useState(false);
  const [aiPersonas, setAiPersonas] = useState<any[]>([]);
  const [extractedMasterText, setExtractedMasterText] = useState<string | null>(null);
  const [masterFile, setMasterFile] = useState<File | null>(null);

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [isComboMode, setIsComboMode] = useState(false);
  const [courseFilter, setCourseFilter] = useState<'all' | 'course' | 'followup'>('all');
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>(null);
  const [basePrice, setBasePrice] = useState<number>(49900);
  const [anchorPrice, setAnchorPrice] = useState<number>(0);
  const [priceMercadoPago, setPriceMercadoPago] = useState<number>(49900);
  const [priceTransfer, setPriceTransfer] = useState<number>(49900);
  const [priceGetnet, setPriceGetnet] = useState<number>(49900);
  const [priceStripeUSD, setPriceStripeUSD] = useState<number>(35);
  const [pricePaymentLink, setPricePaymentLink] = useState<number>(49900);
  const [paymentLinkUrl, setPaymentLinkUrl] = useState<string>('');
  const [paymentLinkCurrency, setPaymentLinkCurrency] = useState<'ARS' | 'USD'>('ARS');
  const [title, setTitle] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [templateDirectives, setTemplateDirectives] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>('es-AR');
  const [generatedData, setGeneratedData] = useState<any>(null);
  const [colorPaletteName, setColorPaletteName] = useState('');
  const [typographyVariantName, setTypographyVariantName] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<StyleBrand | null>(null);
  
  // Lista de secciones solicitadas a la IA
  const [requestedSections, setRequestedSections] = useState<{id: string; title: string; required: boolean}[]>([]);

  // Campos de Vigencia y Referido
  const [activeFrom, setActiveFrom] = useState('');
  const [activeUntil, setActiveUntil] = useState('');
  const [referidoId, setReferidoId] = useState<string>('');
  const [referidos, setReferidos] = useState<{ id: string; displayName: string; email: string }[]>([]);
  const [allowedPaymentMethods, setAllowedPaymentMethods] = useState<string[]>(['mercadopago', 'transfer']);

  const paymentMethodsQuery = useMemoFirebase(() => {
    if (!profile?.uid) return null;
    return query(collection(db, 'users', profile.uid, 'paymentMethods'));
  }, [db, profile?.uid]);
  const { data: rawPaymentMethods } = useCollection(paymentMethodsQuery);

  const isMercadoPagoActive = !!profile?.profile?.mercadopago?.accessToken || !!profile?.mercadopago?.accessToken || (rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'mercadopago' && pm.isActive !== false));
  const isTransferActive = !!profile?.profile?.bankDetails?.cbu || !!profile?.profile?.bankDetails?.alias || !!profile?.bankDetails?.cbu || !!profile?.bankDetails?.alias || (rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'transfer' && pm.isActive !== false));
  const isGetnetActive = !!(rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'getnet' && pm.isActive !== false));
  const isStripeActive = !!(rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'stripe' && pm.isActive !== false));
  const isPaymentLinkActive = !!(rawPaymentMethods && rawPaymentMethods.some(pm => pm.type === 'payment_link' && pm.isActive !== false));
  const hasTutorWhatsapp = hasValidTutorWhatsapp(profile);

  const cleanUndefined = (obj: any): any => {
    if (Array.isArray(obj)) return obj.map(v => v === undefined ? null : cleanUndefined(v));
    if (obj !== null && typeof obj === 'object') {
      if (typeof obj.toDate === 'function' || obj._methodName === 'serverTimestamp' || obj.isEqual) {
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

  // Cargar referidos
  useEffect(() => {
    if (!db || !profile?.uid) return;
    const loadReferidos = async () => {
      try {
        const snap = await getDocs(collection(db, 'mentorInfluencers', profile.uid, 'referidos'));
        setReferidos(snap.docs.map(d => ({ 
          id: d.id, 
          displayName: d.data().displayName || d.data().email, 
          email: d.data().email 
        })));
      } catch (e) {
        console.warn('[Builder] No se pudieron cargar los referidos:', e);
      }
    };
    loadReferidos();
  }, [db, profile?.uid]);

  const [customBrands, setCustomBrands] = useState<StyleBrand[]>([]);
  
  useEffect(() => {
    if (user?.uid && db) {
      getDoc(doc(db, 'users', user.uid)).then((snap) => {
        if (snap.exists()) {
          const userData = snap.data();
          if (userData.profile?.brands) {
            setCustomBrands(userData.profile.brands);
          } else if (userData.myBrands) { // Fallback por si hay datos viejos
            setCustomBrands(userData.myBrands);
          }
        }
      }).catch(err => console.error("Error al cargar brands del tutor:", err));
    }
  }, [user?.uid, db]);

  const coursesQuery = useMemoFirebase(() => {
    if (!profile?.uid) return null;
    return query(collection(db, 'courses'), where('mentorId', '==', profile.uid));
  }, [db, profile?.uid]);
  const { data: rawCourses } = useCollection(coursesQuery);

  const followupsQuery = useMemoFirebase(() => {
    if (!profile?.uid) return null;
    return query(collection(db, 'followups'), where('mentorId', '==', profile.uid), where('type', '==', 'group'));
  }, [db, profile?.uid]);
  const { data: rawFollowups } = useCollection(followupsQuery);

  const courses = useMemo(() => {
    const combined: any[] = [];
    if (rawCourses) {
      combined.push(...rawCourses
        .filter(c => c.status !== 'rejected')
        .map(c => ({ ...c, productType: 'course' }))
      );
    }
    if (rawFollowups) {
      combined.push(...rawFollowups.map(f => ({ 
        ...f, 
        productType: 'followup',
        title: f.title || f.goal || 'Mentoría grupal',
        description: f.goal || f.description || 'Mentoría grupal',
        tagIds: []
      })));
    }

    combined.push({
      id: 'mentoria_individual_base',
      title: 'Mentoría Individual (1-a-1)',
      description: 'Servicio de mentoría individual personalizada.',
      productType: 'mentoria_individual',
      tagIds: []
    });

    return combined.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }, [rawCourses, rawFollowups]);

  const stylesQuery = useMemoFirebase(() => query(collection(db, 'landingStyles')), [db]);
  const { data: styles } = useCollection<LandingStyle>(stylesQuery);

  const selectedStyle = useMemo(() => styles?.find(s => s.id === selectedStyleId), [styles, selectedStyleId]);

  const styleBrands = useMemo(() => selectedStyle?.brands || [], [selectedStyle]);

  const extraPalettes = useMemo(() => {
    const taken = new Set(styleBrands.map(b => b?.palette?.name).filter(Boolean));
    return (selectedStyle?.colorProposals || []).filter(c => c?.name && !taken.has(c.name));
  }, [selectedStyle, styleBrands]);

  const extraTypography = useMemo(() => {
    const taken = new Set(styleBrands.map(b => b?.typography?.name).filter(Boolean));
    return (selectedStyle?.typography || []).filter(t => t?.name && !taken.has(t.name));
  }, [selectedStyle, styleBrands]);

  const myLandingsQuery = useMemoFirebase(() => {
    if (!profile?.uid) return null;
    return query(collection(db, 'salesPages'), where('mentorId', '==', profile.uid));
  }, [db, profile?.uid]);
  const { data: myLandings } = useCollection(myLandingsQuery);

  const tagsQuery = useMemoFirebase(() => query(collection(db, 'tags')), [db]);
  const { data: rawTags } = useCollection(tagsQuery);

  const selectedCourse = useMemo(() => courses?.find(c => c.id === selectedProductIds[0]), [courses, selectedProductIds]);

  const dynamicProfiles = useMemo(() => {
    if (aiPersonas.length > 0) return aiPersonas;
    
    if (!selectedCourse || !rawTags) return STRATEGIC_SEGMENTS;
    const courseTags = (selectedCourse.tagIds || []).map((tid: string) => {
      const tag = rawTags.find(t => t.id === tid);
      return tag ? { id: tag.id, label: `Especialista en ${tag.name}`, desc: `Perfil enfocado en la maestría de ${tag.name}.` } : null;
    }).filter(Boolean);
    return [...courseTags, ...STRATEGIC_SEGMENTS];
  }, [selectedCourse, rawTags, aiPersonas]);

  const getMasterText = async (course: any) => {
    if (extractedMasterText !== null) return extractedMasterText;
    
    let documentUrl = course.masterFileUrl || course.pdfUrl;

    if (!documentUrl && masterFile) {
      toast({ title: 'Subiendo Documento Maestro...' });
      const masterRef = ref(storage, `followup_guides/${profile?.uid}/${Date.now()}_master_${masterFile.name}`);
      const uploadResult = await uploadBytes(masterRef, masterFile);
      documentUrl = await getDownloadURL(uploadResult.ref);
    }

    if (!documentUrl) return '';
    
    toast({ title: 'Analizando Documento Maestro...', description: 'Extrayendo contenido del syllabus.' });
    const extractRes = await extractDocumentText({
      documentUrl,
      documentName: masterFile?.name || 'master.docx'
    });
    if (extractRes.error) {
      console.warn('[getMasterText] Error en extracción de documento:', extractRes.error);
      toast({ variant: 'destructive', title: 'Aviso de Documento', description: `${extractRes.error}. Se usará la descripción principal.` });
    }
    const text = extractRes.extractedText || '';
    setExtractedMasterText(text);
    return text;
  };

  const handleGeneratePersonas = async () => {
    if (!selectedCourse) return;
    setIsGeneratingPersonas(true);
    try {
      const text = await getMasterText(selectedCourse);
      let finalDescription = selectedCourse.description || '';
      if (text) finalDescription += `\n\n=== CONTENIDO DEL DOCUMENTO MAESTRO / SYLLABUS ===\n${text}`;

      const result = await generateBuyerPersonas({
        courseTitle: selectedCourse.title,
        courseDescription: finalDescription
      });
      setAiPersonas(result.personas);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsGeneratingPersonas(false);
    }
  };

  const handleNextStep = () => {
    setStep(2);
  };

    const handleGenerate = async () => {
    if (!profile?.uid || selectedProductIds.length === 0 || !selectedStyleId) return;
    if (allowedPaymentMethods.includes('payment_link')) {
      if (!isPaymentLinkActive) {
        toast({
          variant: 'destructive',
          title: 'Método no configurado',
          description: 'Debes dar de alta y activar Link de Pago en tus Métodos de Cobro antes de usarlo en una landing.',
        });
        return;
      }
      if (!hasTutorWhatsapp) {
        toast({
          variant: 'destructive',
          title: 'WhatsApp requerido',
          description: 'No puedes habilitar un Link de Pago si no tienes configurado tu número de WhatsApp en tu Perfil.',
        });
        return;
      }
      const linkCheck = validatePaymentLinkUrl(paymentLinkUrl);
      if (!linkCheck.valid) {
        toast({
          variant: 'destructive',
          title: 'Link de pago inválido',
          description: linkCheck.error || 'Ingresa una URL https:// válida para el Link de Pago de esta landing.',
        });
        return;
      }
    }
    setIsGenerating(true);
    try {
                  const isBundle = isComboMode;
      let finalDescription = '';
      let bundleItems: any[] = [];
      let mainCourse: any = null;
      let courseTitleForAi = '';

      if (isBundle) {
        if (selectedProductIds.length < 2) throw new Error('Debes seleccionar al menos 2 landings para armar un Combo.');
        const selectedLandings = myLandings?.filter(l => selectedProductIds.includes(l.id)) || [];
        if (selectedLandings.length === 0) throw new Error('Error interno: No pude encontrar las landings seleccionadas en tu cuenta.');

        finalDescription = `ESTO ES UN COMBO DE ${selectedLandings.length} PRODUCTOS. EL OBJETIVO ES VENDER EL PAQUETE COMPLETO. DEBES MENCIONAR EXPLÍCITAMENTE EL NOMBRE DE CADA PRODUCTO INCLUIDO Y ARMAR UNA COMPARATIVA DE VALOR (VALUE STACKING) PARA DEMOSTRAR LO MUCHO QUE AHORRAN. NO ESCRIBAS UN TEMARIO (SYLLABUS), SÓLO BENEFICIOS Y LA PILA DE VALOR DEL COMBO.\n\n`;

        for (const landing of selectedLandings) {
          bundleItems.push({ 
            salesPageId: landing.id,
            productId: landing.productId || landing.courseId || '', 
            productType: landing.productType || 'course' 
          });

          finalDescription += `=== PRODUCTO INCLUIDO: ${landing.title || 'Producto'} ===\n`;
          if (landing.content?.sections) {
            const copyText = landing.content.sections
              .map((s: any) => `${s.headline || ''} ${s.subheadline || ''} ${s.content || ''}`)
              .join('\n');
            finalDescription += `RESUMEN DE SU LANDING ORIGINAL:\n${copyText.substring(0, 800)}\n\n`;
          }
        }
        courseTitleForAi = title || 'Súper Combo Exclusivo';
      } else {
        const selectedCourses = courses?.filter(c => selectedProductIds.includes(c.id)) || [];
        if (selectedCourses.length === 0) throw new Error('Error: Curso no encontrado. Intenta seleccionarlo de nuevo.');
        mainCourse = selectedCourses[0];
        courseTitleForAi = mainCourse.title;

        // Single product
        finalDescription = mainCourse.description || '';
        const text = await getMasterText(mainCourse);
        if (text) {
          finalDescription += `\n\n=== CONTENIDO DEL DOCUMENTO MAESTRO / SYLLABUS ===\n${text}`;
        }
      }

      toast({ title: 'Generando con Genkit...', description: 'Aplicando estilos y escribiendo copy V2.' });

      // 1. Llamar a Genkit para generar el texto base
      const result = await generateLandingV2({
        courseTitle: courseTitleForAi,
        courseDescription: finalDescription,
        mentorName: profile?.displayName || 'Mentor Experto',
        price: basePrice,
        targetAudience: targetAudience,
        styleId: selectedStyleId,
        directives: templateDirectives + (isBundle ? " [ESTO ES UN COMBO. Haz un pitch de Value Stacking integrando todo esto]" : ""),
        colorPaletteName,
        typographyVariantName,
        requestedSections: requestedSections,
        productType: isBundle ? 'combo' : mainCourse.productType,
        language: language,
      });

      // 2. Consultar módulos reales del curso para inyectar en el syllabus (exclusivo para cursos)
      let realModules: string[] = [];
      if (!isBundle && mainCourse?.productType === 'course') {
        const modulesSnap = await getDocs(query(collection(db, 'courses', mainCourse.id, 'modules'), orderBy('order', 'asc')));
        realModules = modulesSnap.docs.map(d => {
          const data = d.data();
          return `**${data.title}**: ${data.description || 'Sin descripción.'}`;
        });
      }

      // 3. Reemplazar el contenido del temario (syllabus) con los módulos reales (solo para cursos estándar)
      const finalSections = result.sections.map((section: any) => {
        if (section.id.startsWith('syllabus') && !isBundle && mainCourse?.productType === 'course') {
          return {
            ...section,
            bullets: realModules.length > 0 ? realModules : ['(Aún no has agregado módulos a tu curso)']
          };
        }
        return section;
      });

      if (isBundle) {
        finalSections.splice(1, 0, {
          id: 'bundleGrid_' + Date.now(),
          title: '¿Qué incluye este Combo?',
          content: 'Obtén acceso inmediato a todos estos programas de formación con un descuento único.'
        });
      }

      const finalData = {
        ...result,
        sections: finalSections,
        designTokens: {
          ...((result as any).designTokens || {}),
          styleTokens: selectedBrand?.tokens ? { ...selectedBrand.tokens } : (selectedStyle?.tokens ? { ...selectedStyle.tokens } : undefined),
          typography: selectedBrand?.typography || (result as any).designTokens?.typography,
          primary: selectedBrand?.palette?.primary || (result as any).designTokens?.primary,
          secondary: selectedBrand?.palette?.secondary || (result as any).designTokens?.secondary,
          accent: selectedBrand?.palette?.accent || (result as any).designTokens?.accent,
          brandApplied: selectedBrand?.name
        }
      };

      // 4. Armar el payload para guardar directamente en salesPages
      const payload: any = {
        mentorId: profile.uid,
        courseId: isBundle ? 'combo' : mainCourse.id, // Legacy
        productId: isBundle ? 'combo' : mainCourse.id,
        productType: isBundle ? 'combo' : (mainCourse?.productType || 'course'),
        type: 'landing_page',
        styleId: selectedStyleId,
        landingType: basePrice > 0 && allowedPaymentMethods.length > 0 ? (activeUntil ? 'promocion' : 'general') : 'general',
        title: title || result.marketingName || 'Nueva Landing',
        price: basePrice,
        oldPrice: anchorPrice > 0 ? anchorPrice : null,
        priceMercadoPago: isMercadoPagoActive ? priceMercadoPago : null,
        priceTransfer: isTransferActive ? priceTransfer : null,
        priceGetnet: isGetnetActive ? priceGetnet : null,
        priceStripe: isStripeActive ? priceStripeUSD : null,
        pricing: {
          basePriceUSD: priceStripeUSD > 0 ? priceStripeUSD : undefined,
          pricesByGateway: {
            ...(isMercadoPagoActive && allowedPaymentMethods.includes('mercadopago') && priceMercadoPago > 0 ? { mercadopago: { gatewayId: 'mercadopago', amount: priceMercadoPago, currency: 'ARS', isActive: true } } : {}),
            ...(isTransferActive && allowedPaymentMethods.includes('transfer') && priceTransfer > 0 ? { transfer: { gatewayId: 'transfer', amount: priceTransfer, currency: 'ARS', isActive: true } } : {}),
            ...(isGetnetActive && allowedPaymentMethods.includes('getnet') && priceGetnet > 0 ? { getnet: { gatewayId: 'getnet', amount: priceGetnet, currency: 'ARS', isActive: true } } : {}),
            ...(isStripeActive && allowedPaymentMethods.includes('stripe') && priceStripeUSD > 0 ? { stripe: { gatewayId: 'stripe', amount: priceStripeUSD, currency: 'USD', isActive: true } } : {}),
            ...(isPaymentLinkActive && hasTutorWhatsapp && allowedPaymentMethods.includes('payment_link') && paymentLinkUrl.trim() ? {
              payment_link: {
                gatewayId: 'payment_link',
                amount: pricePaymentLink,
                currency: paymentLinkCurrency,
                isActive: true,
                paymentUrl: paymentLinkUrl.trim(),
                providerLabel: detectPaymentLinkProvider(paymentLinkUrl.trim()),
              },
            } : {}),
          }
        },
        allowedPaymentMethods,
        targetAudience,
        language: language,
        activeFrom: activeFrom || null,
        activeUntil: activeUntil || null,
        referidoId: referidoId || null,
        content: finalData, // Estructura atómica inyectada
        createdAt: new Date(),
        updatedAt: new Date(),
        status: 'pendiente',
        isActive: false,
        fallbackLandingId: null
      };

      if (isBundle) {
         payload.bundleItems = bundleItems;
      }

      // 5. Guardar y redirigir
      const safePayload = cleanUndefined(payload);
      const token = await user?.getIdToken();

      if (editId) {
        const res = await fetch('/api/sales-pages', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ pageId: editId, data: safePayload })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Error al actualizar landing page');
        }
        toast({ title: 'Éxito', description: 'Landing page actualizada correctamente.' });
        router.push(`/marketing/landings/v2-edit/${editId}`);
      } else {
        const newPageId = crypto.randomUUID();
        const res = await fetch('/api/sales-pages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ pageId: newPageId, data: safePayload })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (res.status === 400 && errData.code === 'LIMIT_PENDING_REACHED') {
            throw new Error('No es posible crear la landing: se alcanzó el límite máximo de 5 landings pendientes para este curso/producto. Archiva alguna pendiente desde el panel de landings antes de crear una nueva.');
          }
          throw new Error(errData.error || 'Error al crear landing page');
        }
        toast({ title: 'Éxito', description: 'Landing page creada en estado pendiente correctamente.' });
        router.push(`/marketing/landings/v2-edit/${newPageId}`);
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCourseSelect = (id: string) => {
    if (isComboMode) {
      setSelectedProductIds(prev => prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]);
    } else {
      setSelectedProductIds([id]);
    }
    setTitle('');
  };

  const handleStyleSelect = (style: LandingStyle) => {
    setSelectedStyleId(style.id);
    setSelectedBrand(null); // Reset brand when style changes
    setColorPaletteName(style.colorProposals?.[0]?.name || '');
    setTypographyVariantName(style.typography?.[0]?.name || '');
    
    // Inicializar secciones basadas en la configuración por defecto del estilo
    const initialSections = style.availableSections
      .filter((sec: LandingStyleSection) => isComboMode ? !["syllabus", "mentorProfile"].includes(sec.id) : true)
      .filter((sec: LandingStyleSection) => style.defaultVisibility?.[sec.id] || sec.required)
      .map((sec: LandingStyleSection) => ({ id: sec.id, title: sec.name, required: sec.required }));
    setRequestedSections(initialSections);
  };

  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto space-y-10 pb-20">
        <header className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => step > 1 ? setStep(step - 1) : router.back()} className="rounded-full">
            <ArrowLeft className="h-6 w-6" />
          </Button>
          <div>
            <h1 className="text-3xl font-headline font-bold text-primary">Asistente Atómico V2</h1>
            <p className="text-sm text-muted-foreground font-medium">Paso {step} de 2.</p>
          </div>
        </header>

        {step === 1 && (
          <div className="grid md:grid-cols-2 gap-8 animate-in fade-in">
            <Card className="p-8 space-y-8">
              <div className="space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center justify-between">
                  <div className="flex flex-col gap-1">
                      <Label className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground flex items-center justify-between">
                        1. Programa Académico
                      </Label>
                      <label className="flex items-center gap-2 mt-2 cursor-pointer bg-primary/5 px-3 py-2 rounded-lg border border-primary/20 w-max transition-colors hover:bg-primary/10">
                        <input 
                            type="checkbox" 
                            checked={isComboMode}
                            onChange={(e) => {
                              setIsComboMode(e.target.checked);
                              // Limpiar siempre la selección al cambiar de modo porque son colecciones distintas (cursos vs salesPages)
                              setSelectedProductIds([]);
                            }}
                          className="w-4 h-4 accent-primary"
                        />
                        <span className="text-xs font-semibold text-primary">Modo Combo (Múltiples productos)</span>
                      </label>
                    </div>
                  <div className="flex bg-muted p-1 rounded-lg">
                    <button onClick={() => setCourseFilter('all')} className={cn("px-3 py-1 text-[11px] font-bold rounded-md transition-colors", courseFilter === 'all' ? "bg-white shadow-sm text-foreground" : "text-muted-foreground")}>Todos</button>
                    <button onClick={() => setCourseFilter('course')} className={cn("px-3 py-1 text-[11px] font-bold rounded-md transition-colors", courseFilter === 'course' ? "bg-white shadow-sm text-foreground" : "text-muted-foreground")}>Cursos</button>
                    <button onClick={() => setCourseFilter('followup')} className={cn("px-3 py-1 text-[11px] font-bold rounded-md transition-colors", courseFilter === 'followup' ? "bg-white shadow-sm text-foreground" : "text-muted-foreground")}>Mentorías</button>
                  </div>
                </div>
                <ScrollArea className="h-64 rounded-2xl border p-2 bg-muted">
                  <div className="space-y-2">
                    {isComboMode 
                      ? myLandings?.filter(l => l.landingType !== 'embajador' && l.productType !== 'combo').map(l => (
                        <div key={l.id} onClick={() => handleCourseSelect(l.id)} className={cn("p-4 rounded-xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out cursor-pointer font-bold text-sm flex items-center justify-between", selectedProductIds.includes(l.id) ? "bg-primary/5 border-primary shadow-sm text-primary" : "bg-white border-transparent text-foreground hover:border-primary/20")}>
                          <span className="truncate mr-2">{l.title || 'Landing sin título'}</span> <Badge variant="secondary" className="text-[11px] shrink-0">Landing</Badge>
                        </div>
                      ))
                      : courses?.filter(c => courseFilter === 'all' || (courseFilter === 'followup' ? c.productType === 'followup' || c.productType === 'mentoria_individual' : c.productType === courseFilter)).map(c => (
                        <div key={c.id} onClick={() => handleCourseSelect(c.id)} className={cn("p-4 rounded-xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out cursor-pointer font-bold text-sm flex items-center justify-between", selectedProductIds.includes(c.id) ? "bg-primary/5 border-primary shadow-sm text-primary" : "bg-white border-transparent text-foreground hover:border-primary/20")}>
                          <span className="truncate">{c.title}</span>
                        </div>
                      ))}
                  </div>
                </ScrollArea>
                {selectedCourse?.productType === 'mentoria_individual' && (
                  <div className="pt-2 animate-in fade-in slide-in-from-top-2 duration-300">
                    <Label className="text-xs font-bold text-muted-foreground mb-1 block">Documento Maestro (Opcional)</Label>
                    <Input type="file" accept=".docx,.doc,.txt" onChange={(e) => setMasterFile(e.target.files?.[0] || null)} className="text-xs h-9 bg-white" />
                    <p className="text-[11px] text-muted-foreground mt-1">Condiciones: solo Word (.docx) o Texto (.txt) con texto estructurado (no se admiten archivos PDF como Documento Maestro).</p>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <Label className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">2. Estilo Visual Atómico</Label>
                <ScrollArea className="h-64 rounded-2xl border p-2 bg-muted">
                  <div className="space-y-2">
                    {styles?.map(s => (
                      <div key={s.id} onClick={() => handleStyleSelect(s)} className={cn("flex gap-4 p-4 rounded-xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out cursor-pointer", selectedStyleId === s.id ? "bg-white border-accent shadow-sm" : "bg-white border-transparent hover:border-accent/20")}>
                        <div className="w-16 h-16 rounded-lg bg-muted shrink-0 overflow-hidden">
                          {s.thumbnail ? (
                            <img src={s.thumbnail} alt={s.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-border"><Palette /></div>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className={cn("font-bold", selectedStyleId === s.id ? "text-accent" : "text-foreground")}>{s.name}</p>
                            <Badge variant="outline" className={`text-[11px] uppercase font-bold px-1.5 py-0 h-4 ${STYLE_GROUP_COLORS[s.group as StyleGroup] ||''}`}>
                              {STYLE_GROUP_LABELS[s.group as StyleGroup] || s.group}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{s.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
              
              <Button disabled={selectedProductIds.length === 0 || !selectedStyleId} onClick={handleNextStep} className="w-full h-14 rounded-2xl font-bold">Continuar al Enfoque <ArrowRight className="ml-2 h-5 w-5" /></Button>
            </Card>
            
            <div className="bg-muted rounded-lg border border-dashed flex flex-col items-center justify-center p-4 md:p-6 lg:p-12 text-center relative overflow-hidden">
              {selectedStyleId ? (
                  <div className="max-w-sm w-full space-y-6 z-10">
                    <div className="w-24 h-24 mx-auto bg-white rounded-xl p-2 border-4 border-muted overflow-hidden relative">
                      {selectedStyle?.thumbnail ? (
                        <img src={selectedStyle.thumbnail} alt={selectedStyle.name} className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-border"><Layout className="h-10 w-10" /></div>
                      )}
                    </div>
                    <div>
                      <Badge className="mb-3 bg-accent text-white">{selectedStyle?.name}</Badge>
                      <h3 className="text-2xl font-black text-foreground mb-3">ADN del Estilo</h3>
                      <p className="text-sm text-muted-foreground font-medium leading-relaxed">
                        {selectedStyle?.description || 'Estilo enfocado en alta conversión, guiando al usuario desde el problema hasta la solución.'}
                      </p>
                    </div>

                    <div className="bg-primary/5 p-4 rounded-2xl text-left border border-primary/10">
                      <p className="text-[11px] font-black uppercase text-primary mb-1">Cerebro de la IA para este estilo</p>
                      <p className="text-xs text-foreground font-medium">
                        {selectedStyle?.aiWriterPersona || 'Tono directo, persuasivo y enfocado en la conversión.'}
                      </p>
                    </div>
                    
                    {/* Brand Selector */}
                    {selectedStyle?.brands && selectedStyle.brands.length > 0 && (
                      <div className="space-y-3 pt-3 border-t border-border">
                        <p className="text-[11px] font-black uppercase text-muted-foreground">Brand Visual</p>
                        <p className="text-xs text-muted-foreground">Elige el pack completo (tokens + tipografía + paleta)</p>
                        <div className="grid gap-2">
                          {selectedStyle.brands.map((brand: StyleBrand, i: number) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setSelectedBrand(brand)}
                              className={cn(
                                "flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out",
                                selectedBrand?.name === brand.name ? "border-primary bg-primary/5 shadow-sm" : "border-muted bg-white hover:border-primary/20"
                              )}
                            >
                              <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: brand?.palette?.primary || '#3B2D86' }}>
                                <Palette className="h-5 w-5 text-white" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className={cn("font-bold text-sm", selectedBrand?.name === brand?.name ? "text-primary" : "text-foreground")}>{brand?.name}</p>
                                <p className="text-[11px] text-muted-foreground truncate">{brand?.description}</p>
                                <div className="flex gap-1 mt-1 text-[11px]">
                                  <span className="w-5 h-5 rounded-full border" style={{ backgroundColor: brand?.palette?.primary || '#3B2D86' }} title="Primary" />
                                  <span className="w-5 h-5 rounded-full border" style={{ backgroundColor: brand?.palette?.secondary || '#F1F5F9' }} title="Secondary" />
                                  <span className="w-5 h-5 rounded-full border" style={{ backgroundColor: brand?.palette?.accent || '#ec4899' }} title="Accent" />
                                </div>
                              </div>
                              <Badge variant={selectedBrand?.name === brand?.name ? "default" : "outline"} className="text-[11px] font-bold">
                                {selectedBrand?.name === brand?.name ? 'Activo' : 'Aplicar'}
                              </Badge>
                            </button>
                          ))}
                          
                          {customBrands.length > 0 && (
                            <div className="mt-4 pt-4 border-t border-border">
                              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary mb-3">Tus Brands Personalizados</p>
                              <div className="grid gap-2">
                                {customBrands.map((brand: StyleBrand, i: number) => (
                                  <button
                                    key={`custom-${i}`}
                                    type="button"
                                    onClick={() => setSelectedBrand(brand)}
                                    className={cn(
                                      "flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out",
                                      selectedBrand?.name === brand?.name ? "border-primary bg-primary/5 shadow-sm" : "border-muted bg-white hover:border-primary/20"
                                    )}
                                  >
                                    <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: brand?.palette?.primary || '#3B2D86' }}>
                                      <Palette className="h-5 w-5 text-white" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <p className={cn("font-bold text-sm", selectedBrand?.name === brand?.name ? "text-primary" : "text-foreground")}>{brand?.name}</p>
                                      <p className="text-[11px] text-muted-foreground truncate">{brand?.description || 'Brand propio del tutor'}</p>
                                      <div className="flex gap-1 mt-1 text-[11px]">
                                        <span className="w-5 h-5 rounded-full border" style={{ backgroundColor: brand?.palette?.primary || '#3B2D86' }} title="Primary" />
                                        <span className="w-5 h-5 rounded-full border" style={{ backgroundColor: brand?.palette?.secondary || '#F1F5F9' }} title="Secondary" />
                                        <span className="w-5 h-5 rounded-full border" style={{ backgroundColor: brand?.palette?.accent || '#ec4899' }} title="Accent" />
                                      </div>
                                    </div>
                                    <Badge variant={selectedBrand?.name === brand?.name ? "default" : "outline"} className="text-[11px] font-bold">
                                      {selectedBrand?.name === brand?.name ? 'Activo' : 'Aplicar'}
                                    </Badge>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                        {selectedBrand && (
                          <div className="p-3 bg-primary/5 rounded-xl border border-primary/10">
                            <p className="text-[11px] font-bold uppercase text-primary mb-1">Brand Activo: {selectedBrand.name}</p>
                            <p className="text-[11px] text-muted-foreground">Tokens: {selectedBrand.tokens?.themeMode || 'light'} · {selectedBrand.tokens?.componentRadius || '0.75rem'} · {selectedBrand.typography?.name || 'Estándar'} · Paleta: {selectedBrand.palette?.name || 'Personalizada'}</p>
                          </div>
                        )}
                      </div>
                    )}
                    
                    <div className="pt-4 border-t border-border">
                      <Button variant="outline" className="w-full rounded-2xl font-bold border-2" onClick={() => window.open(`/preview-style/${selectedStyleId}`, '_blank')}>
                        <Layout className="mr-2 h-4 w-4" /> Ver Demo del Diseño
                      </Button>
                    </div>
                  </div>
                ) : (
                <div className="max-w-xs space-y-4">
                  <div className="w-20 h-20 bg-primary/10 rounded-xl flex items-center justify-center mx-auto text-primary"><Rocket className="h-10 w-10" /></div>
                  <h3 className="text-2xl font-black text-foreground">Motor Atómico V2</h3>
                  <p className="text-sm text-muted-foreground font-medium">Selecciona un Estilo Visual a la izquierda para ver su ADN estratégico y previsualizar su diseño.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <Card className="rounded-lg bg-white overflow-hidden max-w-4xl mx-auto animate-in slide-in-from-right-8">
            <CardHeader className="bg-primary/5 p-10">
              <CardTitle className="text-2xl font-bold">Configuración Estratégica (Paso 2)</CardTitle>
              <CardDescription>Define la estrategia para guiar la pluma del Copywriter AI.</CardDescription>
            </CardHeader>
            <CardContent className="p-10">
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <Label className="text-[11px] font-black uppercase text-muted-foreground">Título de la Página</Label>
                  <Input value={title} onChange={e => setTitle(e.target.value)} className="bg-secondary/10 px-6 font-bold"  size="xl" />
                </div>
                
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <Label className="text-[11px] font-black uppercase text-accent">Precio Base (Referencia para Copy AI)</Label>
                  </div>
                  <div className="relative">
                    <DollarSign className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-accent" />
                    <Input 
                      type="number" 
                      value={basePrice} 
                      onChange={e => {
                        const val = Number(e.target.value);
                        setBasePrice(val);
                        // Sincronizar automáticamente si el usuario no los había modificado
                        if (priceMercadoPago === basePrice) setPriceMercadoPago(val);
                        if (priceTransfer === basePrice) setPriceTransfer(val);
                      }} 
                      className="bg-accent/5 border-none pl-12 font-black text-xl text-accent" 
                     size="xl" />
                  </div>
                  <div className="relative">
                    <DollarSign className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-accent/40" />
                    <Input 
                      type="number" 
                      value={anchorPrice || ''} 
                      placeholder="Precio anterior (tachado) — vacío = automático (precio × 2.94)"
                      onChange={e => setAnchorPrice(e.target.value === '' ? 0 : Number(e.target.value))} 
                      className="bg-accent/5 border-none pl-12 font-semibold text-muted-foreground" 
                     size="xl" />
                  </div>
                  <p className="text-[11px] text-muted-foreground font-medium">Este precio se usará para redactar los textos. Abajo puedes desglosar el precio real por método de pago.</p>
                </div>
              </div>

              {/* MEDIOS DE PAGO PERMITIDOS Y PRECIOS ESPECÍFICOS */}
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <Label className="text-[11px] font-black uppercase text-muted-foreground">Medios de Pago y Precios Finales</Label>
                  <Badge variant="outline" className="text-[11px] font-bold text-accent border-accent/20 h-5 px-2">Checkout</Badge>
                </div>
                
                <div className="grid md:grid-cols-2 gap-4">
                  {isMercadoPagoActive && (
                    <div className={cn("p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out", allowedPaymentMethods.includes('mercadopago') ? 'bg-primary/10 border-primary shadow-sm' : 'bg-white border-border')}>
                      <div className="flex items-center gap-3 mb-4">
                        <button
                          onClick={() => setAllowedPaymentMethods(prev => prev.includes('mercadopago') ? prev.filter(m => m !== 'mercadopago') : [...prev, 'mercadopago'])}
                          className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 transition-colors", allowedPaymentMethods.includes('mercadopago') ? 'bg-primary text-white hover:bg-primary' : 'bg-muted text-muted-foreground hover:bg-border')}
                        >
                          💳
                        </button>
                        <div>
                          <p className={cn("font-black text-sm", allowedPaymentMethods.includes('mercadopago') ? 'text-foreground' : 'text-muted-foreground')}>Mercado Pago</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">Tarjetas, saldo, cuotas.</p>
                        </div>
                      </div>
                      
                      {allowedPaymentMethods.includes('mercadopago') && (
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold text-primary uppercase">Precio Cobro MP</Label>
                          <div className="relative">
                            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                            <Input 
                              type="number" 
                              value={priceMercadoPago} 
                              onChange={e => setPriceMercadoPago(Number(e.target.value))} 
                              className="h-10 rounded-xl bg-white border-primary/20 pl-9 font-bold text-foreground focus-visible:ring-primary" 
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isTransferActive && (
                    <div className={cn("p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out", allowedPaymentMethods.includes('transfer') ? 'bg-primary/10 border-primary shadow-sm' : 'bg-white border-border')}>
                      <div className="flex items-center gap-3 mb-4">
                        <button
                          onClick={() => setAllowedPaymentMethods(prev => prev.includes('transfer') ? prev.filter(m => m !== 'transfer') : [...prev, 'transfer'])}
                          className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 transition-colors", allowedPaymentMethods.includes('transfer') ? 'bg-primary text-white hover:bg-primary' : 'bg-muted text-muted-foreground hover:bg-border')}
                        >
                          🏦
                        </button>
                        <div>
                          <p className={cn("font-black text-sm", allowedPaymentMethods.includes('transfer') ? 'text-foreground' : 'text-muted-foreground')}>Transferencia</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">Aprobación manual</p>
                        </div>
                      </div>

                      {allowedPaymentMethods.includes('transfer') && (
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold text-primary uppercase">Precio Transferencia</Label>
                          <div className="relative">
                            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                            <Input 
                              type="number" 
                              value={priceTransfer} 
                              onChange={e => setPriceTransfer(Number(e.target.value))} 
                              className="h-10 rounded-xl bg-white border-primary/20 pl-9 font-bold text-foreground focus-visible:ring-primary" 
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isGetnetActive && (
                    <div className={cn("p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out", allowedPaymentMethods.includes('getnet') ? 'bg-primary/10 border-primary shadow-sm' : 'bg-white border-border')}>
                      <div className="flex items-center gap-3 mb-4">
                        <button
                          onClick={() => setAllowedPaymentMethods(prev => prev.includes('getnet') ? prev.filter(m => m !== 'getnet') : [...prev, 'getnet'])}
                          className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 transition-colors", allowedPaymentMethods.includes('getnet') ? 'bg-primary text-white hover:bg-primary' : 'bg-muted text-muted-foreground hover:bg-border')}
                        >
                          🏦
                        </button>
                        <div>
                          <p className={cn("font-black text-sm", allowedPaymentMethods.includes('getnet') ? 'text-foreground' : 'text-muted-foreground')}>Getnet Santander</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">Tarjetas bancarias (ARS)</p>
                        </div>
                      </div>

                      {allowedPaymentMethods.includes('getnet') && (
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold text-primary uppercase">Precio Getnet</Label>
                          <div className="relative">
                            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                            <Input 
                              type="number" 
                              value={priceGetnet} 
                              onChange={e => setPriceGetnet(Number(e.target.value))} 
                              className="h-10 rounded-xl bg-white border-primary/20 pl-9 font-bold text-foreground focus-visible:ring-primary" 
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isStripeActive && (
                    <div className={cn("p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out", allowedPaymentMethods.includes('stripe') ? 'bg-primary/10 border-primary shadow-sm' : 'bg-white border-border')}>
                      <div className="flex items-center gap-3 mb-4">
                        <button
                          onClick={() => setAllowedPaymentMethods(prev => prev.includes('stripe') ? prev.filter(m => m !== 'stripe') : [...prev, 'stripe'])}
                          className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 transition-colors", allowedPaymentMethods.includes('stripe') ? 'bg-primary text-white hover:bg-primary' : 'bg-muted text-muted-foreground hover:bg-border')}
                        >
                          🌐
                        </button>
                        <div>
                          <p className={cn("font-black text-sm", allowedPaymentMethods.includes('stripe') ? 'text-foreground' : 'text-muted-foreground')}>Stripe Internacional</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">Alumnos en el exterior (USD)</p>
                        </div>
                      </div>

                      {allowedPaymentMethods.includes('stripe') && (
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold text-primary uppercase">Precio Internacional (USD $)</Label>
                          <div className="relative">
                            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                            <Input 
                              type="number" 
                              value={priceStripeUSD} 
                              onChange={e => setPriceStripeUSD(Number(e.target.value))} 
                              className="h-10 rounded-xl bg-white border-primary/20 pl-9 font-bold text-foreground focus-visible:ring-primary" 
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isPaymentLinkActive && (
                    <div className={cn("p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out sm:col-span-2", allowedPaymentMethods.includes('payment_link') ? 'bg-primary/10 border-primary shadow-sm' : 'bg-white border-border')}>
                      <div className="flex items-center gap-3 mb-4">
                        <button
                          type="button"
                          disabled={!hasTutorWhatsapp}
                          onClick={() => {
                            if (!hasTutorWhatsapp) return;
                            setAllowedPaymentMethods(prev => prev.includes('payment_link') ? prev.filter(m => m !== 'payment_link') : [...prev, 'payment_link']);
                          }}
                          className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors", !hasTutorWhatsapp ? 'bg-muted text-muted-foreground opacity-50 cursor-not-allowed' : allowedPaymentMethods.includes('payment_link') ? 'bg-primary text-white hover:bg-primary' : 'bg-muted text-muted-foreground hover:bg-border')}
                        >
                          <Link2 className="h-5 w-5" />
                        </button>
                        <div>
                          <p className={cn("font-black text-sm", allowedPaymentMethods.includes('payment_link') ? 'text-foreground' : 'text-muted-foreground')}>Link de Pago Externo</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {hasTutorWhatsapp
                              ? 'Getnet Link & Pay, Nave, Ualá Bis, MP Link (URL propia de esta landing)'
                              : 'Requiere configurar tu número de WhatsApp en tu Perfil antes de habilitarlo'}
                          </p>
                        </div>
                      </div>

                      {allowedPaymentMethods.includes('payment_link') && (
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <Label className="text-[11px] font-bold text-primary uppercase">URL del Link de Pago (HTTPS)</Label>
                              {paymentLinkUrl.trim() && validatePaymentLinkUrl(paymentLinkUrl).valid && (
                                <span className="text-[11px] font-bold text-success">
                                  Detectado: {detectPaymentLinkProvider(paymentLinkUrl.trim())}
                                </span>
                              )}
                            </div>
                            <Input
                              type="url"
                              value={paymentLinkUrl}
                              onChange={e => setPaymentLinkUrl(e.target.value)}
                              placeholder="https://www.globalgetnet.com/get-link-and-pay/..."
                              className="h-10 rounded-xl bg-white border-primary/20 font-mono text-xs text-foreground"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-primary uppercase">Precio Link de Pago</Label>
                              <div className="relative">
                                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                                <Input
                                  type="number"
                                  value={pricePaymentLink}
                                  onChange={e => setPricePaymentLink(Number(e.target.value))}
                                  className="h-10 rounded-xl bg-white border-primary/20 pl-9 font-bold text-foreground"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-primary uppercase">Moneda</Label>
                              <select
                                value={paymentLinkCurrency}
                                onChange={e => setPaymentLinkCurrency(e.target.value as 'ARS' | 'USD')}
                                className="w-full h-10 rounded-xl bg-white border border-primary/20 px-3 text-xs font-bold text-foreground"
                              >
                                <option value="ARS">ARS (Argentina)</option>
                                <option value="USD">USD (Internacional)</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
                {(!isMercadoPagoActive && !isTransferActive && !isGetnetActive && !isStripeActive && !isPaymentLinkActive) && (
                  <p className="text-xs text-danger font-bold mt-2 flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> No tienes métodos de cobro configurados. Configúralos en tu Perfil de Mentor.
                  </p>
                )}
                {allowedPaymentMethods.length === 0 && (
                  <p className="text-xs text-danger font-bold mt-2 flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> Debes seleccionar al menos un medio de pago (si el precio es mayor a 0).
                  </p>
                )}

              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-black uppercase text-muted-foreground">Segmentación Estratégica (Buyer Persona)</Label>
                    <p className="text-xs text-muted-foreground">Describe a quién va dirigida esta landing, o elige un perfil.</p>
                  </div>
                  <Button onClick={handleGeneratePersonas} disabled={isGeneratingPersonas} variant="outline" size="sm" className="h-9 rounded-xl font-bold bg-primary/5 border-primary/20 text-primary hover:bg-primary/10">
                    {isGeneratingPersonas ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Wand2 className="h-4 w-4 mr-2" />}
                    Personas con IA
                  </Button>
                </div>
                
                <Textarea value={targetAudience} onChange={e => setTargetAudience(e.target.value)} placeholder="Ej: Médicos interesados en optimizar su consulta..." className="min-h-[80px] bg-secondary/10 border-none p-4 text-sm font-medium" />
                
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {dynamicProfiles.map((seg: any) => {
                    const isSelected = targetAudience.includes(seg.label);
                    
                    const handleToggle = () => {
                      if (isSelected) {
                        setTargetAudience(prev => prev.replace(new RegExp(`\\n?-? ?${seg.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: [^\\n]+`), '').trim());
                      } else {
                        setTargetAudience(prev => {
                          const p = prev.trim();
                          return p ? `${p}\n- ${seg.label}: ${seg.desc}` : `- ${seg.label}: ${seg.desc}`;
                        });
                      }
                    };

                    return (
                      <button 
                        key={seg.id} 
                        onClick={handleToggle} 
                        className={cn(
                          "relative p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out text-left group overflow-hidden", 
                          isSelected ? "border-primary bg-primary/5 shadow-sm" : "border-muted bg-white hover:border-primary/20 hover:bg-muted"
                        )}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <p className={cn("font-bold text-xs pr-6", isSelected ? "text-primary" : "text-foreground group-hover:text-primary")}>{seg.label}</p>
                          {isSelected && <CheckCircle2 className="h-4 w-4 text-primary absolute top-4 right-4" />}
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-3 pr-4">{seg.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* IDIOMA Y MODISMO DE COPY */}
              <div className="space-y-4 pt-4 border-t border-muted">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Globe className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                      <Label className="text-[11px] font-black uppercase text-foreground tracking-wider block">Idioma y Modismo del Contenido</Label>
                      <p className="text-[11px] text-muted-foreground">La IA redactará los títulos, beneficios y llamados a la acción adaptados a este dialecto.</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[11px] font-bold text-primary border-primary/20 h-5 px-2">Dialecto AI</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const isSelected = language === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => setLanguage(lang.code)}
                        className={cn(
                          "p-3.5 rounded-xl border-2 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out relative overflow-hidden",
                          isSelected
                            ? "border-primary bg-primary/5 shadow-sm"
                            : "border-border bg-white hover:border-primary/20 hover:bg-muted/30"
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[11px] font-black px-1.5 py-0.5 rounded bg-muted text-foreground border border-border">
                            {lang.badge}
                          </span>
                          {isSelected && <CheckCircle2 className="h-4 w-4 text-primary" />}
                        </div>
                        <p className={cn("text-xs font-bold leading-snug", isSelected ? "text-primary" : "text-foreground")}>
                          {lang.label}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">
                          {lang.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <Label className="text-[11px] font-black uppercase text-muted-foreground">Directivas Extras de Copy (Opcional)</Label>
                  <Badge variant="outline" className="text-[11px] font-bold text-primary border-primary/20 h-5 px-2">Cerebro de Marketing</Badge>
                </div>
                <Textarea value={templateDirectives} onChange={e => setTemplateDirectives(e.target.value)} placeholder="Ej: Usa un tono muy técnico, enfócate en el ROI..." size="lg" className="bg-secondary/10 border-none p-6 text-sm font-medium" />
              </div>

              {/* ─── VIGENCIA DE LA LANDING ─── */}
              <div className="space-y-4 pt-6 border-t border-muted animate-in fade-in slide-in-from-top-4">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
                    <CalendarDays className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <Label className="text-[11px] font-black uppercase text-primary tracking-[0.08em] block">Vigencia de la Promoción (Opcional)</Label>
                    <p className="text-[11px] text-muted-foreground font-medium">La landing se bloqueará automáticamente fuera de este rango.</p>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[11px] font-black uppercase text-muted-foreground">Inicio (Desde)</Label>
                    <Input
                      type="datetime-local"
                      value={activeFrom}
                      onChange={e => setActiveFrom(e.target.value)}
                      className="bg-primary/10/50 border-none px-6 font-bold text-foreground"
                     size="xl" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[11px] font-black uppercase text-muted-foreground">Fin (Hasta)</Label>
                    <Input
                      type="datetime-local"
                      value={activeUntil}
                      onChange={e => setActiveUntil(e.target.value)}
                      className="bg-danger/10/50 border-none px-6 font-bold text-foreground"
                     size="xl" />
                  </div>
                </div>
              </div>

              {/* ─── ASIGNACIÓN DE REFERIDO ─── */}
              <div className="space-y-4 pt-6 border-t border-muted">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-9 h-9 rounded-xl bg-success/10 flex items-center justify-center">
                    <UserPlus className="h-5 w-5 text-success" />
                  </div>
                  <div>
                    <Label className="text-[11px] font-black uppercase text-success tracking-[0.08em] block">Asignar a un Referido (Embajador)</Label>
                    <p className="text-[11px] text-muted-foreground font-medium">Opcional. Todos los leads de esta landing se atribuirán a este referido.</p>
                  </div>
                </div>

                {referidos.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-muted border border-dashed border-border text-center">
                    <p className="text-xs text-muted-foreground font-medium">No hay usuarios con rol <span className="font-black text-muted-foreground">'referido'</span> en el sistema aún.</p>
                    <p className="text-[11px] text-muted-foreground mt-1">Puedes asignar el rol 'referido' a cualquier usuario desde el panel de administración.</p>
                  </div>
                ) : (
                  <div className="grid gap-2 max-h-48 overflow-y-auto pr-1">
                    {/* Opción sin referido */}
                    <button
                      onClick={() => setReferidoId('')}
                      className={cn(
                        'flex items-center gap-3 p-3 rounded-xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out text-left',
                        !referidoId ? 'bg-muted border-muted-foreground' : 'bg-white border-muted hover:border-border'
                      )}
                    >
                      <div className="w-8 h-8 rounded-lg bg-border flex items-center justify-center text-muted-foreground text-xs font-black">—</div>
                      <span className="text-xs font-bold text-muted-foreground">Sin referido (landing general)</span>
                    </button>
                    {referidos.map(r => (
                      <button
                        key={r.id}
                        onClick={() => setReferidoId(r.id)}
                        className={cn(
                          'flex items-center gap-3 p-3 rounded-xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out text-left',
                          referidoId === r.id ? 'bg-success/10 border-success shadow-sm' : 'bg-white border-muted hover:border-success/20'
                        )}
                      >
                        <div className="w-8 h-8 rounded-lg bg-success/15 flex items-center justify-center text-success text-xs font-black">
                          {(r.displayName || r.email).charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-foreground truncate">{r.displayName}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{r.email}</p>
                        </div>
                        {referidoId === r.id && <CheckCircle2 className="h-4 w-4 text-success ml-auto shrink-0" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* ─── ESTRUCTURA DE LA LANDING ─── */}
              <div className="space-y-6 pt-6 border-t border-muted">
                <div className="space-y-1">
                  <Label className="text-[11px] font-black uppercase text-muted-foreground">Estructura de la Landing (Secciones)</Label>
                  <p className="text-xs text-muted-foreground">Configura los bloques que quieres que la IA escriba. Lo que no actives aquí, no será generado.</p>
                </div>
                
                <div className="grid gap-3">
                  {selectedStyle?.availableSections.filter((sec: LandingStyleSection) => isComboMode ? !["syllabus", "mentorProfile"].includes(sec.id) : true).map((sec: LandingStyleSection) => {
                    const instances = requestedSections.filter((rs: any) => rs.id === sec.id);
                    const isActive = instances.length > 0;
                    
                    return (
                      <div key={sec.id} className={cn("flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border-2 transition-[color,background-color,border-color,transform] duration-150 ease-out gap-4", isActive ? "border-primary/30 bg-white shadow-sm" : "border-muted bg-muted/50")}>
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <p className={cn("font-bold text-sm", isActive ? "text-foreground" : "text-muted-foreground")}>{sec.name}</p>
                            {sec.required && <Badge variant="secondary" className="text-[11px] uppercase tracking-[0.08em] bg-warn/15 text-warn">Obligatoria</Badge>}
                            {sec.isRepeatable && <Badge variant="outline" className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Multi-Instancia</Badge>}
                            {(sec.contentType === 'mixed' || sec.contentType === 'image') && <Badge variant="outline" className="text-[11px] uppercase tracking-[0.08em] text-blue-600 bg-blue-50 border-blue-200">Genera Imagen</Badge>}
                            {sec.contentType === 'text' && <Badge variant="outline" className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Solo Texto</Badge>}
                          </div>
                          <p className="text-[11px] text-muted-foreground leading-relaxed mt-1">{sec.description}</p>
                        </div>
                        
                        <div className="flex items-center gap-3 shrink-0">
                          {sec.isRepeatable && isActive && (
                            <div className="flex items-center gap-2 mr-4 bg-muted p-1 rounded-lg">
                              <button 
                                onClick={() => {
                                  // Remove one instance
                                  const index = requestedSections.findLastIndex(rs => rs.id === sec.id);
                                  if (index !== -1 && instances.length > 1) {
                                    const newReqs = [...requestedSections];
                                    newReqs.splice(index, 1);
                                    setRequestedSections(newReqs);
                                  }
                                }}
                                disabled={instances.length <= 1}
                                className="w-6 h-6 flex items-center justify-center rounded bg-white text-muted-foreground disabled:opacity-50 shadow-sm"
                              >-</button>
                              <span className="text-xs font-bold text-foreground w-4 text-center">{instances.length}</span>
                              <button 
                                onClick={() => setRequestedSections([...requestedSections, { id: sec.id, title: sec.name, required: sec.required }])}
                                className="w-6 h-6 flex items-center justify-center rounded bg-white text-muted-foreground shadow-sm"
                              >+</button>
                            </div>
                          )}
                          
                          <button
                            onClick={() => {
                              if (sec.required) return;
                              if (isActive) {
                                setRequestedSections(requestedSections.filter(rs => rs.id !== sec.id));
                              } else {
                                setRequestedSections([...requestedSections, { id: sec.id, title: sec.name, required: sec.required }]);
                              }
                            }}
                            className={cn(
                              "w-12 h-6 rounded-full transition-colors relative flex items-center px-1",
                              isActive ? (sec.required ? "bg-primary/50 cursor-not-allowed" : "bg-primary") : "bg-border",
                            )}
                          >
                            <div className={cn("w-4 h-4 rounded-full bg-white transition-transform", isActive ? "translate-x-6" : "translate-x-0")} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              <div className="pt-6">
                <Button onClick={handleGenerate} disabled={isGenerating || !targetAudience || (basePrice > 0 && allowedPaymentMethods.length === 0)} className="w-full h-24 rounded-lg font-bold text-2xl bg-foreground group transition-[color,background-color,border-color,transform] duration-150 ease-out">
                {isGenerating ? <Loader2 className="animate-spin mr-3 h-10 w-10" /> : <Wand2 className="mr-3 h-10 w-10 text-accent transition-transform" />}
                {isGenerating ? "Generando y Guardando..." : "Autogenerar Landing y Guardar"}
              </Button>
              </div>
            </CardContent>
          </Card>
        )}

      </div>
    </DashboardLayout>
  );
}
