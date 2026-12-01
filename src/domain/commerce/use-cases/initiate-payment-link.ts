/**
 * Comercio — Preparar acceso a Link de Pago Externo (exclusivo por Landing).
 *
 * Reglas de negocio:
 * - Solo disponible si la landing está activa y tiene una URL `https://` en
 *   `pricing.pricesByGateway.payment_link.paymentUrl`.
 * - Prerrequisito obligatorio: el tutor DEBE tener un número de WhatsApp válido
 *   en su perfil (`profile.socials.whatsapp`); si no lo tiene, se bloquea (412).
 * - NO crea registros pendientes en `transferOrders` (evita contaminar la bandeja
 *   de transferencias). El cliente queda registrado como Lead en la landing y
 *   envía su comprobante con Nombre y Correo al WhatsApp del tutor.
 */
import { z } from 'zod';

import { err, ok, type Result } from '@/domain/shared/result';
import { notFound, validationError, type DomainError } from '@/domain/shared/errors';

import {
  buildTutorWhatsappReceiptUrl,
  extractWhatsappFromProfile,
  validatePaymentLinkUrl,
} from '../adapters/payment-link-adapter';
import type { SalesPageLookup } from '../sales-page-lookup';
import type { PaymentMethodRepository } from '../payment-method-repository';
import { legacyHttpError } from './legacy-response';

export const InitiatePaymentLinkInputSchema = z.object({
  pageId: z.string().nullish(),
  studentEmail: z.string().nullish(),
  studentName: z.string().nullish(),
  referidoId: z.string().nullish(),
});
export type InitiatePaymentLinkInput = z.infer<typeof InitiatePaymentLinkInputSchema>;

export interface PaymentLinkLeadRecorder {
  recordPaymentLinkLead(params: {
    readonly landingId: string;
    readonly courseId: string;
    readonly studentEmail: string;
    readonly studentName: string;
    readonly referidoId: string | null;
  }): Promise<void>;
}

export interface InitiatePaymentLinkDeps {
  readonly pages: SalesPageLookup;
  readonly payments: PaymentMethodRepository;
  readonly leadRecorder?: PaymentLinkLeadRecorder;
}

export interface InitiatePaymentLinkResult {
  readonly paymentUrl: string;
  readonly providerLabel: string;
  readonly instructions: string;
  readonly amount: number;
  readonly currency: string;
  readonly pageTitle: string;
  readonly tutorWhatsapp: string;
  readonly whatsappReceiptUrl: string;
}

export async function initiatePaymentLink(
  deps: InitiatePaymentLinkDeps,
  rawInput: unknown,
): Promise<Result<InitiatePaymentLinkResult, DomainError>> {
  const parsed = InitiatePaymentLinkInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return err(validationError('pageId, studentName y studentEmail son obligatorios'));
  }

  const { pageId, studentEmail, studentName, referidoId } = parsed.data;
  if (!pageId || !studentEmail) {
    return err(validationError('pageId y studentEmail son obligatorios'));
  }

  const normalizedEmail = studentEmail.toLowerCase().trim();
  const resolvedStudentName = (studentName || '').trim() || normalizedEmail.split('@')[0] || 'Alumno';

  const page = await deps.pages.findById(pageId);
  if (!page) {
    return err(notFound('Página no encontrada'));
  }

  const pageRaw = page as unknown as Record<string, unknown>;
  const pStatus = pageRaw.status;
  const pIsActive = pageRaw.isActive;
  if (pStatus === 'pendiente' || pIsActive === false || pStatus === 'archivada' || pStatus === 'expirada') {
    return err(
      legacyHttpError(403, {
        error: 'El link de pago no está disponible para landings en estado pendiente o inactivas.',
      }),
    );
  }

  const mentorId = typeof page.mentorId === 'string' ? page.mentorId : '';
  const pageTitle = typeof page.title === 'string' ? page.title : 'Curso';
  if (!mentorId) {
    return err(notFound('Página sin mentor asignado'));
  }

  const pricingConfig = pageRaw.pricing as
    | { pricesByGateway?: Record<string, Record<string, unknown>> }
    | undefined;
  const linkPricing = pricingConfig?.pricesByGateway?.payment_link;
  const rawPaymentUrl =
    (typeof linkPricing?.paymentUrl === 'string' ? linkPricing.paymentUrl : '') ||
    (typeof pageRaw.paymentLinkUrl === 'string' ? pageRaw.paymentLinkUrl : '');

  const urlCheck = validatePaymentLinkUrl(rawPaymentUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return err(
      legacyHttpError(412, {
        error: urlCheck.error || 'Esta landing no tiene un link de pago HTTPS configurado.',
      }),
    );
  }

  const method = await deps.payments.findTutorMethodByType(mentorId, 'payment_link');
  if (!method) {
    return err(
      legacyHttpError(412, {
        error: 'El tutor no tiene el medio Link de Pago activo en sus Métodos de Cobro.',
      }),
    );
  }

  // Regla obligatoria: el tutor debe tener un número de WhatsApp configurado
  const profile = await deps.payments.getMentorProfile(mentorId);
  const tutorWhatsapp = extractWhatsappFromProfile(profile);
  if (tutorWhatsapp.length < 8) {
    return err(
      legacyHttpError(412, {
        error: 'El tutor debe configurar su número de WhatsApp antes de ofrecer un Link de Pago.',
      }),
    );
  }

  const methodCfg = method.config ?? {};
  const fallbackPrice = typeof page.price === 'number' ? page.price : 0;
  const finalAmount =
    typeof linkPricing?.amount === 'number' && linkPricing.amount >= 0 ? linkPricing.amount : fallbackPrice;
  const finalCurrency =
    typeof linkPricing?.currency === 'string' && linkPricing.currency.trim()
      ? linkPricing.currency.trim().toUpperCase()
      : typeof pageRaw.currency === 'string'
        ? pageRaw.currency.trim().toUpperCase()
        : 'ARS';

  const providerLabel =
    (typeof linkPricing?.providerLabel === 'string' && linkPricing.providerLabel.trim()) ||
    (typeof methodCfg.providerLabel === 'string' && methodCfg.providerLabel.trim()) ||
    urlCheck.providerLabel ||
    'Link de Pago';

  const instructions =
    typeof methodCfg.instructions === 'string' && methodCfg.instructions.trim()
      ? methodCfg.instructions.trim()
      : 'Al finalizar el pago, envía el comprobante al WhatsApp del tutor indicando tu Nombre y Apellido y Correo Electrónico para activar el acceso.';

  const whatsappReceiptUrl = buildTutorWhatsappReceiptUrl(tutorWhatsapp, {
    studentName: resolvedStudentName,
    studentEmail: normalizedEmail,
    pageTitle,
    amount: finalAmount,
    currency: finalCurrency,
  });

  if (!whatsappReceiptUrl) {
    return err(
      legacyHttpError(412, {
        error: 'El tutor debe configurar un número de WhatsApp válido antes de ofrecer un Link de Pago.',
      }),
    );
  }

  // Marcar explícitamente este lead como originado por Link de Pago
  // para que la solapa "Link de Pago" solo liste leads de este medio.
  if (deps.leadRecorder) {
    try {
      const courseId =
        (typeof pageRaw.courseId === 'string' && pageRaw.courseId) ||
        (typeof pageRaw.productId === 'string' && pageRaw.productId) ||
        'combo';
      await deps.leadRecorder.recordPaymentLinkLead({
        landingId: pageId,
        courseId,
        studentEmail: normalizedEmail,
        studentName: resolvedStudentName,
        referidoId: referidoId || null,
      });
    } catch (leadErr) {
      console.warn('[InitiatePaymentLink] Error registrando lead de Link de Pago (no crítico):', leadErr);
    }
  }

  return ok({
    paymentUrl: urlCheck.normalizedUrl,
    providerLabel,
    instructions,
    amount: finalAmount,
    currency: finalCurrency,
    pageTitle,
    tutorWhatsapp,
    whatsappReceiptUrl,
  });
}
