import type { AutomationLog, AutomationRule, TriggerType } from '@/lib/automations/rules-schema';

export interface AutomationStudentTarget {
  readonly id: string;
  readonly name: string;
  readonly email?: string;
  readonly phone?: string;
  readonly leadId?: string;
}

export interface AutomationEventInput {
  readonly tutorId: string;
  readonly tutorName?: string;
  readonly tutorEmail?: string;
  readonly tutorRole?: string;
  readonly triggerType: TriggerType;
  readonly targetId?: string;
  readonly moduleId?: string;
  /** Identificador estable del evento (ej. taskId, moduleId, enrollmentId, YYYY-MM-DD) para idempotencia */
  readonly eventKey: string;
  readonly student: AutomationStudentTarget;
  readonly variables?: Record<string, string | number | undefined>;
}

export interface AutomationEmailPayload {
  readonly to: string;
  readonly subject: string;
  readonly bodyText: string;
  readonly fromName?: string;
  readonly replyTo?: string;
}

export interface AutomationDispatchDeps {
  readonly listActiveRules: (tutorId: string, triggerType: TriggerType) => Promise<AutomationRule[]>;
  readonly hasDedupeKey: (dedupeKey: string) => Promise<boolean>;
  readonly saveLog: (log: AutomationLog) => Promise<string>;
  readonly sendEmail: (payload: AutomationEmailPayload) => Promise<void>;
  readonly sendWhatsApp: (tutorId: string, phone: string, message: string) => Promise<boolean>;
  readonly addTag: (student: AutomationStudentTarget, tag: string) => Promise<void>;
  readonly generateDynamicMessage: (params: {
    tutorId: string;
    tutorRole?: string;
    prompt: string;
  }) => Promise<string>;
  readonly now?: () => number;
}

export interface AutomationDispatchResult {
  readonly rulesMatched: number;
  readonly actionsSucceeded: number;
  readonly actionsFailed: number;
  readonly actionsSkippedDuplicate: number;
}

const TRIGGER_DEFAULT_SUBJECTS: Record<TriggerType, string> = {
  inactivity: 'Te extrañamos en la plataforma',
  specific_date: 'Recordatorio importante de tu tutor',
  birthday: 'Feliz cumpleaños',
  course_completion: 'Felicitaciones por completar el curso',
  module_completion: 'Avance completado en tu curso',
  course_enrollment: 'Bienvenido/a a tu nuevo curso',
  landing_registration: 'Gracias por registrarte',
  landing_abandonment: '¿Te quedó alguna duda sobre el programa?',
  task_assigned: 'Tienes una nueva tarea asignada',
  task_completed: 'Tarea completada con éxito',
  session_scheduled: 'Confirmación de sesión agendada',
  session_closed: 'Resumen de tu sesión de mentoría',
};

export function interpolateAutomationVariables(
  template: string,
  variables: Record<string, string | number | undefined>,
): string {
  if (!template) return '';
  return template.replace(/\[([A-Za-z0-9_]+)\]/g, (full, key: string) => {
    const val = variables[key];
    if (val === undefined || val === null || val === '') return full;
    return String(val);
  });
}

function ruleMatchesEvent(rule: AutomationRule, event: AutomationEventInput): boolean {
  if (!rule.isActive) return false;
  if (rule.trigger?.type !== event.triggerType) return false;

  const configuredTarget = (rule.trigger?.config?.targetId || rule.targetId || 'all').trim();
  if (configuredTarget && configuredTarget !== 'all') {
    if (!event.targetId || event.targetId !== configuredTarget) {
      return false;
    }
  }

  if (event.triggerType === 'module_completion') {
    const configuredModule = (rule.trigger?.config?.moduleId || 'all').trim();
    if (configuredModule && configuredModule !== 'all') {
      if (!event.moduleId || event.moduleId !== configuredModule) {
        return false;
      }
    }
  }

  return true;
}

function buildVariablesMap(event: AutomationEventInput): Record<string, string | number | undefined> {
  const firstName = (event.student.name || 'Alumno').trim().split(/\s+/)[0] || 'Alumno';
  return {
    Nombre_Alumno: firstName,
    Nombre_Completo: event.student.name || 'Alumno',
    ...(event.variables || {}),
  };
}

export async function dispatchAutomationEvent(
  event: AutomationEventInput,
  deps: AutomationDispatchDeps,
): Promise<AutomationDispatchResult> {
  const now = deps.now ?? (() => Date.now());
  const allRules = await deps.listActiveRules(event.tutorId, event.triggerType);
  const matchedRules = allRules.filter((r) => ruleMatchesEvent(r, event));

  let actionsSucceeded = 0;
  let actionsFailed = 0;
  let actionsSkippedDuplicate = 0;

  if (matchedRules.length === 0) {
    return { rulesMatched: 0, actionsSucceeded, actionsFailed, actionsSkippedDuplicate };
  }

  const variables = buildVariablesMap(event);

  for (const rule of matchedRules) {
    const ruleId = rule.id || 'unknown-rule';
    const actions = Array.isArray(rule.actions) ? rule.actions : [];

    for (const action of actions) {
      const actionId = String(action.id || action.type);
      const rawConfig = typeof action.config === 'string'
        ? action.config
        : typeof action.config?.text === 'string'
          ? action.config.text
          : typeof action.config?.prompt === 'string'
            ? action.config.prompt
            : '';

      // 1. Acción interna: Tag
      if (action.type === 'tag') {
        const tagName = interpolateAutomationVariables(rawConfig, variables).trim();
        if (!tagName) continue;
        const dedupeKey = `${ruleId}:${event.student.id}:${event.eventKey}:${actionId}:tag:${tagName}`;
        if (await deps.hasDedupeKey(dedupeKey)) {
          actionsSkippedDuplicate++;
          continue;
        }
        try {
          await deps.addTag(event.student, tagName);
          await deps.saveLog({
            ruleId,
            ruleName: rule.name,
            tutorId: event.tutorId,
            studentId: event.student.id,
            studentName: event.student.name,
            actionType: 'tag',
            channel: 'tag',
            status: 'success',
            summary: `Tag "${tagName}" asignado a ${event.student.name}`,
            dedupeKey,
            timestamp: now(),
          });
          actionsSucceeded++;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          await deps.saveLog({
            ruleId,
            ruleName: rule.name,
            tutorId: event.tutorId,
            studentId: event.student.id,
            studentName: event.student.name,
            actionType: 'tag',
            channel: 'tag',
            status: 'failed',
            summary: `Error al asignar tag "${tagName}" a ${event.student.name}`,
            error: message,
            dedupeKey,
            timestamp: now(),
          });
          actionsFailed++;
        }
        continue;
      }

      // 2. Acciones de mensajería (fixed_template, dynamic_message, email)
      const sendViaEmail = Boolean(rule.channels?.email) || action.type === 'email';
      const sendViaWhatsApp = Boolean(rule.channels?.whatsapp) && action.type !== 'email';

      if (!sendViaEmail && !sendViaWhatsApp) continue;

      const emailDedupeKey = `${ruleId}:${event.student.id}:${event.eventKey}:${actionId}:email`;
      const waDedupeKey = `${ruleId}:${event.student.id}:${event.eventKey}:${actionId}:whatsapp`;

      const emailAlreadyDone = sendViaEmail ? await deps.hasDedupeKey(emailDedupeKey) : true;
      const waAlreadyDone = sendViaWhatsApp ? await deps.hasDedupeKey(waDedupeKey) : true;

      if (emailAlreadyDone && waAlreadyDone) {
        if (sendViaEmail) actionsSkippedDuplicate++;
        if (sendViaWhatsApp) actionsSkippedDuplicate++;
        continue;
      }

      const interpolated = interpolateAutomationVariables(rawConfig, variables).trim();
      let finalMessage = interpolated;

      // Si es dynamic_message, invocar IA. Si falla (ej. SALDO_INSUFICIENTE), registrar failed SIN fallback silencioso.
      if (action.type === 'dynamic_message') {
        try {
          finalMessage = await deps.generateDynamicMessage({
            tutorId: event.tutorId,
            tutorRole: event.tutorRole || 'mentor',
            prompt: interpolated || `Redacta un mensaje breve y cordial para ${event.student.name}.`,
          });
        } catch (aiErr: unknown) {
          const errMessage = aiErr instanceof Error ? aiErr.message : String(aiErr);
          const isBalanceError = errMessage.includes('SALDO_INSUFICIENTE');
          const summaryReason = isBalanceError
            ? `Envío cancelado por saldo insuficiente de IA para ${event.student.name}`
            : `Error de IA generando mensaje dinámico para ${event.student.name}`;

          if (sendViaEmail && !emailAlreadyDone) {
            await deps.saveLog({
              ruleId,
              ruleName: rule.name,
              tutorId: event.tutorId,
              studentId: event.student.id,
              studentName: event.student.name,
              actionType: action.type,
              channel: 'email',
              status: 'failed',
              summary: summaryReason,
              error: errMessage,
              dedupeKey: emailDedupeKey,
              timestamp: now(),
            });
            actionsFailed++;
          }
          if (sendViaWhatsApp && !waAlreadyDone) {
            await deps.saveLog({
              ruleId,
              ruleName: rule.name,
              tutorId: event.tutorId,
              studentId: event.student.id,
              studentName: event.student.name,
              actionType: action.type,
              channel: 'whatsapp',
              status: 'failed',
              summary: summaryReason,
              error: errMessage,
              dedupeKey: waDedupeKey,
              timestamp: now(),
            });
            actionsFailed++;
          }
          continue;
        }
      }

      if (!finalMessage) continue;

      // Despacho Canal Email
      if (sendViaEmail && !emailAlreadyDone) {
        const toEmail = event.student.email?.trim().toLowerCase();
        if (!toEmail) {
          await deps.saveLog({
            ruleId,
            ruleName: rule.name,
            tutorId: event.tutorId,
            studentId: event.student.id,
            studentName: event.student.name,
            actionType: action.type,
            channel: 'email',
            status: 'failed',
            summary: `No se pudo enviar correo a ${event.student.name}`,
            error: 'Alumno sin correo electrónico registrado',
            dedupeKey: emailDedupeKey,
            timestamp: now(),
          });
          actionsFailed++;
        } else {
          try {
            const subject = rule.name?.trim() || TRIGGER_DEFAULT_SUBJECTS[event.triggerType];
            await deps.sendEmail({
              to: toEmail,
              subject,
              bodyText: finalMessage,
              fromName: event.tutorName,
              replyTo: event.tutorEmail,
            });
            await deps.saveLog({
              ruleId,
              ruleName: rule.name,
              tutorId: event.tutorId,
              studentId: event.student.id,
              studentName: event.student.name,
              actionType: action.type,
              channel: 'email',
              status: 'success',
              summary: `Correo encolado para ${event.student.name} (${toEmail})`,
              dedupeKey: emailDedupeKey,
              timestamp: now(),
            });
            actionsSucceeded++;
          } catch (mailErr: unknown) {
            const errMessage = mailErr instanceof Error ? mailErr.message : String(mailErr);
            await deps.saveLog({
              ruleId,
              ruleName: rule.name,
              tutorId: event.tutorId,
              studentId: event.student.id,
              studentName: event.student.name,
              actionType: action.type,
              channel: 'email',
              status: 'failed',
              summary: `Fallo al encolar correo para ${event.student.name}`,
              error: errMessage,
              dedupeKey: emailDedupeKey,
              timestamp: now(),
            });
            actionsFailed++;
          }
        }
      } else if (sendViaEmail && emailAlreadyDone) {
        actionsSkippedDuplicate++;
      }

      // Despacho Canal WhatsApp (estrictamente instancia propia del tutor)
      if (sendViaWhatsApp && !waAlreadyDone) {
        const phone = event.student.phone?.trim();
        if (!phone) {
          await deps.saveLog({
            ruleId,
            ruleName: rule.name,
            tutorId: event.tutorId,
            studentId: event.student.id,
            studentName: event.student.name,
            actionType: action.type,
            channel: 'whatsapp',
            status: 'failed',
            summary: `No se pudo enviar WhatsApp a ${event.student.name}`,
            error: 'Alumno sin teléfono/WhatsApp registrado',
            dedupeKey: waDedupeKey,
            timestamp: now(),
          });
          actionsFailed++;
        } else {
          try {
            const sent = await deps.sendWhatsApp(event.tutorId, phone, finalMessage);
            await deps.saveLog({
              ruleId,
              ruleName: rule.name,
              tutorId: event.tutorId,
              studentId: event.student.id,
              studentName: event.student.name,
              actionType: action.type,
              channel: 'whatsapp',
              status: sent ? 'success' : 'failed',
              summary: sent
                ? `WhatsApp enviado a ${event.student.name} desde instancia tutor-${event.tutorId}`
                : `Fallo al enviar WhatsApp a ${event.student.name}`,
              error: sent ? undefined : `Instancia tutor-${event.tutorId} desconectada o envío rechazado por Evolution API`,
              dedupeKey: waDedupeKey,
              timestamp: now(),
            });
            if (sent) actionsSucceeded++;
            else actionsFailed++;
          } catch (waErr: unknown) {
            const errMessage = waErr instanceof Error ? waErr.message : String(waErr);
            await deps.saveLog({
              ruleId,
              ruleName: rule.name,
              tutorId: event.tutorId,
              studentId: event.student.id,
              studentName: event.student.name,
              actionType: action.type,
              channel: 'whatsapp',
              status: 'failed',
              summary: `Error enviando WhatsApp a ${event.student.name}`,
              error: errMessage,
              dedupeKey: waDedupeKey,
              timestamp: now(),
            });
            actionsFailed++;
          }
        }
      } else if (sendViaWhatsApp && waAlreadyDone) {
        actionsSkippedDuplicate++;
      }
    }
  }

  return {
    rulesMatched: matchedRules.length,
    actionsSucceeded,
    actionsFailed,
    actionsSkippedDuplicate,
  };
}
