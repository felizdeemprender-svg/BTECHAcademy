import { describe, expect, it, vi } from 'vitest';

import {
  PaymentLinkAdapter,
  buildTutorWhatsappReceiptUrl,
  detectPaymentLinkProvider,
  extractTutorWhatsappDigits,
  hasValidTutorWhatsapp,
  normalizeTransactionNumber,
  validatePaymentLinkUrl,
} from '../adapters/payment-link-adapter';
import { defaultGatewayRegistry } from '../gateway-registry';
import { initiatePaymentLink } from '../use-cases/initiate-payment-link';
import { activatePaymentLinkLead } from '../use-cases/activate-payment-link-lead';
import { listPaymentOptions } from '../use-cases/list-payment-options';
import type {
  TransferOrderCreateInput,
  TransferOrderRepository,
  TransferOrderSnapshot,
} from '../transfer-order-repository';

const REAL_GETNET_LINK =
  'https://www.globalgetnet.com/get-link-and-pay/eyJjb3VudHJ5IjoiQVIiLCJ0ZW5hbnQiOiJzYW50YW5kZXIiLCJzaG9ydF9pZCI6InFYb1pWd21OeUQ1U1RKOXdxdXFrMU0ifQ==';

function createInMemoryTransferRepo() {
  const store = new Map<string, Record<string, unknown>>();

  const repo: TransferOrderRepository = {
    async findById(orderId: string): Promise<TransferOrderSnapshot | null> {
      const raw = store.get(orderId);
      if (!raw) return null;
      return { id: orderId, ...raw };
    },
    async create(input: TransferOrderCreateInput): Promise<void> {
      store.set(input.id, { ...input });
    },
    async markRejected(orderId: string): Promise<void> {
      const existing = store.get(orderId);
      if (existing) store.set(orderId, { ...existing, status: 'rejected' });
    },
    async markApproved(orderId: string, enrollmentId: string | null): Promise<void> {
      const existing = store.get(orderId);
      if (existing) store.set(orderId, { ...existing, status: 'approved', enrollmentId });
    },
    async findByMentorOperationNumber(
      mentorId: string,
      normalizedOperationNumber: string,
    ): Promise<TransferOrderSnapshot[]> {
      const matches: TransferOrderSnapshot[] = [];
      for (const [id, raw] of store.entries()) {
        if (raw.mentorId === mentorId && raw.normalizedOperationNumber === normalizedOperationNumber) {
          matches.push({ id, ...raw });
        }
      }
      return matches;
    },
  };

  return { store, repo };
}

describe('Circuito Simplificado de Link de Pago (WhatsApp Obligatorio + Alta por Lead)', () => {
  describe('1. Validación HTTPS, detección de proveedor y helpers de WhatsApp', () => {
    it('valida el link real de Getnet Link & Pay y rechaza URLs inseguras', () => {
      const ok = validatePaymentLinkUrl(REAL_GETNET_LINK);
      expect(ok.valid).toBe(true);
      expect(ok.providerLabel).toBe('Getnet Link & Pay');
      expect(detectPaymentLinkProvider('https://mpago.la/2xAbCd')).toBe('Link de Mercado Pago');

      expect(validatePaymentLinkUrl('http://www.globalgetnet.com/pay').valid).toBe(false);
      expect(validatePaymentLinkUrl('javascript:alert(1)').valid).toBe(false);
      expect(validatePaymentLinkUrl('').valid).toBe(false);
    });

    it('extrae dígitos de WhatsApp y valida mínimo requerido en distintos formatos de perfil', () => {
      expect(extractTutorWhatsappDigits('+54 9 11 7641-1666')).toBe('5491176411666');
      expect(extractTutorWhatsappDigits('https://wa.me/5491176411666?text=hola')).toBe('5491176411666');
      expect(hasValidTutorWhatsapp({ profile: { socials: { whatsapp: '+54 9 11 7641-1666' } } })).toBe(true);
      expect(hasValidTutorWhatsapp({ profile: { socials: { whatsapp: '' } } })).toBe(false);
      expect(hasValidTutorWhatsapp({ profile: { socials: { whatsapp: '123' } } })).toBe(false);

      const waUrl = buildTutorWhatsappReceiptUrl('+54 9 11 7641-1666', {
        studentName: 'Juan Pérez',
        studentEmail: 'juan@gmail.com',
        pageTitle: 'Combo Curso + Mentoría',
        amount: 48000,
        currency: 'ARS',
      });
      expect(waUrl).toContain('https://wa.me/5491176411666?text=');
      expect(decodeURIComponent(waUrl!)).toContain('Juan Pérez');
      expect(decodeURIComponent(waUrl!)).toContain('juan@gmail.com');
    });

    it('está registrado en defaultGatewayRegistry y sanitiza opciones públicas', async () => {
      const adapter = defaultGatewayRegistry.get('payment_link');
      expect(adapter).toBeInstanceOf(PaymentLinkAdapter);
      expect(adapter?.isManual).toBe(true);

      const res = await listPaymentOptions(
        {
          listActiveTutorMethods: async () => [
            {
              id: 'pm_link_1',
              name: 'Link Getnet',
              type: 'payment_link',
              config: {
                providerLabel: 'Getnet Link & Pay',
                instructions: 'Enviar comprobante por WhatsApp',
                scope: 'LOCAL',
                secretInternal: 'NO_EXPONER',
              },
            },
          ],
        },
        { mentorId: 'mentor_1' },
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.methods[0].config).toEqual({
          providerLabel: 'Getnet Link & Pay',
          instructions: 'Enviar comprobante por WhatsApp',
          scope: 'LOCAL',
        });
      }
    });
  });

  describe('2. Preparación del Link de Pago (prerrequisito WhatsApp + cero ruido en transferOrders)', () => {
    it('bloquea con 412 si el tutor NO tiene número de WhatsApp configurado', async () => {
      const res = await initiatePaymentLink(
        {
          pages: {
            findById: async () => ({
              id: 'landing_1',
              mentorId: 'mentor_sin_wa',
              title: 'Curso A',
              price: 45000,
              status: 'activa',
              isActive: true,
              pricing: {
                pricesByGateway: {
                  payment_link: {
                    gatewayId: 'payment_link',
                    amount: 45000,
                    currency: 'ARS',
                    isActive: true,
                    paymentUrl: REAL_GETNET_LINK,
                  },
                },
              },
            }),
          },
          payments: {
            findTutorMethodByType: async () => ({ id: 'pm_1', name: 'Link', type: 'payment_link', config: {} }),
            getMentorProfile: async () => ({ email: 'tutor@fastoria.com', profile: { socials: { whatsapp: '' } } }),
          } as any,
        },
        { pageId: 'landing_1', studentEmail: 'alumno@gmail.com', studentName: 'Juan Pérez' },
      );

      expect(res.ok).toBe(false);
    });

    it('bloquea con 412 si la landing NO tiene link de pago configurado (exclusivo por landing)', async () => {
      const res = await initiatePaymentLink(
        {
          pages: {
            findById: async () => ({
              id: 'landing_sin_url',
              mentorId: 'mentor_con_wa',
              title: 'Curso B',
              price: 45000,
              status: 'activa',
              isActive: true,
              pricing: { pricesByGateway: {} },
            }),
          },
          payments: {
            findTutorMethodByType: async () => ({ id: 'pm_1', name: 'Link', type: 'payment_link', config: {} }),
            getMentorProfile: async () => ({
              email: 'tutor@fastoria.com',
              profile: { socials: { whatsapp: '+54 9 11 7641-1666' } },
            }),
          } as any,
        },
        { pageId: 'landing_sin_url', studentEmail: 'alumno@gmail.com', studentName: 'Juan Pérez' },
      );

      expect(res.ok).toBe(false);
    });

    it('retorna URL del link + link de WhatsApp prearmado cuando tutor tiene WhatsApp y landing tiene URL', async () => {
      const res = await initiatePaymentLink(
        {
          pages: {
            findById: async () => ({
              id: 'landing_ok',
              mentorId: 'mentor_con_wa',
              title: 'Combo Curso + Mentoría',
              price: 50000,
              status: 'activa',
              isActive: true,
              pricing: {
                pricesByGateway: {
                  payment_link: {
                    gatewayId: 'payment_link',
                    amount: 48000,
                    currency: 'ARS',
                    isActive: true,
                    paymentUrl: REAL_GETNET_LINK,
                  },
                },
              },
            }),
          },
          payments: {
            findTutorMethodByType: async () => ({ id: 'pm_1', name: 'Link', type: 'payment_link', config: {} }),
            getMentorProfile: async () => ({
              email: 'tutor@fastoria.com',
              profile: { socials: { whatsapp: '+54 9 11 7641-1666' } },
            }),
          } as any,
        },
        { pageId: 'landing_ok', studentEmail: 'Juan@Gmail.com', studentName: 'Juan Pérez' },
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.paymentUrl).toBe(REAL_GETNET_LINK);
        expect(res.value.providerLabel).toBe('Getnet Link & Pay');
        expect(res.value.amount).toBe(48000);
        expect(res.value.tutorWhatsapp).toBe('5491176411666');
        expect(res.value.whatsappReceiptUrl).toContain('https://wa.me/5491176411666?text=');
      }
    });
  });

  describe('3. Activación de paquete de landing desde solapa Link de Pago (requiere Nro. Transacción)', () => {
    it('inscribe al lead en el paquete completo de la landing, audita Nro. de Transacción, marca lead convertido y bloquea duplicados', async () => {
      const { store, repo } = createInMemoryTransferRepo();
      const completeEnrollment = vi.fn().mockResolvedValue({ success: true, enrollmentId: 'enroll_combo_1' });
      const markLeadsConverted = vi.fn().mockResolvedValue(undefined);

      const pageLookup = {
        findById: async () => ({
          id: 'landing_combo_1',
          mentorId: 'mentor_A',
          title: 'Pack 2 Cursos + Mentoría',
          price: 80000,
          currency: 'ARS',
          pricing: {
            pricesByGateway: {
              payment_link: {
                gatewayId: 'payment_link',
                amount: 75000,
                currency: 'ARS',
                isActive: true,
                paymentUrl: REAL_GETNET_LINK,
                providerLabel: 'Getnet Link & Pay',
              },
            },
          },
        }),
      };

      // 1) Sin número de transacción -> rechazado
      const noTx = await activatePaymentLinkLead(
        { pages: pageLookup, transfers: repo, enrollment: { completeEnrollment }, leads: { markLeadsConverted } },
        {
          landingId: 'landing_combo_1',
          leadId: 'lead_1',
          studentEmail: 'maria@gmail.com',
          studentName: 'María López',
          transactionNumber: '',
          callerId: 'mentor_A',
        },
      );
      expect(noTx.ok).toBe(false);
      expect(completeEnrollment).not.toHaveBeenCalled();

      // 2) Anti-IDOR: otro tutor intentando activar lead en landing ajena -> rechazado
      const intruso = await activatePaymentLinkLead(
        { pages: pageLookup, transfers: repo, enrollment: { completeEnrollment }, leads: { markLeadsConverted } },
        {
          landingId: 'landing_combo_1',
          leadId: 'lead_1',
          studentEmail: 'maria@gmail.com',
          studentName: 'María López',
          transactionNumber: 'TX-482910',
          callerId: 'mentor_INTRUSO',
        },
      );
      expect(intruso.ok).toBe(false);
      expect(completeEnrollment).not.toHaveBeenCalled();

      // 3) Tutor dueño activa con número de transacción válido -> inscribe + guarda orden aprobada + convierte lead
      const ok = await activatePaymentLinkLead(
        {
          pages: pageLookup,
          transfers: repo,
          enrollment: { completeEnrollment },
          leads: { markLeadsConverted },
          nowMs: 1700000001234,
        },
        {
          landingId: 'landing_combo_1',
          leadId: 'lead_1',
          studentEmail: 'Maria@Gmail.com',
          studentName: 'María López',
          referidoId: 'ref_77',
          transactionNumber: 'TX-482910',
          callerId: 'mentor_A',
        },
      );

      expect(ok.ok).toBe(true);
      if (ok.ok) {
        expect(ok.value.amount).toBe(75000);
        expect(ok.value.transactionNumber).toBe('TX-482910');
        expect(store.get(ok.value.orderId)?.status).toBe('approved');
        expect(store.get(ok.value.orderId)?.paymentMethod).toBe('payment_link');
        expect(store.get(ok.value.orderId)?.transactionNumber).toBe('TX-482910');
        expect(store.get(ok.value.orderId)?.normalizedOperationNumber).toBe(normalizeTransactionNumber('TX-482910'));
      }

      expect(completeEnrollment).toHaveBeenCalledWith({
        paymentId: 'plnk_landin_1700000001234',
        status: 'approved',
        externalReference: JSON.stringify({
          pageId: 'landing_combo_1',
          studentEmail: 'maria@gmail.com',
          studentName: 'María López',
          mentorId: 'mentor_A',
          referidoId: 'ref_77',
          gateway: 'payment_link',
        }),
      });
      expect(markLeadsConverted).toHaveBeenCalledWith({
        leadId: 'lead_1',
        studentEmail: 'maria@gmail.com',
        landingId: 'landing_combo_1',
        paymentId: 'plnk_landin_1700000001234',
      });

      // 4) Anti-duplicado: intentar reutilizar el mismo número de transacción en otro alumno -> 409 Conflict
      const dup = await activatePaymentLinkLead(
        { pages: pageLookup, transfers: repo, enrollment: { completeEnrollment }, leads: { markLeadsConverted } },
        {
          landingId: 'landing_combo_1',
          leadId: 'lead_2',
          studentEmail: 'otro@gmail.com',
          studentName: 'Otro Comprador',
          transactionNumber: 'tx 482-910',
          callerId: 'mentor_A',
        },
      );
      expect(dup.ok).toBe(false);
    });
  });
});
