import { NextResponse } from 'next/server';

import {
  deleteRule,
  getActiveRules,
  getLogsByTutor,
  getRulesByTutor,
  hasAutomationLogWithDedupeKey,
  saveAutomationLog,
  saveAutomationRule,
  toggleRuleStatus,
} from '@/lib/automations/db';
import type { AutomationLog, AutomationRule } from '@/lib/automations/rules-schema';
import type { WhatsAppInstance } from '@/lib/automations/whatsapp-client';
import {
  dispatchAutomationEvent,
  type AutomationDispatchDeps,
  type AutomationEmailPayload,
  type AutomationStudentTarget,
} from '@/domain/automations/dispatch-event';

export interface AutomationRuleDeps {
  readonly listRules?: (tutorId: string) => Promise<AutomationRule[]>;
  readonly listActive?: () => Promise<AutomationRule[]>;
  readonly saveRule?: (rule: AutomationRule) => Promise<string>;
  readonly toggleRule?: (ruleId: string, tutorId: string, isActive: boolean) => Promise<boolean>;
  readonly removeRule?: (ruleId: string, tutorId: string) => Promise<boolean>;
  readonly listLogs?: (tutorId: string, limitCount?: number) => Promise<AutomationLog[]>;
  readonly saveLog?: (log: AutomationLog) => Promise<string>;
  readonly hasDedupeKey?: (dedupeKey: string) => Promise<boolean>;
  /** WhatsApp send (inyectable desde el test, combinado con waDeps en cron). */
  readonly send?: (tutorId: string, phone: string, message: string) => Promise<boolean>;
  readonly sendEmail?: (payload: AutomationEmailPayload) => Promise<void>;
  readonly addTag?: (student: AutomationStudentTarget, tag: string) => Promise<void>;
  readonly generateDynamicMessage?: (params: {
    tutorId: string;
    tutorRole?: string;
    prompt: string;
  }) => Promise<string>;
  /** Consulta real de candidatos para reglas basadas en tiempo (inactivity, birthday, specific_date, landing_abandonment). */
  readonly findTimeRuleCandidates?: (
    rule: AutomationRule,
    now: Date,
  ) => Promise<Array<{ student: AutomationStudentTarget; eventKey: string; targetId?: string; variables?: Record<string, string | number | undefined> }>>;
  readonly now?: () => Date;
}

export interface WhatsAppDeps {
  readonly getStatus?: (tutorId: string) => Promise<WhatsAppInstance>;
  readonly connect?: (tutorId: string) => Promise<WhatsAppInstance>;
  readonly disconnect?: (tutorId: string) => Promise<boolean>;
  readonly send?: (tutorId: string, phone: string, message: string) => Promise<boolean>;
}

async function resolveWhatsApp(deps: WhatsAppDeps): Promise<Required<WhatsAppDeps>> {
  return {
    getStatus: deps.getStatus ?? (async (tutorId: string) => {
      const lib = await import('@/lib/automations/whatsapp-client');
      return lib.getWhatsAppStatus(tutorId);
    }),
    connect: deps.connect ?? (async (tutorId: string) => {
      const lib = await import('@/lib/automations/whatsapp-client');
      return lib.connectWhatsApp(tutorId);
    }),
    disconnect: deps.disconnect ?? (async (tutorId: string) => {
      const lib = await import('@/lib/automations/whatsapp-client');
      return lib.disconnectWhatsApp(tutorId);
    }),
    send: deps.send ?? (async (tutorId: string, phone: string, message: string) => {
      const lib = await import('@/lib/automations/whatsapp-client');
      return lib.sendWhatsAppMessage(tutorId, phone, message);
    }),
  };
}

function failure(error: unknown): { success: false; error: string } {
  return { success: false, error: error instanceof Error ? error.message : String(error) };
}

/** GET /api/automations/rules */
export async function handleListAutomationRules(tutorId: string, deps: AutomationRuleDeps = {}): Promise<NextResponse> {
  try {
    const rules = await (deps.listRules ?? getRulesByTutor)(tutorId);
    return NextResponse.json({ success: true, data: rules });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

/** POST /api/automations/rules */
export async function handleCreateAutomationRule(
  tutorId: string,
  body: unknown,
  deps: AutomationRuleDeps = {},
): Promise<NextResponse> {
  try {
    const rule: AutomationRule = { ...((body ?? {}) as Record<string, unknown>), tutorId } as AutomationRule;
    const id = await (deps.saveRule ?? saveAutomationRule)(rule);
    return NextResponse.json({ success: true, data: { id } });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

/** PATCH /api/automations/rules */
export async function handleToggleAutomationRule(
  tutorId: string,
  body: { id?: string; isActive?: boolean },
  deps: AutomationRuleDeps = {},
): Promise<NextResponse> {
  try {
    if (!body?.id || typeof body.isActive !== 'boolean') {
      return NextResponse.json({ success: false, error: 'Faltan parámetros id o isActive' }, { status: 400 });
    }
    const success = await (deps.toggleRule ?? toggleRuleStatus)(body.id, tutorId, body.isActive);
    return NextResponse.json({ success });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

/** DELETE /api/automations/rules?id=.. */
export async function handleDeleteAutomationRule(
  tutorId: string,
  ruleId: string | null,
  deps: AutomationRuleDeps = {},
): Promise<NextResponse> {
  try {
    if (!ruleId) {
      return NextResponse.json({ success: false, error: 'Falta el ID de la regla' }, { status: 400 });
    }
    const success = await (deps.removeRule ?? deleteRule)(ruleId, tutorId);
    return NextResponse.json({ success });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

/** GET /api/automations/logs */
export async function handleListAutomationLogs(
  tutorId: string,
  limitCount = 100,
  deps: AutomationRuleDeps = {},
): Promise<NextResponse> {
  try {
    const logs = await (deps.listLogs ?? getLogsByTutor)(tutorId, limitCount);
    return NextResponse.json({ success: true, data: logs });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

/** GET /api/automations/whatsapp */
export async function handleGetWhatsAppStatus(tutorId: string, deps: WhatsAppDeps = {}): Promise<NextResponse> {
  try {
    const wa = await resolveWhatsApp(deps);
    const status = await wa.getStatus(tutorId);
    return NextResponse.json({ success: true, data: status });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

/** POST /api/automations/whatsapp { action, phone? } */
export async function handleWhatsAppAction(
  tutorId: string,
  body: { action?: unknown; phone?: unknown },
  deps: WhatsAppDeps = {},
): Promise<NextResponse> {
  try {
    const action = body.action;

    if (action === 'connect') {
      const wa = await resolveWhatsApp(deps);
      const result = await wa.connect(tutorId);
      return NextResponse.json({ success: true, data: result });
    }

    if (action === 'disconnect') {
      const wa = await resolveWhatsApp(deps);
      const result = await wa.disconnect(tutorId);
      return NextResponse.json({ success: result });
    }

    if (action === 'test_message') {
      const phone = body.phone;
      if (!phone) return NextResponse.json({ success: false, error: 'Número no provisto' }, { status: 400 });

      const message = `FastoriaAutomations: Prueba de conexión exitosa desde tu instancia tutor-${tutorId}. Tu motor de automatizaciones está listo para despachar mensajes a tus alumnos.`;

      const wa = await resolveWhatsApp(deps);
      const result = await wa.send(tutorId, String(phone), message);
      return NextResponse.json({ success: result });
    }

    return NextResponse.json({ success: false, error: 'Acción no válida' }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json(failure(error), { status: 500 });
  }
}

function toMs(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

async function defaultFindTimeRuleCandidates(
  rule: AutomationRule,
  now: Date,
): Promise<Array<{ student: AutomationStudentTarget; eventKey: string; targetId?: string; variables?: Record<string, string | number | undefined> }>> {
  const { adminDb } = await import('@/firebase/admin');
  const todayKey = now.toISOString().slice(0, 10);
  const candidates: Array<{ student: AutomationStudentTarget; eventKey: string; targetId?: string; variables?: Record<string, string | number | undefined> }> = [];

  if (rule.trigger.type === 'inactivity') {
    const minDays = Math.max(1, Number(rule.trigger.config?.inactivityDays ?? rule.trigger.config?.days ?? 14));
    const enrollSnap = await adminDb
      .collection('enrollments')
      .where('mentorId', '==', rule.tutorId)
      .where('status', '==', 'active')
      .limit(200)
      .get();

    const seenStudents = new Set<string>();
    for (const d of enrollSnap.docs) {
      const e = d.data() || {};
      const studentId = e.studentId || e.userId;
      if (!studentId || seenStudents.has(studentId)) continue;
      seenStudents.add(studentId);

      const userDoc = await adminDb.collection('users').doc(studentId).get();
      if (!userDoc.exists) continue;
      const u = userDoc.data() || {};
      const lastActivityMs = toMs(u.lastLoginAt) || toMs(u.lastActivityAt) || toMs(e.updatedAt) || toMs(e.createdAt);
      if (!lastActivityMs) continue;

      const daysInactive = Math.floor((now.getTime() - lastActivityMs) / (1000 * 60 * 60 * 24));
      if (daysInactive >= minDays) {
        candidates.push({
          student: {
            id: studentId,
            name: u.displayName || e.studentName || u.email?.split('@')[0] || 'Alumno',
            email: u.email || e.studentEmail,
            phone: u.phone || u.whatsapp || u.profile?.socials?.whatsapp || u.profile?.socials?.phone,
          },
          eventKey: `inactivity:${todayKey}`,
          targetId: e.courseId,
          variables: { Dias_Inactivo: daysInactive, Nombre_Curso: e.courseTitle || '' },
        });
      }
    }
  } else if (rule.trigger.type === 'landing_abandonment') {
    const minHours = Math.max(1, Number(rule.trigger.config?.abandonmentHours ?? 2));
    const leadsSnap = await adminDb
      .collection('leads')
      .where('mentorId', '==', rule.tutorId)
      .where('status', '==', 'pending')
      .limit(200)
      .get();

    for (const d of leadsSnap.docs) {
      const l = d.data() || {};
      const createdMs = toMs(l.createdAt);
      if (!createdMs) continue;
      const elapsedHours = (now.getTime() - createdMs) / (1000 * 60 * 60);
      if (elapsedHours >= minHours) {
        candidates.push({
          student: {
            id: `lead_${d.id}`,
            leadId: d.id,
            name: l.studentName || l.name || 'Interesado',
            email: l.studentEmail || l.email,
            phone: l.phone || l.whatsapp,
          },
          eventKey: `abandonment:${d.id}`,
          targetId: l.landingId || l.courseId,
          variables: { Nombre_Landing: l.landingTitle || l.courseTitle || 'nuestra oferta' },
        });
      }
    }
  } else if (rule.trigger.type === 'birthday') {
    const todayMonthDay = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const enrollSnap = await adminDb
      .collection('enrollments')
      .where('mentorId', '==', rule.tutorId)
      .limit(200)
      .get();

    const seenStudents = new Set<string>();
    for (const d of enrollSnap.docs) {
      const e = d.data() || {};
      const studentId = e.studentId || e.userId;
      if (!studentId || seenStudents.has(studentId)) continue;
      seenStudents.add(studentId);
      const userDoc = await adminDb.collection('users').doc(studentId).get();
      if (!userDoc.exists) continue;
      const u = userDoc.data() || {};
      const birthStr = typeof u.birthDate === 'string' ? u.birthDate : '';
      if (birthStr && birthStr.slice(5, 10) === todayMonthDay) {
        candidates.push({
          student: {
            id: studentId,
            name: u.displayName || u.email?.split('@')[0] || 'Alumno',
            email: u.email,
            phone: u.phone || u.whatsapp || u.profile?.socials?.whatsapp,
          },
          eventKey: `birthday:${now.getFullYear()}`,
        });
      }
    }
  } else if (rule.trigger.type === 'specific_date') {
    const scheduledMs = toMs(rule.trigger.config?.specificDateIso);
    if (scheduledMs && now.getTime() >= scheduledMs) {
      const enrollSnap = await adminDb
        .collection('enrollments')
        .where('mentorId', '==', rule.tutorId)
        .where('status', '==', 'active')
        .limit(200)
        .get();
      const seenStudents = new Set<string>();
      for (const d of enrollSnap.docs) {
        const e = d.data() || {};
        const studentId = e.studentId || e.userId;
        if (!studentId || seenStudents.has(studentId)) continue;
        seenStudents.add(studentId);
        const userDoc = await adminDb.collection('users').doc(studentId).get();
        const u = userDoc.exists ? (userDoc.data() || {}) : {};
        candidates.push({
          student: {
            id: studentId,
            name: u.displayName || e.studentName || 'Alumno',
            email: u.email || e.studentEmail,
            phone: u.phone || u.whatsapp || u.profile?.socials?.whatsapp,
          },
          eventKey: `specific_date:${rule.trigger.config?.specificDateIso}`,
          targetId: e.courseId,
        });
      }
    }
  }

  return candidates;
}

const TIME_BASED_TRIGGERS = new Set(['inactivity', 'birthday', 'specific_date', 'landing_abandonment']);

/** GET /api/automations/cron (motor real de reglas por tiempo; auth en el borde del route). */
export async function handleRunAutomationsCron(
  ruleDeps: AutomationRuleDeps = {},
  waDeps: WhatsAppDeps = {},
): Promise<NextResponse> {
  try {
    const rules = await (ruleDeps.listActive ?? getActiveRules)();
    const wa = await resolveWhatsApp({ ...waDeps, ...ruleDeps });
    const nowDate = (ruleDeps.now ?? (() => new Date()))();
    const findCandidates = ruleDeps.findTimeRuleCandidates ?? defaultFindTimeRuleCandidates;

    let serverDefaults: AutomationDispatchDeps | null = null;
    const getServerDefaults = async () => {
      if (!serverDefaults) {
        const mod = await import('@/lib/automations/dispatch-server');
        serverDefaults = mod.buildServerAutomationDeps();
      }
      return serverDefaults;
    };

    let processedRules = 0;
    let totalDispatched = 0;
    let totalFailed = 0;

    for (const rule of rules) {
      if (!TIME_BASED_TRIGGERS.has(rule.trigger?.type)) continue;
      processedRules++;

      const candidates = await findCandidates(rule, nowDate);
      if (candidates.length === 0) continue;

      const dispatchDeps: AutomationDispatchDeps = {
        listActiveRules: async () => [rule],
        hasDedupeKey: ruleDeps.hasDedupeKey ?? hasAutomationLogWithDedupeKey,
        saveLog: ruleDeps.saveLog ?? saveAutomationLog,
        sendEmail: ruleDeps.sendEmail ?? (async (payload) => (await getServerDefaults()).sendEmail(payload)),
        sendWhatsApp: wa.send,
        addTag: ruleDeps.addTag ?? (async (s, t) => (await getServerDefaults()).addTag(s, t)),
        generateDynamicMessage:
          ruleDeps.generateDynamicMessage ??
          (async (params) => (await getServerDefaults()).generateDynamicMessage(params)),
        now: () => nowDate.getTime(),
      };

      for (const candidate of candidates) {
        const result = await dispatchAutomationEvent(
          {
            tutorId: rule.tutorId,
            triggerType: rule.trigger.type,
            targetId: candidate.targetId,
            eventKey: candidate.eventKey,
            student: candidate.student,
            variables: candidate.variables,
          },
          dispatchDeps,
        );
        totalDispatched += result.actionsSucceeded;
        totalFailed += result.actionsFailed;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Cron ejecutado correctamente. Reglas procesadas: ${processedRules}. Acciones disparadas: ${totalDispatched}. Fallidas: ${totalFailed}`,
      stats: {
        processedRules,
        actionsSucceeded: totalDispatched,
        actionsFailed: totalFailed,
      },
    });
  } catch (error: unknown) {
    console.error('[AutomationsCron] Error en el motor cron:', error);
    return NextResponse.json(failure(error), { status: 500 });
  }
}
