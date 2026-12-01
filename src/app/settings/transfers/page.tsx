'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { useAuth } from '@/components/auth-context';
import { collection, query, where } from 'firebase/firestore';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  ArrowLeftRight,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Mail,
  Banknote,
  Hash,
  BookOpen,
  AlertTriangle,
  Inbox,
  Link2,
  Search,
  PackageCheck,
  RefreshCw,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { isCompanyTutorProfile } from '@/domain/company';
import { CorporateRestrictionNotice } from '@/components/company/corporate-restriction-notice';

type TransferStatus = 'pending' | 'approved' | 'rejected';

interface UnconvertedLeadItem {
  leadId: string;
  landingId: string;
  landingTitle: string;
  studentName: string;
  studentEmail: string;
  referidoId: string | null;
  amount: number;
  currency: string;
  providerLabel: string;
  hasPaymentLinkConfigured: boolean;
  isBundle: boolean;
  itemsCount: number;
  createdAtMs: number;
}

const STATUS_CONFIG: Record<TransferStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending: {
    label: 'Pendiente',
    color: 'bg-warn/10 text-warn border-warn/20',
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  approved: {
    label: 'Aprobada',
    color: 'bg-success/10 text-success border-success/20',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
  rejected: {
    label: 'Rechazada',
    color: 'bg-danger/10 text-danger border-danger/20',
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
};

export default function TransfersPage() {
  const db = useFirestore();
  const { user, profile, isLoading: isAuthLoading } = useAuth();
  const { toast } = useToast();

  // Solapa activa: transferencias bancarias vs link de pago (búsqueda de leads)
  const [activeTab, setActiveTab] = useState<'transfers' | 'payment_link'>('transfers');

  // Estado Solapa 1: Transferencias Bancarias
  const [filter, setFilter] = useState<TransferStatus | 'all'>('pending');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    order: any;
    action: 'approve' | 'reject';
  }>({ open: false, order: null, action: 'approve' });

  // Estado Solapa 2: Link de Pago (Alta por Lead)
  const [leadSearch, setLeadSearch] = useState('');
  const [leadItems, setLeadItems] = useState<UnconvertedLeadItem[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsLoadedOnce, setLeadsLoadedOnce] = useState(false);
  const [activateDialog, setActivateDialog] = useState<{
    open: boolean;
    lead: UnconvertedLeadItem | null;
    transactionNumber: string;
  }>({ open: false, lead: null, transactionNumber: '' });
  const [activatingLead, setActivatingLead] = useState(false);

  const isAdmin = profile?.roles?.includes('admin');

  const transfersQuery = useMemoFirebase(() => {
    if (!user?.uid || isAuthLoading || !profile) return null;

    if (isAdmin) {
      return query(collection(db, 'transferOrders'));
    }

    return query(collection(db, 'transferOrders'), where('mentorId', '==', user.uid));
  }, [db, user?.uid, isAdmin, isAuthLoading, profile]);

  const { data: rawOrders, isLoading } = useCollection(transfersQuery);

  const allOrders = useMemo(() => {
    if (!rawOrders) return null;
    return [...rawOrders].sort((a: any, b: any) => {
      const timeA = a.createdAt?.seconds || 0;
      const timeB = b.createdAt?.seconds || 0;
      return timeB - timeA;
    });
  }, [rawOrders]);

  // Solapa 1: únicamente transferencias bancarias (nunca contaminada por links)
  const bankTransferOrders = useMemo(
    () => allOrders?.filter((o: any) => o.paymentMethod !== 'payment_link') ?? null,
    [allOrders],
  );

  // Historial de activaciones por Link de Pago
  const paymentLinkHistory = useMemo(
    () => allOrders?.filter((o: any) => o.paymentMethod === 'payment_link') ?? [],
    [allOrders],
  );

  const orders = filter === 'all'
    ? bankTransferOrders
    : bankTransferOrders?.filter((o: any) => o.status === filter);

  const pendingCount = bankTransferOrders?.filter((o: any) => o.status === 'pending').length ?? 0;

  // Cargar leads no convertidos del tutor cuando entra a la solapa Link de Pago
  const fetchUnconvertedLeads = useCallback(async () => {
    if (!user) return;
    setLeadsLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/payments/link/leads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudieron cargar los leads');
      }
      setLeadItems(Array.isArray(data.items) ? data.items : []);
      setLeadsLoadedOnce(true);
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Error cargando leads',
        description: err instanceof Error ? err.message : 'Intenta nuevamente',
      });
    } finally {
      setLeadsLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    if (activeTab === 'payment_link' && user && !leadsLoadedOnce && !leadsLoading) {
      fetchUnconvertedLeads();
    }
  }, [activeTab, user, leadsLoadedOnce, leadsLoading, fetchUnconvertedLeads]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    if (!q) return leadItems;
    return leadItems.filter(
      (item) =>
        item.studentName.toLowerCase().includes(q) ||
        item.studentEmail.toLowerCase().includes(q) ||
        item.landingTitle.toLowerCase().includes(q),
    );
  }, [leadItems, leadSearch]);

  const handleAction = async (confirmed: boolean) => {
    if (!confirmed) {
      setConfirmDialog({ open: false, order: null, action: 'approve' });
      return;
    }

    const { order, action } = confirmDialog;
    setConfirmDialog({ open: false, order: null, action: 'approve' });
    setProcessingId(order.id);

    try {
      const response = await fetch('/api/payments/transfer/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          action,
          mentorId: order.mentorId,
          approvedBy: user!.uid,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al procesar la transferencia');
      }

      toast({
        title: action === 'approve' ? 'Inscripción activada' : 'Transferencia rechazada',
        description:
          action === 'approve'
            ? `${order.studentName} ya tiene acceso a ${order.pageTitle}.`
            : `La transferencia de ${order.studentName} fue rechazada.`,
      });
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Error al procesar',
        description: e.message,
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleActivateLeadPackage = async () => {
    const lead = activateDialog.lead;
    const txNum = activateDialog.transactionNumber.trim();
    if (!lead || !user) return;

    if (txNum.length < 3) {
      toast({
        variant: 'destructive',
        title: 'Número de transacción requerido',
        description: 'Ingresa el número de transacción del comprobante de pago (mínimo 3 caracteres).',
      });
      return;
    }

    setActivatingLead(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/payments/link/activate-lead', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          landingId: lead.landingId,
          leadId: lead.leadId,
          studentEmail: lead.studentEmail,
          studentName: lead.studentName,
          referidoId: lead.referidoId,
          transactionNumber: txNum,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo activar el paquete de la landing');
      }

      toast({
        title: 'Paquete activado correctamente',
        description: `${lead.studentName} fue inscripto en "${lead.landingTitle}" (Transacción #${txNum}).`,
      });
      setActivateDialog({ open: false, lead: null, transactionNumber: '' });
      // Remover inmediatamente el lead convertido de la lista visible
      setLeadItems((prev) =>
        prev.filter(
          (item) => !(item.studentEmail === lead.studentEmail && item.landingId === lead.landingId),
        ),
      );
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Error al activar',
        description: err instanceof Error ? err.message : 'Intenta nuevamente',
      });
    } finally {
      setActivatingLead(false);
    }
  };

  const openConfirm = (order: any, action: 'approve' | 'reject') => {
    setConfirmDialog({ open: true, order, action });
  };

  if (isCompanyTutorProfile(profile)) {
    return (
      <DashboardLayout>
        <CorporateRestrictionNotice
          feature="Transferencias"
          description="Las transferencias bancarias y liquidaciones de pagos son gestionadas directamente por la empresa titular a la que estás vinculado."
        />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-8 pb-20">
        {/* Header */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
              <ArrowLeftRight className="h-8 w-8 text-primary" />
              Transferencias y Links de Pago
            </h1>
            <p className="text-muted-foreground text-base font-medium mt-1">
              Validá transferencias bancarias o activá el paquete de una landing tras recibir el comprobante de un Link de Pago por WhatsApp.
            </p>
          </div>
          {pendingCount > 0 && (
            <div className="flex items-center gap-3 bg-warn/10 border border-warn/20 rounded-xl px-5 py-3.5">
              <AlertTriangle className="h-5 w-5 text-warn" />
              <div>
                <p className="font-bold text-warn text-sm">
                  {pendingCount} {pendingCount === 1 ? 'transferencia pendiente' : 'transferencias pendientes'}
                </p>
                <p className="text-xs text-warn font-medium">Revisalas y aprobá el acceso</p>
              </div>
            </div>
          )}
        </header>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'transfers' | 'payment_link')}
          className="space-y-6"
        >
          <TabsList className="bg-muted/60 p-1 rounded-xl border border-border h-auto">
            <TabsTrigger
              value="transfers"
              className="rounded-lg px-5 py-2.5 text-xs font-bold uppercase tracking-wider gap-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
            >
              <ArrowLeftRight className="h-4 w-4" />
              Transferencias Bancarias
              {pendingCount > 0 && (
                <span className="bg-warn text-white text-[10px] font-black rounded-full px-2 py-0.5">
                  {pendingCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="payment_link"
              className="rounded-lg px-5 py-2.5 text-xs font-bold uppercase tracking-wider gap-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
            >
              <Link2 className="h-4 w-4" />
              Link de Pago (Alta por Lead)
            </TabsTrigger>
          </TabsList>

          {/* ── SOLAPA 1: TRANSFERENCIAS BANCARIAS ── */}
          <TabsContent value="transfers" className="space-y-6">
            <div className="flex gap-2.5 flex-wrap">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-wider transition-all border',
                    filter === f
                      ? 'bg-foreground text-white border-foreground'
                      : 'bg-white text-muted-foreground border-border hover:border-foreground/30',
                  )}
                >
                  {f === 'all' ? 'Todas' : STATUS_CONFIG[f].label}
                  {f === 'pending' && pendingCount > 0 && (
                    <span className="ml-2 bg-warn text-white text-[10px] font-black rounded-full px-2 py-0.5">
                      {pendingCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <Loader2 className="animate-spin h-9 w-9 text-primary" />
                <p className="font-bold text-muted-foreground uppercase tracking-widest text-xs">Cargando transferencias...</p>
              </div>
            ) : !orders || orders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4 border border-dashed border-border rounded-xl bg-muted/20">
                <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center text-muted-foreground">
                  <Inbox className="h-8 w-8" />
                </div>
                <div className="text-center">
                  <p className="font-bold text-foreground">No hay transferencias aquí</p>
                  <p className="text-xs text-muted-foreground font-medium mt-1">
                    {filter === 'pending'
                      ? 'No tenés transferencias pendientes de aprobación.'
                      : 'No se encontraron transferencias con este filtro.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid gap-4">
                {orders.map((order: any) => {
                  const status = order.status as TransferStatus;
                  const statusConfig = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
                  const isPending = status === 'pending';
                  const isProcessing = processingId === order.id;
                  const createdAt = order.createdAt?.toDate?.()?.toLocaleDateString('es-AR', {
                    day: '2-digit',
                    month: 'long',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  }) ?? '—';

                  return (
                    <Card
                      key={order.id}
                      className={cn(
                        'border rounded-xl overflow-hidden bg-white',
                        isPending ? 'border-warn/30' : 'border-border',
                      )}
                    >
                      <CardContent className="p-6">
                        <div className="flex flex-col lg:flex-row gap-6 items-start lg:items-center justify-between">
                          <div className="flex-1 space-y-4">
                            <div className="flex items-center gap-3 flex-wrap">
                              <Badge
                                className={cn(
                                  'flex items-center gap-1.5 border font-bold text-[10px] uppercase tracking-widest px-3 py-1 rounded-lg',
                                  statusConfig.color,
                                )}
                              >
                                {statusConfig.icon}
                                {statusConfig.label}
                              </Badge>
                              <span className="text-xs text-muted-foreground font-medium">{createdAt}</span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                                  <User className="h-4 w-4 text-muted-foreground" />
                                </div>
                                <div>
                                  <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Alumno</p>
                                  <p className="font-bold text-foreground text-sm">{order.studentName}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                                  <Mail className="h-4 w-4 text-muted-foreground" />
                                </div>
                                <div>
                                  <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Email</p>
                                  <p className="font-bold text-foreground text-sm">{order.studentEmail}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                                  <BookOpen className="h-4 w-4 text-muted-foreground" />
                                </div>
                                <div>
                                  <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Landing / Paquete</p>
                                  <p className="font-bold text-foreground text-sm">{order.pageTitle}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                                  <Banknote className="h-4 w-4 text-primary" />
                                </div>
                                <div>
                                  <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Monto</p>
                                  <p className="font-black text-primary text-base">
                                    ${(order.amount ?? 0).toLocaleString('es-AR')}
                                  </p>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 p-3.5 bg-warn/10 border border-warn/20 rounded-xl">
                              <Hash className="h-4 w-4 text-warn shrink-0" />
                              <div>
                                <p className="text-[10px] text-warn font-bold uppercase tracking-wider">
                                  Código de referencia (verificar en el banco)
                                </p>
                                <p className="font-black text-warn font-mono tracking-widest text-sm">
                                  {order.referenceCode}
                                </p>
                              </div>
                            </div>
                          </div>

                          {isPending && (
                            <div className="flex flex-col gap-2.5 shrink-0 w-full lg:w-auto">
                              <Button
                                onClick={() => openConfirm(order, 'approve')}
                                disabled={isProcessing}
                                className="h-11 px-6 rounded-xl font-bold bg-success hover:bg-success/90 text-white gap-2"
                              >
                                {isProcessing ? (
                                  <Loader2 className="animate-spin h-4 w-4" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4" />
                                )}
                                Aprobar Inscripción
                              </Button>
                              <Button
                                onClick={() => openConfirm(order, 'reject')}
                                disabled={isProcessing}
                                variant="outline"
                                className="h-10 px-6 rounded-xl font-bold text-danger border-danger/30 hover:bg-danger/10 gap-2"
                              >
                                <XCircle className="h-4 w-4" />
                                Rechazar
                              </Button>
                            </div>
                          )}

                          {status === 'approved' && (
                            <div className="flex items-center gap-2 px-4 py-2.5 bg-success/10 border border-success/20 rounded-xl shrink-0">
                              <CheckCircle2 className="h-4 w-4 text-success" />
                              <span className="font-bold text-success text-xs uppercase tracking-wider">Inscripción activa</span>
                            </div>
                          )}

                          {status === 'rejected' && (
                            <div className="flex items-center gap-2 px-4 py-2.5 bg-danger/10 border border-danger/20 rounded-xl shrink-0">
                              <XCircle className="h-4 w-4 text-danger" />
                              <span className="font-bold text-danger text-xs uppercase tracking-wider">Rechazada</span>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── SOLAPA 2: LINK DE PAGO (BÚSQUEDA DE LEADS NO CONVERTIDOS) ── */}
          <TabsContent value="payment_link" className="space-y-6">
            <Card className="border border-border rounded-xl bg-white">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-foreground">Buscar Lead para Activar Paquete de Landing</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Buscá por <strong>Nombre y Apellido</strong> o <strong>Correo electrónico</strong> para ver todas las landings donde la persona fue lead y todavía no es alumna.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={fetchUnconvertedLeads}
                    disabled={leadsLoading}
                    className="gap-2 shrink-0"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', leadsLoading && 'animate-spin')} />
                    Actualizar lista
                  </Button>
                </div>

                <div className="relative">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    type="search"
                    name="payment-link-lead-search"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Filtrar por nombre, apellido o correo del comprador..."
                    className="pl-10 pr-20 h-11 rounded-xl bg-muted/30 border-border text-sm font-medium"
                  />
                  {leadSearch && (
                    <button
                      type="button"
                      onClick={() => setLeadSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-muted"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </CardContent>
            </Card>

            {leadsLoading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <Loader2 className="animate-spin h-8 w-8 text-primary" />
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Consultando leads no convertidos...
                </p>
              </div>
            ) : filteredLeads.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-4 border border-dashed border-border rounded-xl bg-muted/20">
                <div className="w-14 h-14 bg-muted rounded-full flex items-center justify-center text-muted-foreground">
                  <Inbox className="h-7 w-7" />
                </div>
                <div className="text-center max-w-md px-4">
                  <p className="font-bold text-foreground">
                    {leadSearch.trim()
                      ? 'Sin coincidencias para esa búsqueda'
                      : 'No hay leads pendientes de conversión'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {leadSearch.trim()
                      ? 'Verificá que el correo o nombre coincida con el que ingresó el comprador en tu landing.'
                      : 'Cuando un visitante ingrese su nombre y correo en una landing sin convertirse todavía en alumno, aparecerá aquí.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid gap-3">
                {filteredLeads.map((lead) => {
                  const dateLabel = lead.createdAtMs
                    ? new Date(lead.createdAtMs).toLocaleDateString('es-AR', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '—';

                  return (
                    <Card
                      key={`${lead.leadId}_${lead.landingId}`}
                      className="border border-border rounded-xl bg-white"
                    >
                      <CardContent className="p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="text-[10px] font-bold uppercase border-amber-300 bg-amber-50 text-amber-900">
                              <Link2 className="h-3 w-3 mr-1" />
                              {lead.providerLabel}
                            </Badge>
                            {lead.isBundle && (
                              <Badge variant="outline" className="text-[10px] font-bold uppercase border-primary/30 bg-primary/5 text-primary">
                                Combo ({lead.itemsCount} productos)
                              </Badge>
                            )}
                            <span className="text-[11px] text-muted-foreground">Lead registrado: {dateLabel}</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                            <div>
                              <p className="text-[10px] uppercase font-bold text-muted-foreground">Nombre y Apellido</p>
                              <p className="text-sm font-bold text-foreground">{lead.studentName}</p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase font-bold text-muted-foreground">Correo Electrónico</p>
                              <p className="text-sm font-medium text-foreground break-all">{lead.studentEmail}</p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase font-bold text-muted-foreground">Landing / Paquete</p>
                              <p className="text-sm font-bold text-primary">{lead.landingTitle}</p>
                              <p className="text-xs font-semibold text-muted-foreground">
                                {lead.currency} ${lead.amount.toLocaleString('es-AR')}
                              </p>
                            </div>
                          </div>
                        </div>

                        <Button
                          onClick={() =>
                            setActivateDialog({
                              open: true,
                              lead,
                              transactionNumber: '',
                            })
                          }
                          className="h-11 px-5 rounded-xl font-bold gap-2 shrink-0 w-full lg:w-auto"
                        >
                          <PackageCheck className="h-4 w-4" />
                          Adquirir paquete de la landing
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Historial de altas realizadas por Link de Pago */}
            {paymentLinkHistory.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-border">
                <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                  Últimas activaciones registradas por Link de Pago ({paymentLinkHistory.length})
                </h3>
                <div className="grid gap-3">
                  {paymentLinkHistory.map((order: any) => {
                    const approvedDate = order.createdAt?.toDate?.()?.toLocaleDateString('es-AR', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    }) ?? '—';
                    return (
                      <Card key={order.id} className="border border-border rounded-xl bg-muted/20">
                        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge className="bg-success/10 text-success border border-success/20 text-[10px] font-bold">
                                <CheckCircle2 className="h-3 w-3 mr-1" /> Activado
                              </Badge>
                              <span className="font-bold text-foreground">{order.studentName}</span>
                              <span className="text-muted-foreground">({order.studentEmail})</span>
                            </div>
                            <p className="text-muted-foreground">
                              Landing: <strong className="text-foreground">{order.pageTitle}</strong> · {order.currency || 'ARS'} ${(order.amount ?? 0).toLocaleString('es-AR')} · {approvedDate}
                            </p>
                          </div>
                          <div className="bg-white border border-border rounded-lg px-3 py-1.5 font-mono text-xs font-bold text-foreground shrink-0">
                            Transacción: {order.transactionNumber || order.referenceCode}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Diálogo confirmación Transferencia Bancaria */}
      <Dialog open={confirmDialog.open} onOpenChange={(open) => !open && handleAction(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="space-y-3">
            <div
              className={cn(
                'w-14 h-14 rounded-xl flex items-center justify-center mx-auto',
                confirmDialog.action === 'approve'
                  ? 'bg-success/15 text-success'
                  : 'bg-danger/15 text-danger',
              )}
            >
              {confirmDialog.action === 'approve' ? (
                <CheckCircle2 className="h-7 w-7" />
              ) : (
                <XCircle className="h-7 w-7" />
              )}
            </div>
            <DialogTitle className="text-xl font-black text-center">
              {confirmDialog.action === 'approve'
                ? '¿Confirmar el pago?'
                : '¿Rechazar esta transferencia?'}
            </DialogTitle>
            <DialogDescription className="text-center text-muted-foreground font-medium">
              {confirmDialog.action === 'approve' ? (
                <>
                  Verificá que el monto de{' '}
                  <strong className="text-foreground">
                    ${(confirmDialog.order?.amount ?? 0).toLocaleString('es-AR')}
                  </strong>{' '}
                  fue acreditado con el código{' '}
                  <strong className="text-warn font-mono">
                    {confirmDialog.order?.referenceCode}
                  </strong>
                  . Luego de aprobar, el alumno recibirá acceso inmediato.
                </>
              ) : (
                <>
                  La transferencia de{' '}
                  <strong className="text-foreground">{confirmDialog.order?.studentName}</strong> será
                  rechazada. El alumno NO recibirá acceso al curso.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col gap-2 mt-4">
            <Button
              onClick={() => handleAction(true)}
              className={cn(
                'w-full h-11 rounded-xl font-bold',
                confirmDialog.action === 'approve'
                  ? 'bg-success hover:bg-success/90 text-white'
                  : 'bg-danger hover:bg-danger/90 text-white',
              )}
            >
              {confirmDialog.action === 'approve' ? 'Sí, aprobar inscripción' : 'Sí, rechazar'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => handleAction(false)}
              className="text-muted-foreground font-semibold"
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo Activar Paquete por Link de Pago (solicita Número de Transacción) */}
      <Dialog
        open={activateDialog.open}
        onOpenChange={(open) =>
          !open && !activatingLead && setActivateDialog({ open: false, lead: null, transactionNumber: '' })
        }
      >
        <DialogContent className="max-w-md">
          <DialogHeader className="space-y-2">
            <DialogTitle className="text-xl font-black">Activar Paquete de Landing</DialogTitle>
            <DialogDescription>
              Ingresá el número de transacción del comprobante recibido por WhatsApp para inscribir al alumno en todos los cursos y mentorías de esta landing.
            </DialogDescription>
          </DialogHeader>

          {activateDialog.lead && (
            <div className="space-y-4 py-2">
              <div className="p-3.5 rounded-xl border border-border bg-muted/30 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground font-semibold">Alumno</span>
                  <span className="font-bold text-foreground">{activateDialog.lead.studentName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground font-semibold">Correo</span>
                  <span className="font-medium text-foreground">{activateDialog.lead.studentEmail}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground font-semibold">Landing</span>
                  <span className="font-bold text-primary text-right">{activateDialog.lead.landingTitle}</span>
                </div>
                <div className="flex justify-between gap-2 pt-1 border-t border-border">
                  <span className="text-muted-foreground font-semibold">Monto</span>
                  <span className="font-black text-foreground">
                    {activateDialog.lead.currency} ${activateDialog.lead.amount.toLocaleString('es-AR')}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="txNumber" className="text-xs font-bold uppercase text-muted-foreground">
                  Número de Transacción del Pago *
                </Label>
                <Input
                  id="txNumber"
                  autoFocus
                  value={activateDialog.transactionNumber}
                  onChange={(e) =>
                    setActivateDialog((prev) => ({ ...prev, transactionNumber: e.target.value }))
                  }
                  placeholder="Ej: 482910 / nro. de cupón o autorización"
                  className="h-11 font-mono font-bold"
                />
                <p className="text-[11px] text-muted-foreground">
                  Quedará registrado como respaldo contable y evita usar el mismo comprobante dos veces.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              disabled={activatingLead}
              onClick={() => setActivateDialog({ open: false, lead: null, transactionNumber: '' })}
              className="rounded-xl font-semibold"
            >
              Cancelar
            </Button>
            <Button
              disabled={activatingLead || activateDialog.transactionNumber.trim().length < 3}
              onClick={handleActivateLeadPackage}
              className="rounded-xl font-bold gap-2 bg-success hover:bg-success/90 text-white"
            >
              {activatingLead ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirmar y Activar Acceso
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
