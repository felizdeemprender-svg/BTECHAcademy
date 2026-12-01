/**
 * Comercio — Alta de paquete de una Landing para un Lead que pagó por Link de Pago.
 *
 * Flujo directo del tutor desde la solapa "Link de Pago" en Transferencias:
 * 1. El tutor recibe el comprobante del alumno por WhatsApp con Nombre y Correo.
 * 2. Busca al lead en la solapa, ve las landings donde fue lead sin convertirse en alumno.
 * 3. Selecciona la landing e ingresa el Número de Transacción del pago (obligatorio).
 * 4. Este caso de uso:
 *    - Valida ownership de la landing y anti-duplicado del número de transacción.
 *    - Dispara `completeEnrollment` con `gateway: 'payment_link'` sobre el `pageId`
 *      (inscribiendo automáticamente en TODOS los cursos y mentorías de esa landing).
 *    - Registra la orden aprobada en `transferOrders` para auditoría y reportes.
 *    - Marca el lead como `converted` para que salga de la lista de pendientes.
 */
import { z } from 'zod';

import { err, ok, type Result } from '@/domain/shared/result';
import {
  conflict,
  forbidden,
  notFound,
  validationError,
  type DomainError,
} from '@/domain/shared/errors';

import { normalizeTransactionNumber } from '../adapters/payment-link-adapter';
import type { SalesPageLookup } from '../sales-page-lookup';
import type { PaymentMethodRepository } from '../payment-method-repository';
import type { TransferOrderRepository } from '../transfer-order-repository';
import type { EnrollmentService } from '../payment-ports';

export const ActivatePaymentLinkLeadInputSchema = z.object({
  landingId: z.string().nullish(),
  leadId: z.string().nullish(),
  studentEmail: z.string().nullish(),
  studentName: z.string().nullish(),
  transactionNumber: z.string().nullish(),
  referidoId: z.string().nullish(),
  callerId: z.string().nullish(),
  isAdmin: z.boolean().optional(),
});
export type ActivatePaymentLinkLeadInput = z.infer<typeof ActivatePaymentLinkLeadInputSchema>;

export interface LeadConversionMarker {
  markLeadsConverted(params: {
    readonly leadId?: string | null;
    readonly studentEmail: string;
    readonly landingId: string;
    readonly paymentId: string;
  }): Promise<void>;
}

export interface ActivatePaymentLinkLeadDeps {
  readonly pages: SalesPageLookup;
  readonly payments?: Pick<PaymentMethodRepository, 'getMentorProfile'>;
  readonly transfers: TransferOrderRepository;
  readonly enrollment: EnrollmentService;
  readonly leads?: LeadConversionMarker;
  readonly nowMs?: number;
}

export interface ActivatePaymentLinkLeadResult {
  readonly orderId: string;
  readonly enrollmentId?: string;
  readonly transactionNumber: string;
  readonly amount: number;
  readonly currency: string;
}

export async function activatePaymentLinkLead(
  deps: ActivatePaymentLinkLeadDeps,
  rawInput: unknown,
): Promise<Result<ActivatePaymentLinkLeadResult, DomainError>> {
  const parsed = ActivatePaymentLinkLeadInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return err(validationError('Datos incompletos para activar el paquete'));
  }

  const landingId = (parsed.data.landingId || '').trim();
  const leadId = (parsed.data.leadId || '').trim() || null;
  const studentEmail = (parsed.data.studentEmail || '').toLowerCase().trim();
  const studentName = (parsed.data.studentName || '').trim() || studentEmail.split('@')[0] || 'Alumno';
  const transactionNumber = (parsed.data.transactionNumber || '').trim();
  const referidoId = (parsed.data.referidoId || '').trim() || null;
  const callerId = (parsed.data.callerId || '').trim();
  const isAdmin = !!parsed.data.isAdmin;

  if (!landingId || !studentEmail || !callerId) {
    return err(validationError('landingId, studentEmail y autenticación del tutor son obligatorios'));
  }

  if (transactionNumber.length < 3) {
    return err(validationError('Debes ingresar el número de transacción del pago (mínimo 3 caracteres).'));
  }

  const page = await deps.pages.findById(landingId);
  if (!page) {
    return err(notFound('Landing no encontrada'));
  }

  const mentorId = typeof page.mentorId === 'string' ? page.mentorId : '';
  if (!mentorId) {
    return err(notFound('La landing no tiene mentor asignado'));
  }

  if (!isAdmin && mentorId !== callerId) {
    return err(forbidden('No tienes permisos para activar alumnos en una landing de otro tutor'));
  }

  const normalizedTx = normalizeTransactionNumber(transactionNumber);
  if (deps.transfers.findByMentorOperationNumber && normalizedTx) {
    const duplicates = await deps.transfers.findByMentorOperationNumber(mentorId, normalizedTx);
    const activeDup = duplicates.find((o) => o.status !== 'rejected');
    if (activeDup) {
      return err(
        conflict(
          `El número de transacción "${transactionNumber}" ya fue registrado anteriormente (orden ${String(activeDup.referenceCode || activeDup.id)}).`,
        ),
      );
    }
  }

  const pageRaw = page as unknown as Record<string, unknown>;
  const pricingConfig = pageRaw.pricing as
    | { pricesByGateway?: Record<string, Record<string, unknown>> }
    | undefined;
  const linkPricing = pricingConfig?.pricesByGateway?.payment_link;
  const fallbackPrice = typeof page.price === 'number' ? page.price : 0;
  const amount =
    typeof linkPricing?.amount === 'number' && linkPricing.amount >= 0 ? linkPricing.amount : fallbackPrice;
  const currency =
    typeof linkPricing?.currency === 'string' && linkPricing.currency.trim()
      ? linkPricing.currency.trim().toUpperCase()
      : typeof pageRaw.currency === 'string'
        ? pageRaw.currency.trim().toUpperCase()
        : 'ARS';
  const providerLabel =
    (typeof linkPricing?.providerLabel === 'string' && linkPricing.providerLabel.trim()) || 'Link de Pago';
  const paymentUrl = typeof linkPricing?.paymentUrl === 'string' ? linkPricing.paymentUrl : '';
  const pageTitle = typeof page.title === 'string' ? page.title : 'Curso';

  const nowMs = deps.nowMs ?? Date.now();
  const orderId = `plnk_${landingId.substring(0, 6)}_${nowMs}`;
  const referenceCode = `PLNK-${normalizedTx.slice(-8) || orderId.slice(-6).toUpperCase()}`;

  const externalReference = JSON.stringify({
    pageId: landingId,
    studentEmail,
    studentName,
    mentorId,
    referidoId,
    gateway: 'payment_link',
  });

  const enrollResult = await deps.enrollment.completeEnrollment({
    paymentId: orderId,
    externalReference,
    status: 'approved',
  });

  if (!enrollResult.success && !enrollResult.alreadyEnrolled) {
    return err(
      validationError(enrollResult.reason || 'No se pudo completar la inscripción del alumno en la landing'),
    );
  }

  let mentorEmail = '';
  if (deps.payments) {
    try {
      const prof = await deps.payments.getMentorProfile(mentorId);
      if (typeof prof?.email === 'string') mentorEmail = prof.email;
    } catch {
      // no crítico
    }
  }

  await deps.transfers.create({
    id: orderId,
    pageId: landingId,
    pageTitle,
    mentorId,
    mentorEmail,
    studentEmail,
    studentName,
    amount,
    currency,
    paymentMethod: 'payment_link',
    paymentUrl,
    providerLabel,
    transactionNumber,
    normalizedOperationNumber: normalizedTx,
    approvedBy: callerId,
    enrollmentId: enrollResult.enrollmentId || null,
    bankDetails: { alias: '', cbu: '', bankName: providerLabel, titularName: '' },
    referenceCode,
    referidoId,
    status: 'approved',
  });

  if (deps.leads) {
    try {
      await deps.leads.markLeadsConverted({
        leadId,
        studentEmail,
        landingId,
        paymentId: orderId,
      });
    } catch (leadErr) {
      console.warn('[ActivatePaymentLinkLead] Error marcando lead convertido (no crítico):', leadErr);
    }
  }

  return ok({
    orderId,
    enrollmentId: enrollResult.enrollmentId,
    transactionNumber,
    amount,
    currency,
  });
}
