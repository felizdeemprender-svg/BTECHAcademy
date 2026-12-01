'use client';


import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import { useAuth } from '@/components/auth-context';
import { 
  Zap, 
  Rocket, 
  ShieldCheck, 
  Users, 
  Sparkles, 
  ArrowRight,
  Loader2,
  Mail,
  User,
  CreditCard,
  QrCode,
  AlertCircle,
  Calendar,
  Check,
  Package,
  Layers,
  ArrowUpRight,
  BadgePercent,
  Clock,
  Info,
  Palette,
  Globe,
  Receipt,
  ChevronRight,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  BookOpen
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useFirestore } from '@/firebase';
import { collection, query, where, getCountFromServer, getDocs, orderBy } from 'firebase/firestore';
import { differenceInDays, format } from 'date-fns';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isCompanyTutorProfile } from '@/domain/company';
import { CorporateRestrictionNotice } from '@/components/company/corporate-restriction-notice';
import { BillingCycleFinancialReport } from '@/components/finance/billing-cycle-financial-report';
import type { TutorFinancialStatement } from '@/domain/commerce/use-cases/build-tutor-financial-statement';
export default function MyPlanPage() {
  return (
    <Suspense fallback={
      <div className="flex h-screen items-center justify-center bg-[#f8fafc]">
        <Loader2 className="h-10 w-10 animate-spin text-accent/20" />
      </div>
    }>
      <PlanContentInner />
    </Suspense>
  );
}

function PlanContentInner() {
  const { user, profile } = useAuth();
  const db = useFirestore();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab') || 'capacidad';
  const [activeTab, setActiveTab] = useState(requestedTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setActiveTab(t);
  }, [searchParams]);
  
  const [plans, setPlans] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Stats
  const [courseCount, setCourseCount] = useState(0);
  const [studentCount, setStudentCount] = useState(0);

  // Audiencia de Planes
  const isEmpresaUser = profile?.roles?.includes('empresa') || profile?.companyRole === 'owner';
  const [planAudienceTab, setPlanAudienceTab] = useState<'tutor' | 'enterprise'>('tutor');

  useEffect(() => {
    if (isEmpresaUser) {
      setPlanAudienceTab('enterprise');
    }
  }, [isEmpresaUser]);
  
  // Checkout State
  const [showCheckout, setShowCheckout] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutData, setCheckoutData] = useState({
    firstName: '',
    lastName: '',
    email: ''
  });

  // Facturación History States
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [selectedCycle, setSelectedCycle] = useState<any | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loadingLiveDetails, setLoadingLiveDetails] = useState(false);
  const [liveEnrollments, setLiveEnrollments] = useState<any[]>([]);
  const [liveCoursesMap, setLiveCoursesMap] = useState<Record<string, string>>({});
  
  // Financial Statement Report States
  const [statement, setStatement] = useState<TutorFinancialStatement | null>(null);
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [selectedStatementCycleId, setSelectedStatementCycleId] = useState<string>('current');

  const cyclesList = useMemo(() => {
    const list: any[] = [];
    const billing = profile?.billingCycle;

    // Ciclo actual (por defecto: mes corriente en curso)
    const now = new Date();
    let cStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    let cEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    if (billing?.currentCycleStart && billing?.currentCycleEnd) {
      let bStart: Date;
      let bEnd: Date;
      if (billing.currentCycleStart.toDate) bStart = billing.currentCycleStart.toDate();
      else if (billing.currentCycleStart.seconds) bStart = new Date(billing.currentCycleStart.seconds * 1000);
      else bStart = new Date(billing.currentCycleStart);

      if (billing.currentCycleEnd.toDate) bEnd = billing.currentCycleEnd.toDate();
      else if (billing.currentCycleEnd.seconds) bEnd = new Date(billing.currentCycleEnd.seconds * 1000);
      else bEnd = new Date(billing.currentCycleEnd);

      // Si el ciclo almacenado en base de datos sigue vigente para el mes corriente
      if (bEnd.getTime() >= cStart.getTime()) {
        cStart = bStart;
        cEnd = bEnd;
      } else {
        // El ciclo almacenado ya expiró en meses anteriores; se archiva en la lista histórica
        list.push({
          id: `past-cycle-${bStart.toISOString()}`,
          label: `Ciclo Cerrado (${format(bStart, 'dd/MM/yy')} al ${format(bEnd, 'dd/MM/yy')})`,
          from: bStart.toISOString(),
          to: bEnd.toISOString(),
        });
      }
    }

    list.unshift({
      id: 'current',
      label: `Ciclo en Curso (${format(cStart, 'dd/MM/yy')} al ${format(cEnd, 'dd/MM/yy')})`,
      from: cStart.toISOString(),
      to: cEnd.toISOString(),
      isCurrent: true,
    });

    // Invoices archivadas
    for (const inv of invoices) {
      if (inv.cycleStart && inv.cycleEnd) {
        const s = inv.cycleStart.toDate ? inv.cycleStart.toDate() : new Date(inv.cycleStart.seconds ? inv.cycleStart.seconds * 1000 : inv.cycleStart);
        const e = inv.cycleEnd.toDate ? inv.cycleEnd.toDate() : new Date(inv.cycleEnd.seconds ? inv.cycleEnd.seconds * 1000 : inv.cycleEnd);
        list.push({
          id: inv.id,
          label: `Factura ${inv.id.substring(0, 8)} (${format(s, 'dd/MM/yy')} al ${format(e, 'dd/MM/yy')})`,
          from: s.toISOString(),
          to: e.toISOString(),
        });
      }
    }

    // Meses recientes si no hay facturas suficientes
    if (list.length <= 1) {
      for (let i = 1; i <= 3; i++) {
        const mStart = new Date(cStart.getFullYear(), cStart.getMonth() - i, 1);
        const mEnd = new Date(cStart.getFullYear(), cStart.getMonth() - i + 1, 0);
        list.push({
          id: `month-${i}`,
          label: format(mStart, 'MMMM yyyy'),
          from: mStart.toISOString(),
          to: mEnd.toISOString(),
        });
      }
    }

    return list;
  }, [profile?.billingCycle, invoices]);

  const fetchFinancialStatement = async (from?: string, to?: string) => {
    if (!user) return;
    setLoadingStatement(true);
    try {
      const token = await user.getIdToken();
      let url = `/api/tutors/billing-statement?tutorId=${user.uid}`;
      if (from) url += `&from=${encodeURIComponent(from)}`;
      if (to) url += `&to=${encodeURIComponent(to)}`;

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (data.ok && data.statement) {
        setStatement(data.statement);
      }
    } catch (e) {
      console.error('Error fetching financial statement:', e);
    } finally {
      setLoadingStatement(false);
    }
  };

  useEffect(() => {
    if (user && cyclesList.length > 0) {
      const current = cyclesList.find((c) => c.id === 'current') || cyclesList[0];
      fetchFinancialStatement(current?.from, current?.to);
    }
  }, [user, cyclesList]);

  // Daily AI Usage
  const [dailyUsage, setDailyUsage] = useState<any[]>([]);
  const [loadingDailyUsage, setLoadingDailyUsage] = useState(false);
  const [selectedUsageCycleId, setSelectedUsageCycleId] = useState<string>('current');

  useEffect(() => {
    async function fetchInvoices() {
      if (!user) return;
      try {
        const q = query(
          collection(db, 'users', user.uid, 'invoices'),
          orderBy('cycleEnd', 'desc')
        );
        const snapshot = await getDocs(q);
        const inv = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setInvoices(inv);
      } catch (error) {
        console.error('Error fetching invoices:', error);
      } finally {
        setLoadingInvoices(false);
      }
    }
    fetchInvoices();
  }, [user, db]);

  useEffect(() => {
    async function fetchDailyUsage() {
      if (!user) return;
      
      let startDateStr: string | null = null;
      let endDateStr: string | null = null;

      if (selectedUsageCycleId === 'current') {
        const billing = profile?.billingCycle;
        if (!billing?.currentCycleStart) return;
        
        let startDate: Date;
        if (billing.currentCycleStart.toDate) {
          startDate = billing.currentCycleStart.toDate();
        } else if (billing.currentCycleStart.seconds) {
          startDate = new Date(billing.currentCycleStart.seconds * 1000);
        } else {
          startDate = new Date(billing.currentCycleStart);
        }
        if (!isNaN(startDate.getTime())) {
          startDateStr = startDate.toISOString().split('T')[0];
        }
      } else {
        // Encontrar la factura pasada
        const invoice = invoices.find(inv => inv.id === selectedUsageCycleId);
        if (invoice?.cycleStart && invoice?.cycleEnd) {
          const s = invoice.cycleStart.toDate ? invoice.cycleStart.toDate() : new Date(invoice.cycleStart.seconds ? invoice.cycleStart.seconds * 1000 : invoice.cycleStart);
          const e = invoice.cycleEnd.toDate ? invoice.cycleEnd.toDate() : new Date(invoice.cycleEnd.seconds ? invoice.cycleEnd.seconds * 1000 : invoice.cycleEnd);
          startDateStr = s.toISOString().split('T')[0];
          endDateStr = e.toISOString().split('T')[0];
        }
      }

      if (!startDateStr) return;
      
      setLoadingDailyUsage(true);
      try {
        let constraints = [where('date', '>=', startDateStr)];
        if (endDateStr) {
          constraints.push(where('date', '<=', endDateStr));
        }

        const q = query(
          collection(db, 'users', user.uid, 'ai_usage_daily'),
          ...constraints,
          orderBy('date', 'asc')
        );
        
        const snapshot = await getDocs(q);
        const data = snapshot.docs.map(doc => {
          const d = doc.data();
          // Solo para mostrar la fecha de manera más legible
          const day = d.date ? d.date.split('-')[2] : doc.id.split('-')[2] || '?';
          return {
            name: day,
            date: d.date || doc.id,
            text: d.text || 0,
            image: d.image || 0,
            video: d.video || 0,
            audio: d.audio || 0,
            alumnos: d.alumnos || 0
          };
        });
        setDailyUsage(data);
      } catch (error: any) {
        console.error('Error fetching daily usage:', error);
        toast({ variant: 'destructive', title: 'Error fetching daily usage', description: error?.message || String(error) });
      } finally {
        setLoadingDailyUsage(false);
      }
    }
    fetchDailyUsage();
  }, [user, db, profile, selectedUsageCycleId, invoices]);

  const fetchLiveDetails = async () => {
    if (!user) return;
    setLoadingLiveDetails(true);
    try {
      const q = query(
        collection(db, 'enrollments'),
        where('mentorId', '==', user.uid),
        where('status', '==', 'active')
      );
      const snap = await getDocs(q);
      const enrolls = snap.docs.map(d => d.data());
      
      const uniqueCourseIds = Array.from(new Set(enrolls.map(e => e.courseId).filter(Boolean)));
      const courseMap: Record<string, string> = {};
      
      if (uniqueCourseIds.length > 0) {
        const cQ = query(
          collection(db, 'courses'),
          where('mentorId', '==', user.uid)
        );
        const cSnap = await getDocs(cQ);
        cSnap.docs.forEach(doc => {
          courseMap[doc.id] = doc.data().title || 'Curso sin título';
        });
      }

      setLiveEnrollments(enrolls);
      setLiveCoursesMap(courseMap);
    } catch (error) {
      console.error('Error fetching live enrollments:', error);
    } finally {
      setLoadingLiveDetails(false);
    }
  };

  const openCycleModal = (cycleData: any, isCurrent: boolean) => {
    setSelectedCycle({ ...cycleData, isCurrent });
    setIsModalOpen(true);
    if (isCurrent) {
      fetchLiveDetails();
    }
  };

  const handlePauseSubscription = async () => {
    if (!confirm('¿Estás seguro de que quieres pausar tu suscripción? Perderás acceso a las funciones premium al final del período actual. Para volver, deberás suscribirte nuevamente.')) return;
    setLoading(true);
    try {
      const res = await fetch('/api/subscriptions/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) throw new Error('Error al pausar');
      toast({ title: 'Suscripción pausada', description: 'No se realizarán próximos cobros.' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Error al pausar la suscripción' });
    } finally {
      setLoading(false);
    }
  };

  const getInvoiceStatus = (status: string) => {
    switch (status) {
      case 'paid': return <Badge className="bg-success text-white border-none">Pagado</Badge>;
      case 'failed': return <Badge className="bg-warn text-white border-none">Fallido</Badge>;
      case 'pending': return <Badge variant="outline">Pendiente</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [plansRes, methodsRes] = await Promise.all([
          fetch('/api/plans'),
          fetch('/api/payments/methods')
        ]);
        
        const plansData = await plansRes.json();
        const methodsData = await methodsRes.json();
        
        if (plansData.plans) setPlans(plansData.plans);
        if (methodsData.methods) {
          setPaymentMethods(methodsData.methods);
          if (methodsData.methods.length === 1) {
            setSelectedMethodId(methodsData.methods[0].id);
          }
        }

        // Fetch actual counts if mentor
        if (user) {
          const coursesQuery = query(collection(db, 'courses'), where('mentorId', '==', user.uid));
          const coursesSnap = await getCountFromServer(coursesQuery);
          setCourseCount(coursesSnap.data().count);

          // Estudiantes únicos (aproximado por enrollements)
          const studentsQuery = query(collection(db, 'enrollments'), where('mentorId', '==', user.uid));
          const studentsSnap = await getDocs(studentsQuery);
          const uniqueStudents = new Set(studentsSnap.docs.map(d => d.data().studentId));
          setStudentCount(uniqueStudents.size);
        }

      } catch (error) {
        console.error("[MyPlan] Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [user, db]);

  useEffect(() => {
    if (profile) {
      const names = (profile.displayName || '').split(' ');
      setCheckoutData({
        firstName: names[0] || '',
        lastName: names.slice(1).join(' ') || '',
        email: profile.email || ''
      });
    }
  }, [profile]);

  const sub = profile?.subscription;
  const currentPlan = useMemo(() => {
    if (!sub || sub.status !== 'active') return null;
    return plans.find(p => p.id === sub.planId);
  }, [sub, plans]);

  // Upgrade Calculation
  const upgradeInfo = useMemo(() => {
    if (!currentPlan || !selectedPlan || selectedPlan.id === currentPlan.id) return null;
    if (selectedPlan.price <= currentPlan.price) return null;

    const startDate = sub.startDate?.toDate ? sub.startDate.toDate() : new Date(sub.startDate);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - startDate.getTime());
    const diffMonths = Math.floor(diffTime / (1000 * 60 * 60 * 24 * 30));
    const remainingMonths = Math.max(0, (currentPlan.durationMonths || 12) - diffMonths);
    
    const monthlyDiff = selectedPlan.price - currentPlan.price;
    const totalUpgradePrice = monthlyDiff * remainingMonths;

    return {
      remainingMonths,
      totalUpgradePrice,
      currentPlanName: currentPlan.name
    };
  }, [currentPlan, selectedPlan, sub]);

  const handleFinalCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedPlan.price > 0 && !selectedMethodId) {
      toast({ variant: 'destructive', title: 'Método de pago', description: 'Selecciona cómo deseas pagar.' });
      return;
    }

    setIsProcessing(true);
    try {
      const response = await fetch('/api/payments/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: selectedPlan.id,
          userId: user?.uid,
          email: checkoutData.email,
          firstName: checkoutData.firstName,
          lastName: checkoutData.lastName,
          paymentMethodId: selectedMethodId,
          isUpgrade: !!upgradeInfo,
          upgradePrice: upgradeInfo?.totalUpgradePrice
        })
      });

      const data = await response.json();
      if (data.init_point) window.location.href = data.init_point;
      else if (data.success) {
        toast({ title: '¡Plan Actualizado! 🚀', description: 'Tu nueva capacidad ha sido habilitada.' });
        setShowCheckout(false);
      } else throw new Error(data.error);
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsProcessing(false);
    }
  };

  const limits = sub?.limits || { maxCourses: 0, maxStudents: 0 };
  const courseProgress = limits.maxCourses > 0 ? (courseCount / limits.maxCourses) * 100 : 0;
  const studentProgress = limits.maxStudents > 0 ? (studentCount / limits.maxStudents) * 100 : 0;

  const endD = sub?.endDate?.toDate ? sub.endDate.toDate() : (sub?.endDate ? new Date(sub.endDate) : null);
  const daysLeft = endD ? differenceInDays(endD, new Date()) : 0;

  const getSubdomainUrl = () => {
    const previewUsername = profile?.username || '';
    if (typeof window === 'undefined') return '';
    const parts = window.location.origin.split('://');
    if (parts.length < 2) return '';
    const protocol = parts[0];
    const fullHost = parts[1];
    let baseHost = fullHost;
    if (fullHost.includes('localhost')) {
      baseHost = fullHost.includes('.') ? fullHost.split('.').slice(-1)[0] : fullHost;
    } else {
      const hostParts = fullHost.split('.');
      if (hostParts.length > 2) baseHost = hostParts.slice(-2).join('.');
    }
    return `${protocol}://${previewUsername.toLowerCase()}.${baseHost}`;
  };

  const tutorProfileUrl = getSubdomainUrl();

  if (isCompanyTutorProfile(profile)) {
    return (
      <DashboardLayout>
        <CorporateRestrictionNotice
          feature="Mi Plan y Facturación"
          description="Tu suscripción, cupos de alumnos y facturación son administrados centralmente por la empresa a la que estás vinculado. Tu cuenta opera bajo los cupos y licencias corporativas asignadas."
        />
      </DashboardLayout>
    );
  }

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary/20" />
          <p className="text-sm font-medium text-muted-foreground">Cargando tu ecosistema...</p>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="max-w-6xl mx-auto space-y-10 pb-16">
        {/* Header con Estatus */}
        <section className="space-y-6">
          <div className="border-b border-border pb-5 space-y-1">
            <h1 className="text-2xl sm:text-3xl font-headline font-bold text-foreground tracking-tight">Suscripción y Capacidad</h1>
            <p className="text-sm md:text-base text-muted-foreground">Gestiona los límites, recursos y facturación de tu academia.</p>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="h-auto flex-wrap justify-start gap-1 p-1 mb-6 w-full sm:w-auto">
              <TabsTrigger value="capacidad" className="gap-2 font-semibold px-4 h-9"><Layers className="h-4 w-4" /> Capacidad</TabsTrigger>
              <TabsTrigger value="facturacion" className="gap-2 font-semibold px-4 h-9"><CreditCard className="h-4 w-4" /> Facturación</TabsTrigger>
              <TabsTrigger value="reporte" className="gap-2 font-semibold px-4 h-9"><Receipt className="h-4 w-4" /> Reporte Financiero (Ciclos)</TabsTrigger>
            </TabsList>

            <TabsContent value="capacidad" className="m-0 space-y-8">
              <div className="grid md:grid-cols-3 gap-5">
            {/* Tarjeta de Plan Actual */}
            <Card className="md:col-span-1 bg-primary text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 p-6 opacity-10 pointer-events-none">
                <Package className="w-28 h-28" />
              </div>
              <CardContent className="p-6 space-y-5 relative z-10">
                <Badge className="bg-white/20 text-white border-transparent px-2.5 py-0.5 text-[11px] font-semibold">
                  Plan Activo
                </Badge>
                <div className="space-y-1">
                  <h2 className="text-2xl font-headline font-bold text-white">{sub?.planName || sub?.name || 'Sin Plan'}</h2>
                  <p className="text-white/80 text-xs font-medium tabular-nums">
                    {daysLeft > 0 ? `Vence en ${daysLeft} días` : 'Expirado o sin vigencia'}
                  </p>
                </div>
                <div className="pt-2 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-success shrink-0" />
                  <span className="text-xs font-medium text-white/85">Sincronizado con Producción</span>
                </div>
                <div className="pt-5 border-t border-white/15 flex flex-col sm:flex-row gap-2.5">
                  {(sub?.status === 'active' || sub?.status === 'trialing' || sub?.status === 'past_due') ? (
                    <Button 
                      variant="outline" 
                      className="bg-white/10 text-white border-white/25 hover:bg-white hover:text-primary font-semibold w-full sm:w-auto"
                      onClick={handlePauseSubscription}
                    >
                      Pausar Suscripción
                    </Button>
                  ) : null}

                  {(!sub?.status || sub?.status === 'canceled' || sub?.status === 'suspended') ? (
                    <Button 
                      className="font-semibold w-full sm:w-auto bg-white text-primary hover:bg-white/90"
                      onClick={() => document.getElementById('credits-section')?.scrollIntoView({ behavior: 'smooth' })}
                    >
                      Renovar Suscripción
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            {/* Tarjeta de Métricas */}
            <div className="md:col-span-2 grid sm:grid-cols-2 gap-5">
              <Card className="p-6 space-y-5">
                <div className="flex justify-between items-start gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Cursos Activos</p>
                    <h3 className="text-3xl font-headline font-bold text-foreground tabular-nums">{courseCount} <span className="text-sm text-muted-foreground font-medium">/ {limits.maxCourses === -1 ? '∞' : limits.maxCourses}</span></h3>
                  </div>
                  <div className="p-2.5 bg-primary/10 rounded-sm text-primary">
                    <Layers className="h-5 w-5" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Progress value={courseProgress} className="h-2 bg-muted" indicatorClassName="bg-primary" />
                  <p className="text-xs font-medium text-right text-muted-foreground tabular-nums">
                    {courseProgress.toFixed(0)}% utilizado
                  </p>
                </div>
              </Card>

              <Card className="p-6 space-y-5">
                <div className="flex justify-between items-start gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Estudiantes</p>
                    <h3 className="text-3xl font-headline font-bold text-foreground tabular-nums">{studentCount} <span className="text-sm text-muted-foreground font-medium">/ {limits.maxStudents === -1 ? '∞' : limits.maxStudents}</span></h3>
                  </div>
                  <div className="p-2.5 bg-success/10 rounded-sm text-success">
                    <Users className="h-5 w-5" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Progress value={studentProgress} className="h-2 bg-muted" indicatorClassName="bg-success" />
                  <p className="text-xs font-medium text-right text-muted-foreground tabular-nums">
                    {studentProgress.toFixed(0)}% utilizado
                  </p>
                </div>
              </Card>
            </div>

            {/* Nueva Tarjeta de Créditos IA */}
            <Card className="md:col-span-3 bg-card p-6 md:p-8 overflow-hidden relative">
              <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
                <Sparkles className="w-32 h-32" />
              </div>
              <div className="grid md:grid-cols-4 gap-8 items-center relative z-10">
                <div className="md:col-span-1 space-y-2.5">
                  <Badge className="bg-warn/15 text-warn border-transparent px-2.5 py-0.5 text-[11px] font-semibold">
                    Fastoria AI Engine
                  </Badge>
                  <h3 className="text-xl font-headline font-bold text-foreground leading-snug">Créditos de Generación</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">Consumo de tokens para creación de contenidos, imágenes y videos.</p>
                </div>

                <div className="md:col-span-2 grid grid-cols-2 gap-4 md:gap-8 items-center">
                  <div className="text-center space-y-2">
                    <p className="text-xs font-semibold text-primary">Saldo Abono (Suscripción)</p>
                    <p className="text-3xl md:text-4xl font-headline font-bold text-foreground tabular-nums">
                      {((sub?.aiQuotas?.totalCredits || 0) - (sub?.aiQuotas?.usedCredits || 0)).toFixed(5)}
                    </p>
                    <div className="space-y-1 w-full max-w-[180px] mx-auto pt-1">
                      <div className="flex justify-between text-[11px] font-medium text-muted-foreground tabular-nums">
                        <span>Progreso</span>
                        <span>Total: {sub?.aiQuotas?.totalCredits || 0}</span>
                      </div>
                      <Progress 
                        value={sub?.aiQuotas?.totalCredits > 0 ? ((sub?.aiQuotas?.usedCredits || 0) / sub?.aiQuotas?.totalCredits) * 100 : 0} 
                        className="h-1.5 bg-muted" 
                        indicatorClassName="bg-primary" 
                      />
                    </div>
                  </div>
                  
                  <div className="text-center space-y-2 border-l border-border pl-4 md:pl-8">
                    <p className="text-xs font-semibold text-success">Saldo Extra (Recargas)</p>
                    <p className="text-3xl md:text-4xl font-headline font-bold text-foreground tabular-nums">
                      {(profile?.credits?.balance || 0).toFixed(5)}
                    </p>
                    <div className="space-y-1 w-full max-w-[180px] mx-auto pt-1">
                      <div className="flex justify-between text-[11px] font-medium text-muted-foreground">
                        <span>Estado</span>
                        <span>Ilimitado</span>
                      </div>
                      <Progress 
                        value={100} 
                        className="h-1.5 bg-muted" 
                        indicatorClassName="bg-success" 
                      />
                    </div>
                  </div>
                </div>

                {dailyUsage.length > 0 && (
                  <div className="md:col-span-4 mt-4 pt-6 border-t border-border">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-5 gap-4">
                      <h4 className="text-sm font-semibold text-foreground">Consumo Diario del Ciclo</h4>
                      <Select value={selectedUsageCycleId} onValueChange={setSelectedUsageCycleId}>
                        <SelectTrigger className="w-full sm:w-[220px]">
                          <SelectValue placeholder="Ciclo actual" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="current" className="font-semibold text-primary">Ciclo actual</SelectItem>
                          {invoices.map((inv) => (
                            <SelectItem key={inv.id} value={inv.id}>
                              {format(new Date(inv.cycleStart?.seconds ? inv.cycleStart.seconds * 1000 : (inv.cycleStart?.toDate ? inv.cycleStart.toDate() : inv.cycleStart)), 'MMM d, yyyy')} - {format(new Date(inv.cycleEnd?.seconds ? inv.cycleEnd.seconds * 1000 : (inv.cycleEnd?.toDate ? inv.cycleEnd.toDate() : inv.cycleEnd)), 'MMM d, yyyy')}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="h-64 w-full">
                      {loadingDailyUsage ? (
                        <div className="w-full h-full flex items-center justify-center">
                          <Loader2 className="h-7 w-7 animate-spin text-primary/40" />
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={dailyUsage} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <XAxis dataKey="name" fontSize={11} axisLine={false} tickLine={false} opacity={0.65} />
                            <YAxis fontSize={11} axisLine={false} tickLine={false} opacity={0.65} />
                            <Tooltip 
                              contentStyle={{ borderRadius: '0.5rem', border: '1px solid hsl(var(--border))', boxShadow: 'var(--shadow-popover)' }}
                              itemStyle={{ fontSize: '12px', fontWeight: '600' }}
                              labelStyle={{ color: '#64748b', marginBottom: '6px' }}
                            />
                            <Legend wrapperStyle={{ fontSize: '12px', fontWeight: '500', paddingTop: '10px' }} iconType="circle" />
                            <Line type="monotone" dataKey="text" name="Texto (Tutor)" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                            <Line type="monotone" dataKey="image" name="Imágenes (Tutor)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                            <Line type="monotone" dataKey="video" name="Videos (Tutor)" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                            <Line type="monotone" dataKey="audio" name="Audios (Tutor)" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                            <Line type="monotone" dataKey="alumnos" name="Alumnos" stroke="#ef4444" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                          </LineChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </div>
                )}

                <div className="md:col-span-1 flex justify-center md:justify-end">
                  {currentPlan?.rechargeOptions?.some((opt: any) => opt.credits > 0 && opt.price > 0) && (
                    <Button 
                      onClick={() => document.getElementById('credits-section')?.scrollIntoView({ behavior: 'smooth' })}
                      className="h-11 px-6 font-semibold bg-foreground hover:bg-foreground/90 text-white"
                    >
                      Comprar Créditos
                    </Button>
                  )}
                </div>
              </div>
            </Card>

            {/* Capacidades Extra */}
            <div className="md:col-span-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-card p-5 rounded-xl border border-border flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-sm bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-0.5">Invitaciones</p>
                  <p className="text-lg font-bold text-foreground tabular-nums">{sub?.invitationsPerCourse || 0} <span className="text-xs font-medium text-muted-foreground">/ curso</span></p>
                </div>
              </div>

              <div className="bg-card p-5 rounded-xl border border-border flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-sm bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Palette className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-0.5">Branding</p>
                  <p className="text-lg font-bold text-foreground">{sub?.limits?.hasCustomBranding ? 'Habilitado' : 'Estándar'}</p>
                </div>
              </div>

              <div className="bg-card p-5 rounded-xl border border-border flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-sm bg-danger/10 text-danger flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-0.5">IA Premium</p>
                  <p className="text-lg font-bold text-foreground">{sub?.hasPremiumAI ? 'Activa' : 'No'}</p>
                </div>
              </div>

              <div className="bg-card p-5 rounded-xl border border-border flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-sm bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                  <Calendar className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-0.5">Fin de Abono</p>
                  <p className="text-lg font-bold text-foreground tabular-nums">{endD ? format(endD, 'dd/MM/yy') : '---'}</p>
                </div>
              </div>
            </div>
          </div>
          </TabsContent>

          {/* Nueva Pestaña de Facturación */}
          <TabsContent value="facturacion" className="m-0 space-y-8">
            {(() => {
              const billing = profile?.billingCycle;
              const hasCard = profile?.payment?.stripeCustomerId;
              
              // Cálculo de regalía estimado en frontend (es un espejo del backend cron)
              let royaltiesAmount = 0;
              let currentPercentage = 0;
              const sales = billing?.monthlySalesAmount || 0;
              
              if (sub?.type === 'mixed' && currentPlan?.pricing?.revenueShare) {
                const { freeStudentsIncluded = 0, tiers = [] } = currentPlan.pricing.revenueShare;
                const studentsForTier = Math.max(0, studentCount - freeStudentsIncluded);
                const matchingTier = tiers.find((t: any) => studentsForTier >= t.min && (t.max === -1 || t.max === 0 || studentsForTier <= t.max));
                if (matchingTier) {
                  currentPercentage = matchingTier.percentage;
                  royaltiesAmount = sales * (currentPercentage / 100);
                }
              }

              const fixedAmount = sub?.fixedAmount || 0;
              let discountPercent = 0;
              const promoIndex = billing?.promotionalCycleIndex || 0;

              if (currentPlan && currentPlan.promotions && currentPlan.promotions.periods) {
                let elapsed = 0;
                for (const period of currentPlan.promotions.periods) {
                  if (promoIndex >= elapsed && promoIndex < elapsed + period.cycleCount) {
                    discountPercent = period.discountPercent;
                    break;
                  }
                  elapsed += period.cycleCount;
                }
              }

              const discountedFixedAmount = fixedAmount * (1 - (discountPercent / 100));
              const estimatedTotal = discountedFixedAmount + royaltiesAmount;

              const now = new Date();
              let cStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
              let cEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

              if (billing?.currentCycleStart && billing?.currentCycleEnd) {
                let bStart: Date;
                let bEnd: Date;
                if (billing.currentCycleStart.toDate) bStart = billing.currentCycleStart.toDate();
                else if (billing.currentCycleStart.seconds) bStart = new Date(billing.currentCycleStart.seconds * 1000);
                else bStart = new Date(billing.currentCycleStart);

                if (billing.currentCycleEnd.toDate) bEnd = billing.currentCycleEnd.toDate();
                else if (billing.currentCycleEnd.seconds) bEnd = new Date(billing.currentCycleEnd.seconds * 1000);
                else bEnd = new Date(billing.currentCycleEnd);

                if (bEnd.getTime() >= cStart.getTime()) {
                  cStart = bStart;
                  cEnd = bEnd;
                }
              }

              return (
                <>
                <div className="grid md:grid-cols-3 gap-6">
                  {/* Panel Izquierdo: Resumen y Deuda */}
                  <div className="md:col-span-2 space-y-6">
                    <Card className="p-6 md:p-8 bg-primary text-white">
                      <div className="flex justify-between items-start mb-6">
                        <div>
                          <p className="text-white/75 font-semibold text-xs mb-1">Total a Pagar (Estimado)</p>
                          <h2 className="text-4xl md:text-5xl font-headline font-bold tabular-nums text-white">${estimatedTotal.toFixed(2)}</h2>
                        </div>
                        <div className="text-right">
                          <Badge className="bg-white/20 text-white border-transparent text-[11px] font-semibold">Ciclo Actual</Badge>
                          <p className="text-xs font-medium mt-2 text-white/80 tabular-nums">{format(cStart, 'dd/MM/yy')} al {format(cEnd, 'dd/MM/yy')}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-5 border-t border-white/20">
                        <div>
                          <p className="text-xs font-medium text-white/75">Abono Fijo</p>
                          <p className="text-xl font-bold tabular-nums mt-0.5">${discountedFixedAmount.toFixed(2)}</p>
                          {discountPercent > 0 && (
                            <p className="text-xs text-white bg-success/30 inline-block px-2 py-0.5 rounded-full mt-1 tabular-nums">Descuento {discountPercent}%</p>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-medium text-white/75 tabular-nums">Regalías ({currentPercentage}%)</p>
                          <p className="text-xl font-bold tabular-nums mt-0.5">${royaltiesAmount.toFixed(2)}</p>
                          <p className="text-xs text-white/70 mt-1 tabular-nums">Base: ${sales.toFixed(2)} vendidas</p>
                        </div>
                      </div>
                    </Card>

                    <Card className="p-6 space-y-5 bg-card">
                      <h3 className="text-lg font-headline font-bold border-b border-border pb-3">Detalle de Regalías</h3>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3.5">
                          <div className="w-10 h-10 rounded-sm bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Users className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-foreground">Total Alumnos Activos</p>
                            <p className="text-xs text-muted-foreground">Tu comisión depende de este número.</p>
                          </div>
                        </div>
                        <p className="text-2xl font-headline font-bold tabular-nums">{studentCount}</p>
                      </div>

                      {currentPlan?.pricing?.revenueShare?.freeStudentsIncluded > 0 && (
                        <div className="flex items-center justify-between text-muted-foreground">
                          <p className="text-sm font-medium">Alumnos de Gracia (Excluidos de regalía)</p>
                          <p className="text-sm font-semibold tabular-nums">-{currentPlan.pricing.revenueShare.freeStudentsIncluded}</p>
                        </div>
                      )}
                      
                      <div className="bg-muted/60 p-3.5 rounded-sm border border-border flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground">Regalía Aplicada</p>
                        <Badge className="bg-warn text-white border-transparent tabular-nums">{currentPercentage}%</Badge>
                      </div>
                    </Card>
                  </div>

                  {/* Panel Derecho: Método de Pago */}
                  <div className="md:col-span-1 space-y-6">
                    <Card className="p-6 bg-card text-center">
                      <div className="mx-auto w-12 h-12 rounded-sm bg-success/10 text-success flex items-center justify-center mb-4">
                        {hasCard ? <Check className="h-6 w-6" /> : <CreditCard className="h-6 w-6" />}
                      </div>
                      <h3 className="text-lg font-headline font-bold mb-1.5">{hasCard ? 'Medio de Pago Guardado' : 'Sin medio de pago'}</h3>
                      <p className="text-xs text-muted-foreground leading-relaxed mb-5">
                        {hasCard 
                          ? 'Los cobros se realizarán automáticamente a tu medio de pago al finalizar tu ciclo.' 
                          : 'Debes configurar un medio de pago para que el sistema pueda cobrar tu abono a fin de mes.'}
                      </p>
                      <Button 
                        variant={hasCard ? "outline" : "default"}
                        onClick={async () => {
                          const res = await fetch('/api/payments/setup-billing', { 
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ userId: user?.uid })
                          });
                          const data = await res.json();
                          if (data.url) window.location.href = data.url;
                          else toast({ variant: 'destructive', title: 'Error', description: 'No se pudo generar enlace de configuración.' });
                        }}
                        className="w-full h-10 font-semibold"
                      >
                        {hasCard ? 'Cambiar Medio de Pago' : 'Configurar Medio de Pago'}
                      </Button>
                    </Card>
                  </div>
                </div>

                {/* Historial de Ciclos (Lista) */}
                <div className="space-y-4 mt-8 pt-6 border-t border-border">
                  <h2 className="text-xl font-headline font-bold text-foreground flex items-center gap-2">
                    <Receipt className="h-5 w-5 text-primary" /> Historial de Ciclos
                  </h2>

                  <div className="bg-card rounded-xl border border-border overflow-hidden flex flex-col">
                    {/* Fila: Ciclo en Curso */}
                    <div 
                      onClick={() => openCycleModal({ 
                        cycleStart: cStart, 
                        cycleEnd: cEnd, 
                        fixedAmount: fixedAmount, 
                        discountedFixedAmount: discountedFixedAmount,
                        discountPercent: discountPercent,
                        salesAmount: sales, 
                        totalCharged: estimatedTotal,
                        activeStudentsCount: studentCount,
                        royaltiesAmount: royaltiesAmount,
                        royaltiesPercentage: currentPercentage
                      }, true)}
                      className="flex items-center justify-between p-5 border-b border-border hover:bg-muted/40 cursor-pointer transition-colors duration-150 group"
                    >
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-base text-foreground">Ciclo en Curso</span>
                          <Badge variant="outline" className="text-[11px] font-semibold text-primary border-primary/20 bg-primary/5">Estimado</Badge>
                        </div>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {format(cStart, 'dd MMM yyyy')} - {format(cEnd, 'dd MMM yyyy')}
                        </span>
                      </div>

                      <div className="flex items-center gap-6">
                        <div className="hidden md:block text-right">
                          <p className="text-xs font-medium text-muted-foreground mb-0.5">Abono Base</p>
                          <p className="font-semibold text-sm tabular-nums">${discountedFixedAmount.toFixed(2)}</p>
                        </div>
                        {sub?.type === 'mixed' && (
                          <div className="hidden md:block text-right">
                            <p className="text-xs font-medium text-muted-foreground mb-0.5">Regalías Prov.</p>
                            <p className="font-medium text-sm text-muted-foreground">Variable</p>
                          </div>
                        )}
                        <div className="text-right">
                          <p className="text-xs font-medium text-muted-foreground mb-0.5">A Pagar (Aprox)</p>
                          <p className="font-bold text-lg text-primary tabular-nums">${estimatedTotal.toFixed(2)}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                      </div>
                    </div>

                    {loadingInvoices && (
                      <div className="py-10 flex justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/50" />
                      </div>
                    )}

                    {/* Fila: Historial ya cobrado */}
                    {invoices.map((inv) => {
                      const sStart = inv.cycleStart?.toDate ? inv.cycleStart.toDate() : new Date(inv.cycleStart);
                      const sEnd = inv.cycleEnd?.toDate ? inv.cycleEnd.toDate() : new Date(inv.cycleEnd);

                      return (
                        <div 
                          key={inv.id}
                          onClick={() => openCycleModal(inv, false)}
                          className="flex items-center justify-between p-5 border-b border-border hover:bg-muted/40 cursor-pointer transition-colors duration-150 group last:border-b-0"
                        >
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-base capitalize">{format(sStart, 'MMMM yyyy')}</span>
                              {getInvoiceStatus(inv.status)}
                            </div>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {format(sStart, 'dd MMM yyyy')} - {format(sEnd, 'dd MMM yyyy')}
                            </span>
                          </div>

                          <div className="flex items-center gap-6">
                            <div className="hidden md:block text-right">
                              <p className="text-xs font-medium text-muted-foreground mb-0.5">Abono Base</p>
                              <p className="font-semibold text-sm tabular-nums">${(inv.discountedFixedAmount ?? inv.fixedAmount ?? 0).toFixed(2)}</p>
                            </div>
                            {sub?.type === 'mixed' && (
                              <div className="hidden md:block text-right">
                                <p className="text-xs font-medium text-muted-foreground mb-0.5">Regalías</p>
                                <p className="font-semibold text-sm tabular-nums">${(inv.royaltiesAmount || 0).toFixed(2)}</p>
                              </div>
                            )}
                            <div className="text-right">
                              <p className="text-xs font-medium text-muted-foreground mb-0.5">Monto Cobrado</p>
                              <p className="font-bold text-lg tabular-nums">${(inv.totalCharged || 0).toFixed(2)}</p>
                            </div>
                            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                          </div>
                        </div>
                      );
                    })}

                    {!loadingInvoices && invoices.length === 0 && (
                      <div className="px-6 py-10 text-center">
                        <p className="text-sm text-muted-foreground">Aún no hay ciclos de facturación cerrados.</p>
                      </div>
                    )}
                  </div>
                </div>
                </>
              );
            })()}
          </TabsContent>

          <TabsContent value="reporte" className="m-0 space-y-6">
            <BillingCycleFinancialReport
              statement={statement}
              isLoading={loadingStatement}
              cyclesList={cyclesList}
              selectedCycleId={selectedStatementCycleId}
              onSelectCycle={(cycle) => {
                setSelectedStatementCycleId(cycle.id);
                fetchFinancialStatement(cycle.from, cycle.to);
              }}
              onCustomDateChange={(f, t) => {
                setSelectedStatementCycleId('custom');
                fetchFinancialStatement(f, t);
              }}
              onRefresh={() => {
                const found = cyclesList.find((c) => c.id === selectedStatementCycleId);
                fetchFinancialStatement(found?.from, found?.to);
              }}
            />
          </TabsContent>
          </Tabs>
        </section>

        {/* Sección de Upgrades y Créditos */}
        <div className="space-y-12">
          {/* 1. Compra de Créditos (Prioridad) */}
          {currentPlan?.rechargeOptions?.some((opt: any) => opt.credits > 0 && opt.price > 0) && (
            <section id="credits-section" className="space-y-6 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h2 className="text-xl md:text-2xl font-headline font-bold text-foreground tracking-tight flex items-center gap-2">
                    <Zap className="h-5 w-5 text-warn" /> Recargar Créditos Extra
                  </h2>
                  <p className="text-sm text-muted-foreground">Añade potencia de fuego a tu plan {currentPlan.name} sin cambiar de suscripción.</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {currentPlan.rechargeOptions
                  .filter((opt: any) => opt.credits > 0 && opt.price > 0)
                  .map((opt: any, idx: number) => (
                    <Card 
                      key={idx}
                      className="group relative p-6 hover:border-foreground/20"
                    >
                      <div className="space-y-5 relative z-10">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-primary">Pack de Créditos</p>
                          <h4 className="text-3xl font-headline font-bold text-foreground tabular-nums">+{opt.credits}</h4>
                        </div>
                        <div className="pt-4 border-t border-border flex items-center justify-between">
                          <span className="text-xl font-bold text-foreground tabular-nums">${opt.price}</span>
                          <Button 
                            onClick={() => {
                              setSelectedPlan({ ...currentPlan, isCreditPack: true, packCredits: opt.credits, packPrice: opt.price });
                              setShowCheckout(true);
                            }}
                            size="sm" 
                            className="font-semibold bg-foreground hover:bg-foreground/90 text-white"
                          >
                            Comprar
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))}
              </div>
            </section>
          )}

          {/* 2. Planes de Suscripción */}
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-xl md:text-2xl font-headline font-bold text-foreground tracking-tight flex items-center gap-2">
                  <Rocket className="h-5 w-5 text-primary" /> {planAudienceTab === 'enterprise' ? 'Abonos Corporativos de Capacidad' : 'Mejorar tu Plan de Tutor'}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {planAudienceTab === 'enterprise' 
                    ? 'Contrata capacidad institucional de tutores, alumnos e IA para tu empresa.' 
                    : 'Escala tus límites docentes y desbloquea herramientas de IA avanzada.'}
                </p>
              </div>

              {/* Selector de Audiencia de Plan */}
              <div className="flex items-center gap-1 bg-muted p-1 rounded-lg border border-border shrink-0">
                <Button
                  type="button"
                  variant={planAudienceTab === 'tutor' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setPlanAudienceTab('tutor')}
                  className="text-xs font-semibold gap-1.5 h-8"
                >
                  <User className="h-3.5 w-3.5" />
                  Tutores
                </Button>
                <Button
                  type="button"
                  variant={planAudienceTab === 'enterprise' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setPlanAudienceTab('enterprise')}
                  className="text-xs font-semibold gap-1.5 h-8"
                >
                  <Users className="h-3.5 w-3.5" />
                  Empresas
                </Button>
              </div>
            </div>

            <div className="grid lg:grid-cols-3 gap-6">
              {plans
                .filter(p => p.isActive !== false)
                .filter(p => {
                  const isEnt = p.targetAudience === 'enterprise' || p.isEnterprise === true;
                  return planAudienceTab === 'enterprise' ? isEnt : !isEnt;
                })
                .map((plan) => {
                const isCurrent = sub?.planId === plan.id;
                const isUpgrade = currentPlan && plan.price > currentPlan.price;
                const isDowngrade = currentPlan && plan.price < currentPlan.price && plan.type !== 'free';

                return (
                  <Card 
                    key={plan.id}
                    className={cn(
                      "relative flex flex-col h-full overflow-hidden hover:border-foreground/25",
                      plan.isEnterprise || plan.targetAudience === 'enterprise' ? "bg-foreground text-white" : "bg-card",
                      isCurrent && "ring-2 ring-success/40"
                    )}
                  >
                    <CardContent className="p-7 flex flex-col h-full">
                      <div className="mb-6">
                        <h3 className="text-xl font-headline font-bold mb-1.5">{plan.name}</h3>
                        <div className="flex items-baseline gap-1 tabular-nums">
                          <span className="text-3xl md:text-4xl font-headline font-bold">${plan.price}</span>
                          <span className="text-xs font-medium opacity-70">/mes</span>
                        </div>
                      </div>

                      <div className={cn(
                        "p-4 rounded-sm mb-6 flex items-center justify-between",
                        plan.isEnterprise || plan.targetAudience === 'enterprise' ? "bg-white/[0.06] border border-white/10" : "bg-muted/60 border border-border"
                      )}>
                        <div className="flex items-center gap-3">
                          <Zap className={cn("h-5 w-5", plan.isEnterprise || plan.targetAudience === 'enterprise' ? "text-accent" : "text-warn")} />
                          <div>
                            <p className={cn("text-lg font-bold tabular-nums leading-none", plan.isEnterprise || plan.targetAudience === 'enterprise' ? "text-white" : "text-foreground")}>
                              {plan.aiQuotas?.totalCredits || 0}
                            </p>
                            <p className="text-xs font-medium opacity-70 mt-0.5">Créditos IA</p>
                          </div>
                        </div>
                      </div>

                      <ul className="space-y-3 mb-8 flex-1">
                        {plan.targetAudience === 'enterprise' && (
                          <li className="flex items-start gap-2.5">
                            <Users className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                            <span className="text-sm font-semibold text-white">
                              {(plan.limits?.maxTutors === -1 || plan.entitlements?.limits?.maxTutors === -1)
                                ? 'Tutores Ilimitados'
                                : `Hasta ${plan.limits?.maxTutors || plan.entitlements?.limits?.maxTutors || 5} Tutores de Empresa`}
                            </span>
                          </li>
                        )}
                        <li className="flex items-start gap-2.5">
                          <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                          <span className="text-sm font-medium opacity-85 tabular-nums">
                            {plan.limits?.maxCourses === -1 ? 'Cursos Ilimitados' : `Hasta ${plan.limits?.maxCourses} Cursos`}
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                          <span className="text-sm font-medium opacity-85 tabular-nums">
                            {plan.limits?.maxStudents === -1 ? 'Estudiantes Ilimitados' : `Hasta ${plan.limits?.maxStudents} Alumnos`}
                          </span>
                        </li>
                        {plan.hasPremiumAI && (
                          <li className="flex items-start gap-2.5">
                            <Sparkles className="h-4 w-4 text-warn mt-0.5 shrink-0" />
                            <span className="text-sm font-semibold text-warn">IA Premium Habilitada</span>
                          </li>
                        )}
                      </ul>

                      <Button 
                        onClick={() => {
                          setSelectedPlan({ ...plan, isCreditPack: false });
                          setShowCheckout(true);
                        }}
                        disabled={isCurrent || isDowngrade}
                        className={cn(
                          "w-full h-11 text-sm font-semibold",
                          isCurrent 
                            ? "bg-success/10 text-success border border-success/25 cursor-default" 
                            : isDowngrade
                              ? "bg-muted text-muted-foreground cursor-not-allowed"
                              : plan.isEnterprise 
                                ? "bg-primary hover:bg-primary/90 text-white" 
                                : "bg-foreground hover:bg-foreground/90 text-white"
                        )}
                      >
                        {isCurrent ? 'Plan Actual' : isDowngrade ? 'No Disponible' : isUpgrade ? 'Mejorar Ahora' : 'Comprar Plan'}
                        {!isCurrent && !isDowngrade && <ArrowUpRight className="ml-1.5 h-4 w-4" />}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        </div>

        {/* FAQ o Tips */}
        <section className="bg-card rounded-xl p-6 md:p-8 border border-border flex flex-col md:flex-row items-start md:items-center gap-6">
          <div className="w-12 h-12 rounded-sm bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Info className="h-6 w-6" />
          </div>
          <div className="space-y-1 flex-1">
            <h4 className="text-lg font-headline font-bold text-foreground">¿Necesitas un plan a medida?</h4>
            <p className="text-sm text-muted-foreground leading-relaxed">Si tu academia supera los 2,000 alumnos o requieres integraciones personalizadas, contacta a nuestro equipo de soporte para un plan Enterprise exclusivo.</p>
          </div>
          <Button variant="outline" className="h-10 px-5 font-semibold shrink-0">Contactar Soporte</Button>
        </section>
      </div>

      {/* Checkout Modal */}
      <Dialog open={showCheckout} onOpenChange={setShowCheckout}>
        <DialogContent className="mw-md p-0 overflow-hidden gap-0">
          <div className="px-6 pt-6 pb-4 border-b border-border bg-card">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                {selectedPlan?.isCreditPack ? <Zap className="h-5 w-5 text-primary" /> : (upgradeInfo ? <Sparkles className="h-5 w-5 text-warn" /> : <Rocket className="h-5 w-5 text-primary" />)}
                {selectedPlan?.isCreditPack ? 'Comprar Créditos Extra' : (upgradeInfo ? 'Mejora de Capacidad' : 'Confirmar Suscripción')}
              </DialogTitle>
              <DialogDescription>
                {selectedPlan?.isCreditPack 
                  ? `Recarga de +${selectedPlan.packCredits} créditos Fastoria AI`
                  : (upgradeInfo 
                    ? `Subiendo del ${upgradeInfo.currentPlanName} al ${selectedPlan?.name}` 
                    : `Activando el plan ${selectedPlan?.name}`)}
              </DialogDescription>
            </DialogHeader>
          </div>
          
          <form onSubmit={handleFinalCheckout} className="p-6 space-y-5 bg-card">
            {selectedPlan?.isCreditPack ? (
              <div className="bg-warn/10 border border-warn/20 rounded-lg p-4">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-sm font-semibold text-foreground">Total a Pagar</p>
                    <p className="text-xs text-muted-foreground">Carga inmediata de saldo</p>
                  </div>
                  <span className="text-2xl font-headline font-bold text-foreground tabular-nums">${selectedPlan.packPrice}</span>
                </div>
              </div>
            ) : upgradeInfo && (
              <div className="bg-warn/10 border border-warn/20 rounded-lg p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-4 w-4 text-warn mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Prorrateo de Mejora</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Se te cobrará solo el diferencial por los meses restantes de tu ciclo actual.
                    </p>
                  </div>
                </div>
                <div className="pt-2.5 border-t border-warn/20 flex justify-between items-center">
                  <span className="text-xs font-semibold text-muted-foreground">Diferencial:</span>
                  <span className="text-lg font-bold text-foreground tabular-nums">${upgradeInfo.totalUpgradePrice.toFixed(2)}</span>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <label className="text-xs font-semibold text-foreground">Método de Pago</label>
              <div className="grid gap-2.5">
                {paymentMethods.map(method => (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setSelectedMethodId(method.id)}
                    className={cn(
                      "flex items-center justify-between p-3.5 rounded-sm border transition-[border-color,background-color] duration-150 text-left",
                      selectedMethodId === method.id ? "border-primary bg-primary/5" : "border-border hover:border-foreground/25"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      {method.type === 'mercadopago' ? <QrCode className="h-4 w-4 text-blue-600" /> : <CreditCard className="h-4 w-4 text-muted-foreground" />}
                      <span className="text-sm font-semibold">{method.name}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <Button 
              type="submit"
              disabled={isProcessing}
              className={cn(
                "w-full h-11 text-sm font-semibold text-white tabular-nums",
                selectedPlan?.isCreditPack ? "bg-warn hover:bg-warn/90" : "bg-primary hover:bg-primary/90"
              )}
            >
              {isProcessing ? <Loader2 className="animate-spin h-4 w-4" /> : (
                selectedPlan?.isCreditPack 
                  ? `Pagar $${selectedPlan.packPrice}` 
                  : (upgradeInfo ? `Pagar Diferencial $${upgradeInfo.totalUpgradePrice.toFixed(2)}` : 'Confirmar y Pagar')
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
