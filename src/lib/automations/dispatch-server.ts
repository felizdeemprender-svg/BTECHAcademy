import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/firebase/admin';
import {
  getActiveRulesByTutorAndTrigger,
  hasAutomationLogWithDedupeKey,
  saveAutomationLog,
} from '@/lib/automations/db';
import { baseLayout, BRAND_COLOR, enqueueEmail } from '@/lib/emails/core';
import {
  dispatchAutomationEvent,
  type AutomationDispatchDeps,
  type AutomationDispatchResult,
  type AutomationEventInput,
} from '@/domain/automations/dispatch-event';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');
}

export function buildServerAutomationDeps(): AutomationDispatchDeps {
  return {
    listActiveRules: getActiveRulesByTutorAndTrigger,
    hasDedupeKey: hasAutomationLogWithDedupeKey,
    saveLog: saveAutomationLog,
    sendEmail: async ({ to, subject, bodyText, fromName, replyTo }) => {
      const signature = fromName || 'Tu tutor en Feliz de Emprender';
      const header = `
        <div style="text-align: left; margin-bottom: 20px; border-bottom: 2px solid ${BRAND_COLOR}; padding-bottom: 12px;">
          <h2 style="color: ${BRAND_COLOR}; margin: 0; font-size: 20px;">${escapeHtml(subject)}</h2>
        </div>
      `;
      const body = `<p style="font-size: 15px; color: #374151; line-height: 1.65;">${escapeHtml(bodyText)}</p>`;
      const html = baseLayout(header, body, signature);
      await enqueueEmail({ to, subject, html, fromName: signature, replyTo });
    },
    sendWhatsApp: async (tutorId, phone, message) => {
      const { sendWhatsAppMessage } = await import('@/lib/automations/whatsapp-client');
      return sendWhatsAppMessage(tutorId, phone, message);
    },
    addTag: async (student, tag) => {
      if (student.id && !student.id.startsWith('lead_')) {
        await adminDb
          .collection('users')
          .doc(student.id)
          .set({ automationTags: FieldValue.arrayUnion(tag) }, { merge: true });
      }
      if (student.leadId) {
        await adminDb
          .collection('leads')
          .doc(student.leadId)
          .set({ automationTags: FieldValue.arrayUnion(tag) }, { merge: true });
      }
    },
    generateDynamicMessage: async ({ tutorId, tutorRole, prompt }) => {
      const { generateWithAuditing } = await import('@/ai/genkit');
      const result = await generateWithAuditing(
        {
          prompt: `${prompt}\n\nInstrucción de formato: responde únicamente con el texto final del mensaje listo para enviar al alumno, en español natural, breve y sin comillas envolventes.`,
          config: { temperature: 0.5 },
          context: {
            uid: tutorId,
            role: tutorRole || 'mentor',
          },
        },
        'automation_dynamic_message',
        tutorId,
      );
      const text = (result?.text || '').trim();
      if (!text) {
        throw new Error('La IA no devolvió texto para el mensaje dinámico');
      }
      return text;
    },
  };
}

/**
 * Helper non-blocking para invocar desde endpoints/use-cases sin arriesgar
 * el flujo principal si ocurre un fallo de red o Firestore.
 */
export async function dispatchAutomationEventSafe(
  event: AutomationEventInput,
): Promise<AutomationDispatchResult | null> {
  if (!event.tutorId) return null;
  try {
    // Enriquecer datos del tutor (nombre/email) si no vinieron informados
    let tutorName = event.tutorName;
    let tutorEmail = event.tutorEmail;
    let tutorRole = event.tutorRole;

    if (!tutorName || !tutorEmail) {
      try {
        const tutorDoc = await adminDb.collection('users').doc(event.tutorId).get();
        if (tutorDoc.exists) {
          const td = tutorDoc.data() || {};
          tutorName = tutorName || td.displayName || td.email?.split('@')[0];
          tutorEmail = tutorEmail || td.email;
          tutorRole = tutorRole || (Array.isArray(td.roles) && td.roles.includes('admin') ? 'admin' : 'mentor');
        }
      } catch {
        // non-critical
      }
    }

    // Enriquecer teléfono/email del alumno si falta y tenemos student.id
    let student = event.student;
    if (student.id && (!student.email || !student.phone)) {
      try {
        const sDoc = await adminDb.collection('users').doc(student.id).get();
        if (sDoc.exists) {
          const sd = sDoc.data() || {};
          student = {
            ...student,
            name: student.name || sd.displayName || sd.email?.split('@')[0] || 'Alumno',
            email: student.email || sd.email,
            phone: student.phone || sd.phone || sd.whatsapp || sd.profile?.socials?.whatsapp || sd.profile?.socials?.phone,
          };
        }
      } catch {
        // non-critical
      }
    }

    return await dispatchAutomationEvent(
      { ...event, tutorName, tutorEmail, tutorRole, student },
      buildServerAutomationDeps(),
    );
  } catch (err) {
    console.warn('[Automations] Error no crítico despachando evento:', event.triggerType, err);
    return null;
  }
}
