'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Cpu, Plus, Clock, MessageSquare, Play, Pause, Trash2, Mail, Sparkles } from 'lucide-react';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useAuth } from '@/components/auth-context';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy } from 'firebase/firestore';
import { useApiSalesPages } from '@/hooks/use-api-sales-pages';
import { useToast } from '@/hooks/use-toast';
import type { AutomationRule, RuleScope, TriggerType } from '@/lib/automations/rules-schema';

const TRIGGER_LABELS: Record<TriggerType, string> = {
  inactivity: 'Tiempo de Inactividad (App)',
  specific_date: 'Fecha Específica',
  birthday: 'Cumpleaños del Alumno',
  course_completion: 'Finalización de Curso',
  module_completion: 'Finalización de Módulo Específico',
  course_enrollment: 'Inscripción / Inicio de Curso',
  landing_registration: 'Registro Exitoso en Landing',
  landing_abandonment: 'Abandono de Carrito (Pagos)',
  task_assigned: 'Nueva Tarea/Desafío Asignado',
  task_completed: 'Tarea/Desafío Completado por el Alumno',
  session_scheduled: 'Sesión Agendada',
  session_closed: 'Sesión Cerrada/Completada',
};

export default function BuilderPage() {
  const { profile, user } = useAuth();
  const db = useFirestore();
  const { toast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [scope, setScope] = useState<RuleScope>('global');
  const [triggerType, setTriggerType] = useState<TriggerType>('inactivity');
  const [targetId, setTargetId] = useState('all');
  const [targetModuleId, setTargetModuleId] = useState('all');

  // Parámetros controlados de trigger.config
  const [inactivityDays, setInactivityDays] = useState<number>(14);
  const [executionTime, setExecutionTime] = useState<string>('09:00');
  const [frequency, setFrequency] = useState<'daily' | 'hourly'>('daily');
  const [specificDateIso, setSpecificDateIso] = useState<string>('');
  const [abandonmentHours, setAbandonmentHours] = useState<number>(2);

  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const coursesQuery = useMemoFirebase(() => {
    if (!profile) return null;
    if (profile.roles?.includes('admin')) return query(collection(db, 'courses'));
    return query(collection(db, 'courses'), where('mentorId', '==', profile.uid));
  }, [db, profile]);
  const { data: courses = [] } = useCollection(coursesQuery);

  const { data: rawLandings } = useApiSalesPages({
    type: 'all',
    mentorId: profile?.roles?.includes('admin') ? undefined : profile?.uid,
    skip: !profile,
  });
  const landings = rawLandings || [];

  const followupsQuery = useMemoFirebase(() => {
    if (!profile) return null;
    if (profile.roles?.includes('admin')) return query(collection(db, 'followups'));
    return query(collection(db, 'followups'), where('mentorId', '==', profile.uid));
  }, [db, profile]);
  const { data: followups = [] } = useCollection(followupsQuery);

  const modulesQuery = useMemoFirebase(() => {
    if (scope !== 'courses' || triggerType !== 'module_completion' || targetId === 'all') return null;
    return query(collection(db, 'courses', targetId, 'modules'), orderBy('order', 'asc'));
  }, [db, scope, triggerType, targetId]);
  const { data: modules = [] } = useCollection(modulesQuery);

  const [channels, setChannels] = useState({
    whatsapp: false,
    email: true,
  });

  const [actions, setActions] = useState<Array<{ id: number; type: string; config: string }>>([
    { id: 1, type: 'fixed_template', config: '' },
  ]);

  const getAuthHeaders = useCallback(async (withJson = false): Promise<HeadersInit> => {
    const token = user ? await user.getIdToken() : '';
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (withJson) headers['Content-Type'] = 'application/json';
    return headers;
  }, [user]);

  const fetchRules = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/automations/rules', {
        headers: await getAuthHeaders(),
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setRules(json.data);
      }
    } catch (e) {
      console.error('Error cargando reglas', e);
    } finally {
      setIsLoading(false);
    }
  }, [user, getAuthHeaders]);

  useEffect(() => {
    if (user) {
      fetchRules();
    }
  }, [user, fetchRules]);

  const toggleChannel = (channel: 'whatsapp' | 'email') => {
    setChannels((prev) => ({ ...prev, [channel]: !prev[channel] }));
  };

  const addAction = () => {
    setActions([...actions, { id: Date.now(), type: 'tag', config: '' }]);
  };

  const removeAction = (id: number) => {
    setActions(actions.filter((a) => a.id !== id));
  };

  const updateActionType = (id: number, type: string) => {
    setActions(actions.map((a) => (a.id === id ? { ...a, type, config: '' } : a)));
  };

  const updateActionConfig = (id: number, config: string) => {
    setActions(actions.map((a) => (a.id === id ? { ...a, config } : a)));
  };

  const handleScopeChange = (newScope: RuleScope) => {
    setScope(newScope);
    setTargetId('all');
    setTargetModuleId('all');
    if (newScope === 'global') setTriggerType('inactivity');
    if (newScope === 'courses') setTriggerType('course_completion');
    if (newScope === 'landings') setTriggerType('landing_registration');
    if (newScope === 'tasks') setTriggerType('task_completed');
    if (newScope === 'followups') setTriggerType('session_scheduled');
  };

  const getDefaultPrompt = (trigger: TriggerType) => {
    switch (trigger) {
      case 'inactivity':
        return 'Actúa como un mentor amable. Escribe un mensaje corto a [Nombre_Alumno] notando que no ingresa hace [Dias_Inactivo] días. Pregúntale si necesita ayuda.';
      case 'birthday':
        return 'Escribe un mensaje cálido de feliz cumpleaños para [Nombre_Alumno]. Deséale éxitos en su camino emprendedor.';
      case 'course_completion':
        return 'Felicita a [Nombre_Alumno] por terminar el curso [Nombre_Curso] con nota [Nota_Promedio]. Sugiérele revisar el catálogo para su próximo paso.';
      case 'module_completion':
        return 'Anima a [Nombre_Alumno] que acaba de terminar el módulo [Nombre_Modulo] de [Nombre_Curso]. Dile que va por buen camino.';
      case 'course_enrollment':
        return 'Da la bienvenida a [Nombre_Alumno] al curso [Nombre_Curso] e invítalo a completar el primer módulo esta semana.';
      case 'landing_registration':
        return 'Da una cálida bienvenida a [Nombre_Alumno] por registrarse en [Nombre_Landing]. Recuérdale revisar su correo.';
      case 'landing_abandonment':
        return 'Escribe un mensaje breve a [Nombre_Alumno] comentando que vimos su interés en [Nombre_Landing] y ofrécele resolver dudas.';
      case 'task_assigned':
        return 'Notifica a [Nombre_Alumno] que tiene una nueva tarea asignada: [Nombre_Tarea]. Invítalo a revisarla en la plataforma.';
      case 'task_completed':
        return 'Felicita a [Nombre_Alumno] por completar la tarea [Nombre_Tarea] con resultado [Nota_Promedio] y anímalo con el siguiente paso.';
      case 'session_scheduled':
        return 'Confirma a [Nombre_Alumno] su sesión agendada para [Fecha] a las [Hora] y recuérdale el enlace: [Link_Calendar].';
      case 'session_closed':
        return 'Felicita a [Nombre_Alumno] por finalizar su sesión y avísale que las notas ya están disponibles en su mentoría.';
      default:
        return 'Escribe un mensaje corto para [Nombre_Alumno]...';
    }
  };

  const resetForm = () => {
    setRuleName('');
    setScope('global');
    setTriggerType('inactivity');
    setTargetId('all');
    setTargetModuleId('all');
    setInactivityDays(14);
    setExecutionTime('09:00');
    setFrequency('daily');
    setSpecificDateIso('');
    setAbandonmentHours(2);
    setChannels({ whatsapp: false, email: true });
    setActions([{ id: Date.now(), type: 'fixed_template', config: '' }]);
  };

  const handleSaveRule = async () => {
    const hasMessageAction = actions.some((a) => a.type === 'dynamic_message' || a.type === 'fixed_template' || a.type === 'email');
    if (hasMessageAction && !channels.whatsapp && !channels.email) {
      toast({
        variant: 'destructive',
        title: 'Selecciona al menos un canal',
        description: 'Activa WhatsApp (Tutor) o Correo Electrónico para enviar el mensaje.',
      });
      return;
    }

    const emptyAction = actions.find((a) => !a.config.trim());
    if (emptyAction) {
      toast({
        variant: 'destructive',
        title: 'Completa la configuración de la acción',
        description: 'Cada acción debe tener un texto, prompt o tag configurado.',
      });
      return;
    }

    setSaving(true);
    try {
      const triggerConfig: Record<string, unknown> = { targetId };
      if (triggerType === 'module_completion') triggerConfig.moduleId = targetModuleId;
      if (triggerType === 'inactivity') {
        triggerConfig.inactivityDays = Math.max(1, Number(inactivityDays) || 14);
        triggerConfig.executionTime = executionTime || '09:00';
        triggerConfig.frequency = frequency;
      }
      if (triggerType === 'birthday') {
        triggerConfig.executionTime = executionTime || '09:00';
      }
      if (triggerType === 'specific_date') {
        triggerConfig.specificDateIso = specificDateIso;
      }
      if (triggerType === 'landing_abandonment') {
        triggerConfig.abandonmentHours = Math.max(1, Number(abandonmentHours) || 2);
      }

      const newRule = {
        name: ruleName.trim() || `${TRIGGER_LABELS[triggerType]} (${scope})`,
        scope,
        targetId,
        trigger: {
          type: triggerType,
          config: triggerConfig,
        },
        channels,
        actions: actions.map((a) => ({ id: String(a.id), type: a.type, config: a.config.trim() })),
        isActive: true,
      };

      const res = await fetch('/api/automations/rules', {
        method: 'POST',
        headers: await getAuthHeaders(true),
        body: JSON.stringify(newRule),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'No se pudo guardar la regla');
      }

      toast({ title: 'Regla guardada', description: 'La automatización ya está activa para tus alumnos.' });
      setIsOpen(false);
      resetForm();
      await fetchRules();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar regla',
        description: error?.message || 'Ocurrió un error inesperado.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule: AutomationRule) => {
    if (!rule.id) return;
    try {
      const res = await fetch('/api/automations/rules', {
        method: 'PATCH',
        headers: await getAuthHeaders(true),
        body: JSON.stringify({ id: rule.id, isActive: !rule.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo actualizar');
      setRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, isActive: !rule.isActive } : r)),
      );
      toast({
        title: rule.isActive ? 'Regla pausada' : 'Regla activada',
      });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error?.message });
    }
  };

  const handleDeleteRule = async (ruleId?: string) => {
    if (!ruleId) return;
    try {
      const res = await fetch(`/api/automations/rules?id=${encodeURIComponent(ruleId)}`, {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo eliminar');
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      toast({ title: 'Regla eliminada' });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error?.message });
    }
  };

  return (
    <DashboardLayout>
      <div className="container py-8 max-w-5xl space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-headline font-bold tracking-tight">Configurador de Reglas</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Programa envíos automáticos por correo y WhatsApp propio del tutor cuando ocurren eventos en tareas, cursos, landings o mentorías.
            </p>
          </div>

          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 bg-primary">
                <Plus className="h-4 w-4" />
                Crear Regla
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[700px] border-border bg-card max-h-[90vh] overflow-y-auto custom-scrollbar">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Cpu className="h-5 w-5 text-primary" />
                  Nueva Regla de Automatización
                </DialogTitle>
                <DialogDescription>
                  Configura el disparador, los canales de comunicación y la secuencia de acciones.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-6 py-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Nombre de la Regla
                  </label>
                  <Input
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                    placeholder={`Ej: ${TRIGGER_LABELS[triggerType]}`}
                  />
                </div>

                {/* PASO 1: CONDICION */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] tabular-nums">1</span>
                    ¿Cuándo debe ocurrir esto? (Condición)
                  </h3>

                  <div className="bg-muted/30 p-4 rounded-xl border border-border space-y-3">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Alcance de la Regla</label>
                    <div className="flex flex-wrap gap-4">
                      {([
                        ['global', 'Global'],
                        ['courses', 'Cursos'],
                        ['landings', 'Landings'],
                        ['tasks', 'Tareas'],
                        ['followups', 'Mentorías'],
                      ] as const).map(([val, label]) => (
                        <label key={val} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="scope"
                            checked={scope === val}
                            onChange={() => handleScopeChange(val)}
                            className="text-primary focus:ring-primary h-4 w-4"
                          />
                          <span className="text-sm">{label}</span>
                        </label>
                      ))}
                    </div>

                    {scope === 'courses' && (
                      <div className="mt-3 pt-3 border-t border-border">
                        <label className="text-xs font-semibold">Selecciona el curso donde aplicará:</label>
                        <select
                          value={targetId}
                          onChange={(e) => {
                            setTargetId(e.target.value);
                            setTargetModuleId('all');
                          }}
                          className="flex h-9 w-full mt-1 rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="all">Todos mis cursos</option>
                          {courses?.map((c: any) => (
                            <option key={c.id} value={c.id}>{c.title}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {scope === 'landings' && (
                      <div className="mt-3 pt-3 border-t border-border">
                        <label className="text-xs font-semibold">Selecciona la Landing donde aplicará:</label>
                        <select
                          value={targetId}
                          onChange={(e) => setTargetId(e.target.value)}
                          className="flex h-9 w-full mt-1 rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="all">Todas mis landings activas</option>
                          {landings?.map((l: any) => (
                            <option key={l.id} value={l.id}>{l.title || 'Landing Sin Nombre'}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {(scope === 'followups' || scope === 'tasks') && (
                      <div className="mt-3 pt-3 border-t border-border">
                        <label className="text-xs font-semibold">Selecciona la Mentoría / Programa (opcional):</label>
                        <select
                          value={targetId}
                          onChange={(e) => setTargetId(e.target.value)}
                          className="flex h-9 w-full mt-1 rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="all">Todas mis mentorías y tareas</option>
                          {followups?.map((f: any) => (
                            <option key={f.id} value={f.id}>{f.title || f.studentName || 'Mentoría Sin Título'}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid gap-4">
                    <select
                      value={triggerType}
                      onChange={(e) => setTriggerType(e.target.value as TriggerType)}
                      className="flex h-10 w-full md:w-2/3 items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      {scope === 'global' && (
                        <>
                          <option value="inactivity">{TRIGGER_LABELS.inactivity}</option>
                          <option value="specific_date">{TRIGGER_LABELS.specific_date}</option>
                          <option value="birthday">{TRIGGER_LABELS.birthday}</option>
                        </>
                      )}
                      {scope === 'courses' && (
                        <>
                          <option value="course_completion">{TRIGGER_LABELS.course_completion}</option>
                          <option value="module_completion">{TRIGGER_LABELS.module_completion}</option>
                          <option value="course_enrollment">{TRIGGER_LABELS.course_enrollment}</option>
                        </>
                      )}
                      {scope === 'landings' && (
                        <>
                          <option value="landing_registration">{TRIGGER_LABELS.landing_registration}</option>
                          <option value="landing_abandonment">{TRIGGER_LABELS.landing_abandonment}</option>
                        </>
                      )}
                      {scope === 'tasks' && (
                        <>
                          <option value="task_completed">{TRIGGER_LABELS.task_completed}</option>
                          <option value="task_assigned">{TRIGGER_LABELS.task_assigned}</option>
                        </>
                      )}
                      {scope === 'followups' && (
                        <>
                          <option value="session_scheduled">{TRIGGER_LABELS.session_scheduled}</option>
                          <option value="session_closed">{TRIGGER_LABELS.session_closed}</option>
                        </>
                      )}
                    </select>

                    <div className="rounded-xl border border-border bg-muted/20 p-4">
                      {triggerType === 'inactivity' && (
                        <div className="flex flex-col gap-4">
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-medium">Ejecutar si no ingresa a la app por más de:</span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                value={inactivityDays}
                                onChange={(e) => setInactivityDays(Number(e.target.value) || 1)}
                                min={1}
                                className="flex h-10 w-24 rounded-md border border-input bg-background px-3 py-2 text-sm tabular-nums"
                              />
                              <span className="text-sm text-muted-foreground">días</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 pt-3 border-t border-border">
                            <div className="flex flex-col gap-1 w-1/2">
                              <label className="text-xs font-semibold text-muted-foreground">Hora de Ejecución:</label>
                              <input
                                type="time"
                                value={executionTime}
                                onChange={(e) => setExecutionTime(e.target.value)}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              />
                            </div>
                            <div className="flex flex-col gap-1 w-1/2">
                              <label className="text-xs font-semibold text-muted-foreground">Periodicidad:</label>
                              <select
                                value={frequency}
                                onChange={(e) => setFrequency(e.target.value as 'daily' | 'hourly')}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="daily">Chequeo Diario</option>
                                <option value="hourly">Chequeo cada Hora</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      )}
                      {triggerType === 'specific_date' && (
                        <div className="flex flex-col gap-2">
                          <label className="text-sm font-medium">Fecha y Hora de Ejecución:</label>
                          <input
                            type="datetime-local"
                            value={specificDateIso}
                            onChange={(e) => setSpecificDateIso(e.target.value)}
                            className="flex h-10 w-full max-w-xs rounded-md border border-input bg-background px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                      {triggerType === 'birthday' && (
                        <div className="flex flex-col gap-2">
                          <p className="text-sm font-medium">Se ejecuta el día del cumpleaños del alumno.</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs text-muted-foreground">Enviar saludo a las:</span>
                            <input
                              type="time"
                              value={executionTime}
                              onChange={(e) => setExecutionTime(e.target.value)}
                              className="flex h-8 w-28 rounded-md border border-input bg-background px-2 py-1 text-xs"
                            />
                          </div>
                        </div>
                      )}
                      {triggerType === 'course_completion' && (
                        <p className="text-sm font-medium">Se dispara al completar el 100% de los módulos evaluados del curso.</p>
                      )}
                      {triggerType === 'module_completion' && (
                        <div className="flex flex-col gap-2">
                          <label className="text-sm font-medium">¿Cuál módulo?</label>
                          {targetId === 'all' ? (
                            <p className="text-xs text-muted-foreground p-2 bg-background border border-input rounded-md">
                              Aplicará a cualquier módulo completado. Para elegir uno específico, selecciona un curso arriba.
                            </p>
                          ) : (
                            <select
                              value={targetModuleId}
                              onChange={(e) => setTargetModuleId(e.target.value)}
                              className="flex h-9 w-full max-w-xs mt-1 rounded-md border border-input bg-background px-3 text-sm"
                            >
                              <option value="all">Cualquier módulo del curso</option>
                              {modules?.map((m: any) => (
                                <option key={m.id} value={m.id}>{m.title}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                      {triggerType === 'course_enrollment' && (
                        <p className="text-sm font-medium">Se dispara cuando un alumno se inscribe por primera vez.</p>
                      )}
                      {triggerType === 'landing_registration' && (
                        <p className="text-sm font-medium">Se dispara en el instante que un nuevo lead se registra en la Landing.</p>
                      )}
                      {triggerType === 'landing_abandonment' && (
                        <div className="flex flex-col gap-2">
                          <p className="text-sm font-medium">Se ejecuta si el lead queda pendiente sin comprar tras:</p>
                          <div className="flex items-center gap-2 mt-1">
                            <input
                              type="number"
                              value={abandonmentHours}
                              onChange={(e) => setAbandonmentHours(Number(e.target.value) || 1)}
                              min={1}
                              className="flex h-8 w-20 rounded-md border border-input bg-background px-2 text-sm tabular-nums"
                            />
                            <span className="text-xs text-muted-foreground">horas</span>
                          </div>
                        </div>
                      )}
                      {triggerType === 'task_completed' && (
                        <p className="text-sm font-medium">Se dispara cuando el alumno entrega o completa una tarea/desafío (100%).</p>
                      )}
                      {triggerType === 'task_assigned' && (
                        <p className="text-sm font-medium">Se dispara al asignar una nueva tarea o desafío a un alumno.</p>
                      )}
                      {triggerType === 'session_scheduled' && (
                        <p className="text-sm font-medium">Se dispara al agendar una sesión de mentoría.</p>
                      )}
                      {triggerType === 'session_closed' && (
                        <p className="text-sm font-medium">Se dispara al marcar una sesión como completada/cerrada.</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="w-full h-px bg-border" />

                {/* PASO 2: CANALES */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] tabular-nums">2</span>
                    Medios de Comunicación (Tutor → Alumnos)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    WhatsApp envía desde tu instancia propia conectada en Automatizaciones / WhatsApp. Correo utiliza el envío transaccional de la plataforma.
                  </p>

                  <div className="flex flex-wrap gap-4">
                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${channels.whatsapp ? 'bg-success/10 border-success/40' : 'bg-background border-border hover:bg-muted'}`}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-border"
                        checked={channels.whatsapp}
                        onChange={() => toggleChannel('whatsapp')}
                      />
                      <div className="flex items-center gap-2">
                        <MessageSquare className={`h-4 w-4 ${channels.whatsapp ? 'text-success' : 'text-muted-foreground'}`} />
                        <span className="text-sm font-medium">WhatsApp (Instancia del Tutor)</span>
                      </div>
                    </label>

                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${channels.email ? 'bg-primary/10 border-primary/40' : 'bg-background border-border hover:bg-muted'}`}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-border"
                        checked={channels.email}
                        onChange={() => toggleChannel('email')}
                      />
                      <div className="flex items-center gap-2">
                        <Mail className={`h-4 w-4 ${channels.email ? 'text-primary' : 'text-muted-foreground'}`} />
                        <span className="text-sm font-medium">Correo Electrónico</span>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="w-full h-px bg-border" />

                {/* PASO 3: ACCIONES */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] tabular-nums">3</span>
                    ¿Qué acciones se ejecutarán?
                  </h3>

                  <div className="space-y-4">
                    {actions.map((action, index) => (
                      <div key={action.id} className="flex items-start gap-3">
                        <div className="flex items-center justify-center w-8 h-8 rounded-full border border-border bg-muted text-muted-foreground font-bold text-xs shrink-0 mt-1 tabular-nums">
                          {index + 1}
                        </div>

                        <div className="flex-1 rounded-xl border border-border bg-muted/15 p-4 space-y-3 relative">
                          {actions.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="absolute top-2 right-2 h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => removeAction(action.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          <select
                            value={action.type}
                            onChange={(e) => updateActionType(action.id, e.target.value)}
                            className="flex h-9 w-full md:w-2/3 items-center justify-between rounded-md border border-input bg-background px-3 py-1 text-sm"
                          >
                            <option value="fixed_template">Plantilla Fija con Variables (Sin costo IA)</option>
                            <option value="dynamic_message">Mensaje Dinámico con IA (Consume créditos IA)</option>
                            <option value="tag">Acción Interna: Asignar Tag al Alumno/Lead</option>
                          </select>

                          {(action.type === 'dynamic_message' || action.type === 'fixed_template') && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <label className="text-xs font-semibold">
                                  {action.type === 'dynamic_message'
                                    ? 'Prompt Dinámico (si no hay saldo IA, la ejecución falla):'
                                    : 'Texto del Mensaje (reemplaza variables automáticamente):'}
                                </label>
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <button type="button" className="text-[11px] font-semibold text-primary hover:underline">
                                      Ver variables
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-80 p-4" align="end">
                                    <h4 className="font-semibold text-sm mb-2">Variables Disponibles</h4>
                                    <ul className="space-y-1.5 text-xs">
                                      <li><code className="bg-muted px-1 rounded text-primary">[Nombre_Alumno]</code> — Nombre del alumno</li>
                                      {triggerType === 'inactivity' && <li><code className="bg-muted px-1 rounded text-primary">[Dias_Inactivo]</code> — Días sin actividad</li>}
                                      {(triggerType === 'course_completion' || triggerType === 'course_enrollment' || triggerType === 'module_completion') && (
                                        <li><code className="bg-muted px-1 rounded text-primary">[Nombre_Curso]</code> — Título del curso</li>
                                      )}
                                      {triggerType === 'module_completion' && <li><code className="bg-muted px-1 rounded text-primary">[Nombre_Modulo]</code> — Título del módulo</li>}
                                      {(triggerType === 'course_completion' || triggerType === 'task_completed') && (
                                        <li><code className="bg-muted px-1 rounded text-primary">[Nota_Promedio]</code> — Calificación/score</li>
                                      )}
                                      {(triggerType === 'landing_registration' || triggerType === 'landing_abandonment') && (
                                        <li><code className="bg-muted px-1 rounded text-primary">[Nombre_Landing]</code> — Nombre de la landing</li>
                                      )}
                                      {(triggerType === 'task_assigned' || triggerType === 'task_completed') && (
                                        <li><code className="bg-muted px-1 rounded text-primary">[Nombre_Tarea]</code> — Título de la tarea</li>
                                      )}
                                      {(triggerType === 'session_scheduled' || triggerType === 'session_closed') && (
                                        <>
                                          <li><code className="bg-muted px-1 rounded text-primary">[Fecha]</code> — Fecha de la sesión</li>
                                          <li><code className="bg-muted px-1 rounded text-primary">[Hora]</code> — Hora de la sesión</li>
                                          <li><code className="bg-muted px-1 rounded text-primary">[Link_Calendar]</code> — Enlace de reunión</li>
                                        </>
                                      )}
                                    </ul>
                                  </PopoverContent>
                                </Popover>
                              </div>
                              <textarea
                                className="min-h-[84px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                placeholder={`Ej: ${getDefaultPrompt(triggerType)}`}
                                value={action.config}
                                onChange={(e) => updateActionConfig(action.id, e.target.value)}
                              />
                              <button
                                type="button"
                                className="text-xs text-muted-foreground hover:text-primary transition-colors flex items-center gap-1"
                                onClick={() => updateActionConfig(action.id, getDefaultPrompt(triggerType))}
                              >
                                <Sparkles className="h-3 w-3" />
                                {action.config ? 'Reemplazar con texto de ejemplo' : 'Usar texto de ejemplo'}
                              </button>
                            </div>
                          )}

                          {action.type === 'tag' && (
                            <div className="space-y-2">
                              <label className="text-xs font-semibold">Nombre del Tag a asignar:</label>
                              <Input
                                value={action.config}
                                onChange={(e) => updateActionConfig(action.id, e.target.value)}
                                placeholder="Ej: tarea-completada"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-dashed gap-2 text-muted-foreground hover:text-foreground"
                    onClick={addAction}
                  >
                    <Plus className="h-4 w-4" />
                    Agregar otra Acción
                  </Button>
                </div>
              </div>

              <DialogFooter className="sticky bottom-0 bg-card pt-4 pb-2 border-t border-border mt-4">
                <Button type="button" variant="ghost" onClick={() => setIsOpen(false)}>Cancelar</Button>
                <Button type="button" onClick={handleSaveRule} disabled={saving}>
                  {saving ? 'Guardando...' : 'Guardar Regla'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <Card className="border border-border bg-card">
          <CardHeader>
            <CardTitle className="text-lg">Reglas Configuradas</CardTitle>
            <CardDescription>Automatizaciones asociadas a tu cuenta de tutor.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/50 border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Nombre</th>
                    <th className="px-4 py-3 font-medium">Disparador</th>
                    <th className="px-4 py-3 font-medium">Canales y Acciones</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading ? (
                    <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Cargando reglas...</td></tr>
                  ) : rules.length === 0 ? (
                    <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No hay reglas configuradas. Haz clic en &ldquo;Crear Regla&rdquo; para empezar.</td></tr>
                  ) : rules.map((rule) => (
                    <tr key={rule.id} className="bg-card hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{rule.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">{rule.scope}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span>{TRIGGER_LABELS[rule.trigger?.type] || rule.trigger?.type}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {rule.channels?.email && <Badge variant="secondary" className="text-[10px]">Email</Badge>}
                          {rule.channels?.whatsapp && <Badge variant="secondary" className="text-[10px]">WhatsApp</Badge>}
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {rule.actions?.length || 0} acción(es)
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${rule.isActive ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>
                          {rule.isActive ? 'Activa' : 'Pausada'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            title={rule.isActive ? 'Pausar regla' : 'Activar regla'}
                            onClick={() => handleToggleRule(rule)}
                          >
                            {rule.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:bg-destructive/10"
                            title="Eliminar regla"
                            onClick={() => handleDeleteRule(rule.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
