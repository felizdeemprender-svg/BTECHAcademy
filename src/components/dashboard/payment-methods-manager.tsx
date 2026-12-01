'use client';

import { useState } from 'react';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import { useAuth } from '@/components/auth-context';
import { hasValidTutorWhatsapp } from '@/domain/commerce/adapters/payment-link-adapter';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc, deleteDoc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { 
  Plus, 
  Trash2, 
  Pencil, 
  Save, 
  Loader2, 
  CreditCard, 
  ShieldCheck, 
  Wallet,
  Settings2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  ExternalLink,
  Link2
} from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';

interface PaymentMethodsManagerProps {
  title: React.ReactNode;
  description: string;
  collectionPath: string;
  infoCards: {
    icon: React.ReactNode;
    title: string;
    description: string;
    color: 'emerald' | 'indigo' | 'amber';
  }[];
}

export function PaymentMethodsManager({ title, description, collectionPath, infoCards }: PaymentMethodsManagerProps) {
  const db = useFirestore();
  const { profile } = useAuth();
  const { toast } = useToast();
  const tutorHasWhatsapp = hasValidTutorWhatsapp(profile);
  const [loading, setLoading] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  
  // Dialogs
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingMethod, setEditingMethod] = useState<any>(null);

  const methodsQuery = useMemoFirebase(() => {
    if (!collectionPath) return null;
    return query(collection(db, collectionPath), orderBy('createdAt', 'desc'));
  }, [db, collectionPath]);
  
  const { data: methods, isLoading: methodsLoading } = useCollection(methodsQuery);

  const [formData, setFormData] = useState({
    name: '',
    type: 'mercadopago',
    isActive: true,
    capabilities: {
      directPayment: true,
      subscription: false
    },
    config: {
      publicKey: '',
      accessToken: '',
      clientId: '',
      clientSecret: '',
      secretKey: '',
      webhookSecret: '',
      currency: 'usd',
      sellerId: '',
      alias: '',
      cbu: '',
      bankName: '',
      titularName: '',
      providerLabel: '',
      instructions: '',
      scope: 'LOCAL'
    }
  });

  const handleOpenDialog = (method: any = null) => {
    if (method) {
      setEditingMethod(method);
      setFormData({
        name: method.name,
        type: method.type || 'mercadopago',
        isActive: method.isActive ?? true,
        capabilities: {
          directPayment: method.capabilities?.directPayment ?? true,
          subscription: method.capabilities?.subscription ?? false
        },
        config: {
          publicKey: method.config?.publicKey || '',
          accessToken: method.config?.accessToken || '',
          clientId: method.config?.clientId || '',
          clientSecret: method.config?.clientSecret || '',
          secretKey: method.config?.secretKey || '',
          webhookSecret: method.config?.webhookSecret || '',
          currency: method.config?.currency || 'usd',
          sellerId: method.config?.sellerId || '',
          alias: method.config?.alias || '',
          cbu: method.config?.cbu || '',
          bankName: method.config?.bankName || '',
          titularName: method.config?.titularName || '',
          providerLabel: method.config?.providerLabel || '',
          instructions: method.config?.instructions || '',
          scope: method.config?.scope || 'LOCAL'
        }
      });
    } else {
      setEditingMethod(null);
      setFormData({ 
        name: '', 
        type: 'mercadopago', 
        isActive: true,
        capabilities: { directPayment: true, subscription: false },
        config: { publicKey: '', accessToken: '', clientId: '', clientSecret: '', secretKey: '', webhookSecret: '', currency: 'usd', sellerId: '', alias: '', cbu: '', bankName: '', titularName: '', providerLabel: '', instructions: '', scope: 'LOCAL' } 
      });
    }
    setIsDialogOpen(true);
  };

  const handleSaveMethod = async () => {
    if (!formData.name) {
      toast({ variant: 'destructive', title: 'Faltan datos', description: 'El nombre descriptivo es obligatorio.' });
      return;
    }
    
    if (formData.type === 'mercadopago' && (!formData.config.publicKey || !formData.config.accessToken)) {
      toast({ variant: 'destructive', title: 'Credenciales incompletas', description: 'Public Key y Access Token son obligatorios para Mercado Pago.' });
      return;
    }

    if (formData.type === 'getnet' && (!formData.config.clientId || !formData.config.clientSecret || !formData.config.sellerId)) {
      toast({ variant: 'destructive', title: 'Credenciales incompletas', description: 'Client ID, Client Secret y Seller ID son obligatorios para Getnet.' });
      return;
    }

    if (formData.type === 'stripe' && (!formData.config.secretKey)) {
      toast({ variant: 'destructive', title: 'Credenciales incompletas', description: 'Secret Key es obligatoria para Stripe.' });
      return;
    }

    if (formData.type === 'payment_link' && !tutorHasWhatsapp) {
      toast({
        variant: 'destructive',
        title: 'WhatsApp requerido',
        description: 'Debes configurar tu número de WhatsApp en tu Perfil (/settings) antes de habilitar un Link de Pago.',
      });
      return;
    }

    setLoading(true);
    const methodId = editingMethod?.id || `pm_${Math.random().toString(36).substring(2, 9)}`;
    const methodRef = doc(db, collectionPath, methodId);
    
    const methodData = {
      ...formData,
      id: methodId,
      updatedAt: serverTimestamp(),
      createdAt: editingMethod?.createdAt || serverTimestamp()
    };

    try {
      await setDoc(methodRef, methodData, { merge: true });
      toast({ title: editingMethod ? 'Método actualizado' : 'Método de cobro creado' });
      setIsDialogOpen(false);
    } catch (e) {
      console.error("[PaymentMethodsManager] Error al guardar:", e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar la configuración.' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteMethod = (id: string) => {
    if (!confirm('¿Estás seguro de que deseas eliminar este método de cobro?')) return;
    
    deleteDoc(doc(db, collectionPath, id))
      .then(() => toast({ title: 'Método eliminado' }))
      .catch(() => toast({ variant: 'destructive', title: 'Error', description: 'No se pudo eliminar.' }));
  };

  const toggleMethodStatus = async (method: any) => {
    const methodRef = doc(db, collectionPath, method.id);
    try {
      await setDoc(methodRef, { isActive: !method.isActive }, { merge: true });
      toast({ title: `Método ${!method.isActive ? 'activado' : 'desactivado'}` });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Error al cambiar estado' });
    }
  };

  const colorStyles = {
    emerald: { bg: 'bg-success/10', border: 'border-success/15', iconBg: 'bg-success', iconShadow: 'shadow-success/20', textHeading: 'text-success', textMuted: 'text-success' },
    indigo: { bg: 'bg-primary/10', border: 'border-primary/15', iconBg: 'bg-primary', iconShadow: 'shadow-primary/20', textHeading: 'text-foreground', textMuted: 'text-primary' },
    amber: { bg: 'bg-warn/10', border: 'border-warn/15', iconBg: 'bg-warn', iconShadow: 'shadow-warn/20', textHeading: 'text-warn', textMuted: 'text-warn' },
  };

  return (
    <div className="space-y-8 pb-20">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <h1 className="text-4xl font-black text-foreground tracking-tight flex items-center gap-3">
            {title}
          </h1>
          <p className="text-muted-foreground text-lg font-medium">{description}</p>
        </div>
        <Button onClick={() => handleOpenDialog()} className="h-14 px-8 rounded-2xl font-bold bg-foreground text-white flex items-center gap-2 hover:scale-105 transition-all">
          <Plus className="h-5 w-5" /> Añadir Método
        </Button>
      </header>

      {/* Guía rápida */}
      <div className="grid md:grid-cols-3 gap-6">
        {infoCards.map((card, idx) => {
          const style = colorStyles[card.color];
          return (
            <div key={idx} className={cn(style.bg, style.border, "border p-6 rounded-3xl flex items-start gap-4")}>
              <div className={cn(style.iconBg, style.iconShadow, "w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-lg")}>
                {card.icon}
              </div>
              <div>
                <p className={cn(style.textHeading, "font-black text-sm")}>{card.title}</p>
                <p className={cn(style.textMuted, "text-xs font-medium")}>{card.description}</p>
              </div>
            </div>
          );
        })}
      </div>

      <Card className="rounded-lg overflow-hidden bg-white">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
            <TableHeader className="bg-muted/80">
              <TableRow className="border-none">
                <TableHead className="py-6 px-10 text-muted-foreground uppercase tracking-widest text-[10px] font-black">Plataforma / Nombre</TableHead>
                <TableHead className="py-6 text-muted-foreground uppercase tracking-widest text-[10px] font-black">Estado</TableHead>
                <TableHead className="py-6 text-muted-foreground uppercase tracking-widest text-[10px] font-black">Detalles</TableHead>
                <TableHead className="py-6 px-10 text-muted-foreground uppercase tracking-widest text-[10px] font-black text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {methodsLoading ? (
                <TableRow><TableCell colSpan={4} className="py-24 text-center">
                  <Loader2 className="animate-spin h-10 w-10 text-primary mx-auto mb-4" />
                  <p className="font-black text-muted-foreground uppercase tracking-widest text-xs">Sincronizando pasarelas...</p>
                </TableCell></TableRow>
              ) : methods?.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="py-24 text-center">
                  <div className="max-w-xs mx-auto space-y-4">
                    <div className="w-20 h-20 bg-muted rounded-full flex items-center justify-center mx-auto text-border">
                      <CreditCard className="h-10 w-10" />
                    </div>
                    <div>
                      <p className="font-black text-foreground">No hay métodos configurados</p>
                      <p className="text-xs text-muted-foreground font-medium leading-relaxed">Configura al menos un método de cobro.</p>
                    </div>
                    <Button onClick={() => handleOpenDialog()} variant="outline" className="rounded-xl font-bold border-2">Añadir el primero</Button>
                  </div>
                </TableCell></TableRow>
              ) : methods?.map((method) => (
                <TableRow key={method.id} className="hover:bg-muted/50 transition-colors border-b border-muted">
                  <TableCell className="px-10 py-8">
                    <div className="flex items-center gap-5">
                      <div className={cn(
                        "w-14 h-14 rounded-2xl flex items-center justify-center transition-colors",
                        method.isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                      )}>
                        {method.type === 'mercadopago' ? <Wallet className="h-7 w-7" /> : method.type === 'payment_link' ? <Link2 className="h-7 w-7" /> : <CreditCard className="h-7 w-7" />}
                      </div>
                      <div>
                        <p className="font-black text-lg text-foreground">{method.name}</p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          <Badge variant="outline" className="text-[9px] uppercase font-black text-muted-foreground border-border">
                            {method.type === 'mercadopago' ? 'Mercado Pago' : method.type === 'getnet' ? 'Getnet' : method.type === 'stripe' ? 'Stripe' : method.type === 'payment_link' ? 'Link de Pago' : 'Transferencia'}
                          </Badge>
                          {method.type === 'stripe' || (method.type === 'payment_link' && method.config?.scope === 'GLOBAL') ? (
                            <Badge variant="outline" className="text-[9px] uppercase font-black text-violet-600 border-violet-200 bg-violet-50">
                              Internacional (LATAM / Global)
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[9px] uppercase font-black text-sky-600 border-sky-200 bg-sky-50">
                              Nacional (Argentina / ARS)
                            </Badge>
                          )}
                          {method.capabilities?.directPayment && (
                            <Badge variant="outline" className="text-[9px] uppercase font-black text-primary border-primary/20 bg-primary/5">
                              Único
                            </Badge>
                          )}
                          {method.capabilities?.subscription && (
                            <Badge variant="outline" className="text-[9px] uppercase font-black text-success border-success/20 bg-success/5">
                              Suscripción
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Switch 
                        checked={method.isActive} 
                        onCheckedChange={() => toggleMethodStatus(method)}
                      />
                      <span className={cn(
                        "text-[10px] font-black uppercase tracking-widest",
                        method.isActive ? "text-success" : "text-muted-foreground"
                      )}>
                        {method.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-[10px] text-muted-foreground font-bold">
                    {method.type === 'mercadopago' ? (
                      <div className="flex flex-col gap-1">
                        <span className="flex items-center gap-1"><KeyRound className="h-3 w-3" /> {method.config?.publicKey?.substring(0, 15)}...</span>
                      </div>
                    ) : method.type === 'payment_link' ? (
                      <span>{method.config?.providerLabel || 'URL configurable en cada Landing'}</span>
                    ) : (
                      <span>{method.config?.alias || method.config?.cbu || 'Sin datos'}</span>
                    )}
                  </TableCell>
                  <TableCell className="px-10 text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => handleOpenDialog(method)} className="h-12 w-12 rounded-2xl hover:bg-muted text-muted-foreground">
                        <Pencil className="h-5 w-5" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDeleteMethod(method.id)} className="h-12 w-12 rounded-2xl hover:bg-danger/10 text-danger">
                        <Trash2 className="h-5 w-5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
           </Table>
          </div>
         </CardContent>
      </Card>

      {/* Dialog: ABM */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="mw-2xl">
          <div className="relative overflow-hidden px-8 pt-8">
             <div className="relative z-10 space-y-2">
               <DialogHeader>
                 <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center text-primary mb-4 backdrop-blur-sm border border-primary/10">
                   <Settings2 className="h-8 w-8" />
                 </div>
                 <DialogTitle className="text-3xl font-black">{editingMethod ? 'Editar Configuración' : 'Nueva Pasarela'}</DialogTitle>
                 <DialogDescription className="text-muted-foreground font-medium">
                   Configura los parámetros globales para el cobro.
                 </DialogDescription>
               </DialogHeader>
             </div>
             <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full -mr-32 -mt-32 blur-3xl" />
          </div>
          
          <form onSubmit={(e) => { e.preventDefault(); handleSaveMethod(); }} className="p-10 space-y-8 bg-white max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-3">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Nombre Descriptivo</Label>
                <Input 
                  value={formData.name} 
                  onChange={e => setFormData({...formData, name: e.target.value})} 
                  placeholder="Ej: Mercado Pago Personal" 
                  className="bg-muted border-none px-6 font-bold text-foreground"
                 size="xl" />
              </div>
              <div className="space-y-3">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Pasarela / Plataforma</Label>
                <Select 
                  value={formData.type} 
                  onValueChange={(val) => setFormData({...formData, type: val})}
                >
                  <SelectTrigger size="xl" className="bg-muted border-none px-6 font-bold text-foreground">
                    <SelectValue placeholder="Seleccionar plataforma" />
                  </SelectTrigger>
                  <SelectContent className="border-none">
                    <SelectItem value="mercadopago" className="font-bold py-3">Mercado Pago (Argentina - ARS)</SelectItem>
                    <SelectItem value="getnet" className="font-bold py-3">Getnet Santander (Argentina - ARS)</SelectItem>
                    <SelectItem value="transfer" className="font-bold py-3">Transferencia CBU/CVU (Argentina - ARS)</SelectItem>
                    <SelectItem value="payment_link" className="font-bold py-3">Link de Pago Externo (Getnet Link & Pay, Nave, Ualá, MP Link)</SelectItem>
                    <SelectItem value="stripe" className="font-bold py-3">Stripe (Internacional - México, Colombia, Chile, Perú, Global)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Banner explicativo de ámbito territorial */}
            {formData.type === 'stripe' ? (
              <div className="p-4 bg-violet-50 border border-violet-200 rounded-2xl text-xs text-violet-900 flex items-start gap-3">
                <Info className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Cobros Internacionales:</strong> Stripe te permite recibir pagos con tarjeta de crédito y débito de alumnos en México, Colombia, Chile, Perú, EE.UU. y todo el mundo, cobrando en USD. Si no configuras Stripe, los visitantes internacionales verán tu curso pero el checkout les indicará que coordinen directamente contigo por WhatsApp.
                </p>
              </div>
            ) : formData.type === 'payment_link' ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-950 flex items-start gap-3">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-2 leading-relaxed">
                  <p>
                    <strong>Link de Pago por Landing:</strong> No requiere claves de API. Al activar este medio aquí, podrás pegar el enlace específico (ej. Getnet Link &amp; Pay, Nave, Ualá Bis o MP) dentro de cada Landing Page. El alumno verá el aviso de enviar su comprobante a tu WhatsApp con Nombre y Correo, y podrás darle acceso en 1 clic desde Transferencias &gt; Link de Pago.
                  </p>
                  {!tutorHasWhatsapp && (
                    <p className="text-danger font-bold">
                      Requisito obligatorio faltante: no tienes un número de WhatsApp cargado en tu perfil. Configúralo primero en{' '}
                      <a href="/settings" className="underline">Configuración de Perfil</a> para poder habilitar un Link de Pago.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 bg-sky-50 border border-sky-200 rounded-2xl text-xs text-sky-900 flex items-start gap-3">
                <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Cobros Domésticos en Argentina:</strong> Esta pasarela opera exclusivamente en pesos argentinos (ARS) para alumnos dentro de Argentina, liquidando directamente en tu cuenta bancaria local sin retenciones de comercio exterior.
                </p>
              </div>
            )}

            {formData.type === 'mercadopago' ? (
              <div className="p-8 bg-primary/10/50 rounded-lg border border-primary/15 space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  <span className="text-xs font-black uppercase tracking-widest text-foreground">Credenciales Mercado Pago</span>
                </div>
                
                <div className="space-y-3">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Public Key</Label>
                  <Input 
                    value={formData.config.publicKey} 
                    onChange={e => setFormData({...formData, config: { ...formData.config, publicKey: e.target.value }})} 
                    placeholder="APP_USR-..." 
                    className="bg-white border-none px-6 font-mono text-xs shadow-sm"
                   size="xl" />
                </div>

                <div className="space-y-3 relative">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Access Token (Privado)</Label>
                  <div className="relative">
                    <Input 
                      type={showSecret ? "text" : "password"}
                      value={formData.config.accessToken} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, accessToken: e.target.value }})} 
                      placeholder="APP_USR-..." 
                      className="bg-white border-none px-6 font-mono text-xs pr-14 shadow-sm"
                     size="xl" />
                    <button 
                      type="button"
                      onClick={() => setShowSecret(!showSecret)}
                      className="absolute right-5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary transition-colors"
                    >
                      {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                
                <Accordion type="single" collapsible className="w-full bg-white/50 rounded-xl px-4 border border-primary/15 mt-4">
                  <AccordionItem value="1" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-primary text-xs">1. Panel de Desarrolladores</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Crea una Aplicación en el <a href="https://www.mercadopago.com.ar/developers/panel/credentials" target="_blank" className="text-primary font-bold inline-flex items-center gap-1 hover:underline">Panel de Desarrolladores de MP <ExternalLink className="h-3 w-3" /></a> y asegúrate de activar las credenciales de Producción.</p>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="2" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-primary text-xs">2. Configuración de Webhooks</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Para que tu plataforma sepa cuándo un alumno pagó, debes ir a <strong>Notificaciones → Webhooks</strong> en tu App de MP y registrar la siguiente URL:</p>
                      <code className="block bg-white p-2 rounded border text-[10px]">https://tudominio.com/api/webhooks/mercadopago</code>
                      <p>Asegúrate de suscribirte a los eventos <code>payment</code> y <code>subscription_preapproval</code>.</p>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="3" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-primary text-xs">3. Tasas y Plazos</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Recuerda ajustar en tu cuenta principal de MP los plazos de liberación de dinero (Ej: "En el momento" vs "14 días") para gestionar las comisiones de procesamiento a tu gusto.</p>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </div>
            ) : formData.type === 'getnet' ? (
              <div className="p-8 bg-danger/10/50 rounded-lg border border-danger/15 space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <ShieldCheck className="h-5 w-5 text-danger" />
                  <span className="text-xs font-black uppercase tracking-widest text-danger">Credenciales Getnet (API Global)</span>
                </div>
                
                <div className="space-y-3">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Seller ID</Label>
                  <Input 
                    value={formData.config.sellerId} 
                    onChange={e => setFormData({...formData, config: { ...formData.config, sellerId: e.target.value }})} 
                    placeholder="Tu Seller ID asignado por Getnet" 
                    className="bg-white border-none px-6 font-mono text-xs shadow-sm"
                   size="xl" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Client ID</Label>
                    <Input 
                      value={formData.config.clientId} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, clientId: e.target.value }})} 
                      placeholder="Identificador de cliente" 
                      className="bg-white border-none px-6 font-mono text-xs shadow-sm"
                     size="xl" />
                  </div>

                  <div className="space-y-3 relative">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Client Secret</Label>
                    <div className="relative">
                      <Input 
                        type={showSecret ? "text" : "password"}
                        value={formData.config.clientSecret} 
                        onChange={e => setFormData({...formData, config: { ...formData.config, clientSecret: e.target.value }})} 
                        placeholder="Secreto de integración" 
                        className="bg-white border-none px-6 font-mono text-xs pr-14 shadow-sm"
                       size="xl" />
                      <button 
                        type="button"
                        onClick={() => setShowSecret(!showSecret)}
                        className="absolute right-5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-danger transition-colors"
                      >
                        {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>
                
                <Accordion type="single" collapsible className="w-full bg-white/50 rounded-xl px-4 border border-danger/15 mt-4">
                  <AccordionItem value="1" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-danger text-xs">1. Portal de Integración</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Consulta la documentación oficial en <a href="https://docs.globalgetnet.com/" target="_blank" className="text-danger font-bold inline-flex items-center gap-1 hover:underline">Getnet Docs <ExternalLink className="h-3 w-3" /></a>.</p>
                      <p>Accede al panel de clientes en <a href="https://portal.globalgetnet.com/" target="_blank" className="text-danger font-bold inline-flex items-center gap-1 hover:underline">Getnet Portal <ExternalLink className="h-3 w-3" /></a>.</p>
                      <p>Tu <strong>Seller ID</strong> es tu número de Afiliación comercial. Las credenciales de API (Client ID y Client Secret) se solicitan al soporte técnico de e-commerce (consultasecommerce@getnet.com.ar).</p>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="2" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-danger text-xs">2. Callbacks y Webhooks</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Debes informar al soporte técnico de Getnet que apunten los callbacks de aprobación asíncrona hacia:</p>
                      <code className="block bg-white p-2 rounded border text-[10px]">https://tudominio.com/api/webhooks/getnet</code>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </div>
            ) : formData.type === 'stripe' ? (
              <div className="p-8 bg-indigo-500/10 rounded-lg border border-indigo-500/15 space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <ShieldCheck className="h-5 w-5 text-indigo-500" />
                  <span className="text-xs font-black uppercase tracking-widest text-indigo-500">Credenciales Stripe (Global)</span>
                </div>

                <div className="space-y-3">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Publishable Key (pk_live_... o pk_test_...)</Label>
                  <Input 
                    value={formData.config.publicKey} 
                    onChange={e => setFormData({...formData, config: { ...formData.config, publicKey: e.target.value }})} 
                    placeholder="pk_live_..." 
                    className="bg-white border-none px-6 font-mono text-xs shadow-sm"
                    size="xl" 
                  />
                </div>
                
                <div className="space-y-3 relative">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Secret Key (sk_live_... o sk_test_...)</Label>
                  <div className="relative">
                    <Input 
                      type={showSecret ? "text" : "password"}
                      value={formData.config.secretKey} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, secretKey: e.target.value }})} 
                      placeholder="sk_live_..." 
                      className="bg-white border-none px-6 font-mono text-xs pr-14 shadow-sm"
                     size="xl" />
                    <button 
                      type="button"
                      onClick={() => setShowSecret(!showSecret)}
                      className="absolute right-5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-indigo-500 transition-colors"
                    >
                      {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-3 relative">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1 flex items-center gap-2">Webhook Secret (whsec_...) (Opcional)</Label>
                  <div className="relative">
                    <Input 
                      type={showSecret ? "text" : "password"}
                      value={formData.config.webhookSecret} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, webhookSecret: e.target.value }})} 
                      placeholder="whsec_..." 
                      className="bg-white border-none px-6 font-mono text-xs pr-14 shadow-sm"
                     size="xl" />
                  </div>
                  <p className="text-[10px] text-muted-foreground font-medium ml-1">Requerido para validar eventos en modo Producción de forma segura.</p>
                </div>

                <div className="space-y-3">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Divisa de Cobro (ISO 3 Letras)</Label>
                  <Select 
                    value={formData.config.currency || 'usd'} 
                    onValueChange={(val) => setFormData({...formData, config: { ...formData.config, currency: val }})}
                  >
                    <SelectTrigger className="bg-white border-none px-6 font-bold text-foreground shadow-sm h-12">
                      <SelectValue placeholder="usd" />
                    </SelectTrigger>
                    <SelectContent className="border-none">
                      <SelectItem value="usd" className="font-bold py-3">Dólares (USD)</SelectItem>
                      <SelectItem value="eur" className="font-bold py-3">Euros (EUR)</SelectItem>
                      <SelectItem value="mxn" className="font-bold py-3">Pesos Mexicanos (MXN)</SelectItem>
                      <SelectItem value="ars" className="font-bold py-3">Pesos Argentinos (ARS)</SelectItem>
                      <SelectItem value="cop" className="font-bold py-3">Pesos Colombianos (COP)</SelectItem>
                      <SelectItem value="clp" className="font-bold py-3">Pesos Chilenos (CLP)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <Accordion type="single" collapsible className="w-full bg-white/50 rounded-xl px-4 border border-indigo-500/15 mt-4">
                  <AccordionItem value="1" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-indigo-500 text-xs">1. Claves Live vs Test</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Ve a <a href="https://dashboard.stripe.com/apikeys" target="_blank" className="text-indigo-500 font-bold inline-flex items-center gap-1 hover:underline">Stripe Dashboard <ExternalLink className="h-3 w-3" /></a>. Si quieres hacer cobros reales, apaga el interruptor "Test mode" antes de copiar tu clave (que empezará con <code>sk_live_</code>).</p>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="2" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-indigo-500 text-xs">2. Configurar Webhooks de Stripe</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>En el panel de Stripe, ve a <strong>Developers → Webhooks</strong> y agrega este endpoint:</p>
                      <code className="block bg-white p-2 rounded border text-[10px]">https://tudominio.com/api/webhooks/stripe</code>
                      <p>Selecciona los eventos <code>checkout.session.completed</code> e <code>invoice.paid</code>. Al guardar, se te dará un <strong>Signing Secret</strong> (<code>whsec_...</code>) que debes pegar en el campo "Webhook Secret" arriba para garantizar la seguridad.</p>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="3" className="border-b-0">
                    <AccordionTrigger className="hover:no-underline font-bold text-indigo-500 text-xs">3. Experiencia de Compra</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                      <p>Esta pasarela redireccionará a tus alumnos a una página segura alojada por Stripe (Stripe Checkout) que se adaptará automáticamente a su idioma y divisa local.</p>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </div>
            ) : formData.type === 'payment_link' ? (
              <div className="p-8 bg-amber-50/40 rounded-lg border border-amber-200/80 space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <Link2 className="h-5 w-5 text-amber-700" />
                  <span className="text-xs font-black uppercase tracking-widest text-amber-800">Configuración General de Link de Pago</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Etiqueta visible al alumno (opcional)</Label>
                    <Input
                      value={formData.config.providerLabel}
                      onChange={e => setFormData({ ...formData, config: { ...formData.config, providerLabel: e.target.value } })}
                      placeholder="Ej: Getnet Link & Pay (Tarjeta / Cuotas)"
                      className="bg-white border-none px-6 font-bold shadow-sm"
                      size="xl"
                    />
                  </div>
                  <div className="space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Alcance Geográfico</Label>
                    <Select
                      value={formData.config.scope || 'LOCAL'}
                      onValueChange={(val) => setFormData({ ...formData, config: { ...formData.config, scope: val } })}
                    >
                      <SelectTrigger className="bg-white border-none px-6 font-bold text-foreground shadow-sm h-12">
                        <SelectValue placeholder="LOCAL" />
                      </SelectTrigger>
                      <SelectContent className="border-none">
                        <SelectItem value="LOCAL" className="font-bold py-3">Nacional (Argentina - ARS)</SelectItem>
                        <SelectItem value="GLOBAL" className="font-bold py-3">Internacional / Global (USD o ARS)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-3">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Instrucciones para el comprador (opcional)</Label>
                  <Input
                    value={formData.config.instructions}
                    onChange={e => setFormData({ ...formData, config: { ...formData.config, instructions: e.target.value } })}
                    placeholder="Ej: Al terminar el pago en Getnet, vuelve aquí e informa tu número de cupón o comprobante."
                    className="bg-white border-none px-6 font-medium shadow-sm"
                    size="xl"
                  />
                  <p className="text-[10px] text-muted-foreground font-medium ml-1">
                    La URL concreta del link de pago (ej. https://www.globalgetnet.com/get-link-and-pay/...) se carga en cada Landing Page.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-8 bg-success/10/50 rounded-lg border border-success/15 space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <ShieldCheck className="h-5 w-5 text-success" />
                  <span className="text-xs font-black uppercase tracking-widest text-success">Datos Bancarios</span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Titular de la Cuenta</Label>
                    <Input 
                      value={formData.config.titularName} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, titularName: e.target.value }})} 
                      placeholder="Nombre Completo" 
                      className="bg-white border-none px-6 font-bold shadow-sm"
                     size="xl" />
                  </div>
                  <div className="space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Banco / Entidad</Label>
                    <Input 
                      value={formData.config.bankName} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, bankName: e.target.value }})} 
                      placeholder="Ej: Banco Galicia o Brubank" 
                      className="bg-white border-none px-6 font-bold shadow-sm"
                     size="xl" />
                  </div>
                </div>

                <div className="space-y-3">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">CBU / CVU</Label>
                  <Input 
                    value={formData.config.cbu} 
                    onChange={e => setFormData({...formData, config: { ...formData.config, cbu: e.target.value }})} 
                    placeholder="0000000000000000000000" 
                    className="bg-white border-none px-6 font-mono text-sm shadow-sm"
                   size="xl" />
                </div>

                  <div className="space-y-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Alias de la Cuenta</Label>
                    <Input 
                      value={formData.config.alias} 
                      onChange={e => setFormData({...formData, config: { ...formData.config, alias: e.target.value }})} 
                      placeholder="MI.ALIAS.PAGO" 
                      className="bg-white border-none px-6 font-bold shadow-sm"
                     size="xl" />
                  </div>
                  
                  <Accordion type="single" collapsible className="w-full bg-white/50 rounded-xl px-4 border border-success/15 mt-6">
                    <AccordionItem value="1" className="border-b-0">
                      <AccordionTrigger className="hover:no-underline font-bold text-success text-xs">Información sobre validación manual</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground space-y-2 text-xs">
                        <p>A diferencia de las pasarelas automáticas (Mercado Pago, Stripe), las transferencias no son instantáneas ni automatizadas. El proceso será el siguiente:</p>
                        <ol className="list-decimal list-inside space-y-1 ml-1 text-[11px]">
                          <li>El alumno verá estos datos bancarios al finalizar su pedido.</li>
                          <li>Tendrá que hacer la transferencia desde su banco.</li>
                          <li>Deberás verificar la recepción de los fondos en tu cuenta bancaria y aprobar el pedido manualmente dentro de esta plataforma.</li>
                        </ol>
                        <p className="text-success/80 mt-2 font-medium">⚠️ No olvides revisar periódicamente la pestaña de pedidos pendientes.</p>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
              </div>
            )}

            <div className="space-y-4">
              <Label className="text-xs font-black uppercase tracking-widest text-foreground">Capacidades Soportadas</Label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center justify-between p-4 bg-muted/50 rounded-2xl border border-muted">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-foreground">Cobro Directo (Único)</Label>
                    <p className="text-[10px] text-muted-foreground font-medium">Permitir cobros de una sola vez.</p>
                  </div>
                  <Switch 
                    checked={formData.capabilities.directPayment}
                    onCheckedChange={(val) => setFormData({...formData, capabilities: { ...formData.capabilities, directPayment: val }})}
                  />
                </div>
                <div className="flex items-center justify-between p-4 bg-muted/50 rounded-2xl border border-muted">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-foreground">Suscripciones Automáticas</Label>
                    <p className="text-[10px] text-muted-foreground font-medium">Permitir cobros recurrentes delegados.</p>
                  </div>
                  <Switch 
                    checked={formData.capabilities.subscription}
                    onCheckedChange={(val) => setFormData({...formData, capabilities: { ...formData.capabilities, subscription: val }})}
                    disabled={formData.type === 'transfer'}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between p-6 bg-muted rounded-3xl border border-muted">
              <div className="space-y-1">
                <Label className="text-sm font-black text-foreground">Estado del Método</Label>
                <p className="text-[10px] text-muted-foreground font-medium tracking-tight">Los métodos inactivos no se utilizarán.</p>
              </div>
              <Switch 
                checked={formData.isActive}
                onCheckedChange={(val) => setFormData({...formData, isActive: val})}
              />
            </div>

            <Button 
              type="submit" 
              disabled={loading || !formData.name} 
              className="w-full h-16 rounded-[1.5rem] text-xl font-black bg-foreground text-white hover:scale-[1.02] transition-all"
            >
              {loading ? <Loader2 className="animate-spin h-6 w-6" /> : <Save className="h-6 w-6 mr-3" />} 
              {editingMethod ? 'Actualizar Pasarela' : 'Guardar Método'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
