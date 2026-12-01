import { describe, expect, it, vi } from 'vitest';

import type { FirestoreGateway } from '@/data/firestore/gateway';
import {
  hasValidTutorWhatsapp,
  validatePaymentLinkUrl,
} from '@/domain/commerce/adapters/payment-link-adapter';
import { resolveEffectivePricing } from '@/domain/commerce/pricing-model';
import { listPaymentOptions } from '@/domain/commerce/use-cases/list-payment-options';
import {
  processEnrollment,
  type CommerceGateway,
  type EmailService,
} from '@/domain/commerce/use-cases/process-enrollment';
import type { EnrollmentService } from '@/domain/commerce/payment-ports';
import { buildTutorFinancialStatement } from '@/domain/commerce/use-cases/build-tutor-financial-statement';
import type { OrderLedger } from '@/domain/commerce/order-ledger';
import {
  handleActivatePaymentLinkLead,
  handleInitiatePaymentLink,
} from '@/lib/api/payment-link-handlers';

const REAL_GETNET_LINK =
  'https://www.globalgetnet.com/get-link-and-pay/eyJjb3VudHJ5IjoiQVIiLCJ0ZW5hbnQiOiJzYW50YW5kZXIiLCJzaG9ydF9pZCI6InFYb1pWd21OeUQ1U1RKOXdxdXFrMU0ifQ==';
const SECOND_LANDING_MP_LINK = 'https://mpago.la/2xFastoriaDemo';

describe('Suite Cross-Journey: Configuración de Link de Pago por Landing, WhatsApp Obligatorio y Alta por Lead', () => {
  const tutorId = 'tutor_link_pro';
  const tutorSinWaId = 'tutor_sin_whatsapp';
  const intrusoTutorId = 'tutor_intruso_b';
  const adminId = 'admin_fastoria_root';

  const course1Id = 'course_ventas_b2b';
  const course2Id = 'course_cierre_high_ticket';
  const mentoring1Id = 'mentoring_grupal_q4';
  const course3Id = 'course_copywriting_pro';

  const landingComboId = 'landing_combo_master';
  const landingCurso3Id = 'landing_copywriting';
  const landingSinLinkId = 'landing_solo_transfer';

  /**
   * Almacén unificado en memoria que conecta FirestoreGateway + EnrollmentGateway + Leads + OrderLedger,
   * replicando el comportamiento real de las colecciones de Fastoria en producción.
   */
  function createCrossEnvironment() {
    const collections = new Map<string, Map<string, Record<string, any>>>();

    const getCol = (path: string) => {
      let col = collections.get(path);
      if (!col) {
        col = new Map<string, Record<string, any>>();
        collections.set(path, col);
      }
      return col;
    };

    const orderLedgerEntries: OrderLedger[] = [];

    // Seed usuarios
    getCol('users').set(tutorId, {
      uid: tutorId,
      email: 'tutor.link@fastoria.com',
      displayName: 'Tutor Link Pro',
      roles: ['mentor'],
      homeCountry: 'AR',
      profile: {
        socials: { whatsapp: '+54 9 11 7641-1666' },
      },
    });
    getCol('users').set(tutorSinWaId, {
      uid: tutorSinWaId,
      email: 'tutor.nowa@fastoria.com',
      displayName: 'Tutor Sin WhatsApp',
      roles: ['mentor'],
      homeCountry: 'AR',
      profile: {
        socials: { whatsapp: '' },
      },
    });

    // Seed métodos de pago activos del tutor
    getCol(`users/${tutorId}/paymentMethods`).set('pm_link_1', {
      id: 'pm_link_1',
      name: 'Link de Pago Getnet',
      type: 'payment_link',
      isActive: true,
      config: {
        providerLabel: 'Getnet Link & Pay',
        instructions: 'Envía el comprobante al WhatsApp del tutor con tu Nombre y Correo.',
        scope: 'LOCAL',
      },
    });
    getCol(`users/${tutorSinWaId}/paymentMethods`).set('pm_link_nowa', {
      id: 'pm_link_nowa',
      name: 'Link Sin WA',
      type: 'payment_link',
      isActive: true,
      config: { scope: 'LOCAL' },
    });

    // Seed catálogo (cursos y mentoría) — sin medios de pago directos en cursos
    getCol('courses').set(course1Id, {
      id: course1Id,
      title: 'Ventas B2B Escalables',
      mentorId: tutorId,
      price: 45000,
    });
    getCol('courses').set(course2Id, {
      id: course2Id,
      title: 'Cierre High Ticket',
      mentorId: tutorId,
      price: 35000,
    });
    getCol('followups').set(mentoring1Id, {
      id: mentoring1Id,
      title: 'Mentoría Grupal Q4',
      mentorId: tutorId,
      price: 25000,
    });
    getCol('courses').set(course3Id, {
      id: course3Id,
      title: 'Copywriting de Conversión',
      mentorId: tutorId,
      price: 30000,
    });

    // Seed Landings (solo las landings tienen medios de pago y vinculan 1 o varios cursos/mentorías)
    getCol('salesPages').set(landingComboId, {
      id: landingComboId,
      mentorId: tutorId,
      title: 'Pack Master Ventas (2 Cursos + Mentoría)',
      courseId: 'combo',
      productId: 'combo',
      productType: 'combo',
      bundleItems: [
        { salesPageId: 'sp_1', productId: course1Id, productType: 'course' },
        { salesPageId: 'sp_2', productId: course2Id, productType: 'course' },
        { salesPageId: 'sp_3', productId: mentoring1Id, productType: 'followup' },
      ],
      price: 80000,
      currency: 'ARS',
      status: 'activa',
      isActive: true,
      allowedPaymentMethods: ['transfer', 'payment_link'],
      pricing: {
        pricesByGateway: {
          transfer: { gatewayId: 'transfer', amount: 72000, currency: 'ARS', isActive: true },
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
    });

    getCol('salesPages').set(landingCurso3Id, {
      id: landingCurso3Id,
      mentorId: tutorId,
      title: 'Landing Copywriting Pro',
      courseId: course3Id,
      productId: course3Id,
      productType: 'course',
      price: 30000,
      currency: 'ARS',
      status: 'activa',
      isActive: true,
      allowedPaymentMethods: ['payment_link'],
      pricing: {
        pricesByGateway: {
          payment_link: {
            gatewayId: 'payment_link',
            amount: 30000,
            currency: 'ARS',
            isActive: true,
            paymentUrl: SECOND_LANDING_MP_LINK,
            providerLabel: 'Link de Mercado Pago',
          },
        },
      },
    });

    getCol('salesPages').set(landingSinLinkId, {
      id: landingSinLinkId,
      mentorId: tutorId,
      title: 'Landing Solo Transferencia',
      courseId: course1Id,
      productId: course1Id,
      productType: 'course',
      price: 45000,
      currency: 'ARS',
      status: 'activa',
      isActive: true,
      allowedPaymentMethods: ['transfer'],
      pricing: {
        pricesByGateway: {
          transfer: { gatewayId: 'transfer', amount: 45000, currency: 'ARS', isActive: true },
        },
      },
    });

    getCol('salesPages').set('landing_tutor_sin_wa', {
      id: 'landing_tutor_sin_wa',
      mentorId: tutorSinWaId,
      title: 'Landing Tutor Sin WhatsApp',
      courseId: course1Id,
      price: 20000,
      currency: 'ARS',
      status: 'activa',
      isActive: true,
      pricing: {
        pricesByGateway: {
          payment_link: {
            gatewayId: 'payment_link',
            amount: 20000,
            currency: 'ARS',
            isActive: true,
            paymentUrl: REAL_GETNET_LINK,
          },
        },
      },
    });

    const gateway: FirestoreGateway = {
      getDoc: async (colPath: string, id: string) => {
        const doc = getCol(colPath).get(id);
        if (!doc) return null;
        return { exists: true, id, data: () => doc };
      },
      listDocs: async (colPath: string) => {
        const docs = Array.from(getCol(colPath).entries()).map(([id, data]) => ({
          exists: true,
          id,
          data: () => data,
        }));
        return { docs };
      },
      listSubDocs: async (colPath: string, docId: string, subCol: string) => {
        const docs = Array.from(getCol(`${colPath}/${docId}/${subCol}`).entries()).map(([id, data]) => ({
          exists: true,
          id,
          data: () => data,
        }));
        return { docs };
      },
      queryByField: async (colPath: string, field: string, value: unknown) => {
        const docs = Array.from(getCol(colPath).entries())
          .filter(([, data]) => data[field] === value)
          .map(([id, data]) => ({ exists: true, id, data: () => data }));
        return { docs };
      },
      queryByTwoFields: async (
        colPath: string,
        f1: string,
        v1: unknown,
        f2: string,
        v2: unknown,
      ) => {
        const docs = Array.from(getCol(colPath).entries())
          .filter(([, data]) => data[f1] === v1 && data[f2] === v2)
          .map(([id, data]) => ({ exists: true, id, data: () => data }));
        return { docs };
      },
      createDoc: async (colPath: string, id: string, data: Record<string, unknown>) => {
        getCol(colPath).set(id, { id, ...data });
      },
      updateDoc: async (colPath: string, id: string, data: Record<string, unknown>) => {
        const prev = getCol(colPath).get(id) ?? {};
        getCol(colPath).set(id, { ...prev, ...data });
      },
      serverTimestamp: () => new Date('2026-12-01T14:30:00Z'),
    } as unknown as FirestoreGateway;

    // CommerceGateway real sobre el mismo store en memoria
    const commerceGateway: CommerceGateway = {
      getSalesPage: async (pageId: string) => (getCol('salesPages').get(pageId) as any) ?? null,
      checkEnrollmentExists: async (enrollmentId: string) => getCol('enrollments').has(enrollmentId),
      findOrCreateStudent: async (email: string, fallbackName: string) => {
        for (const [id, data] of getCol('users').entries()) {
          if (String(data.email || '').toLowerCase() === email.toLowerCase()) {
            return { id, name: String(data.displayName || fallbackName) };
          }
        }
        const uid = `usr_${email.replace(/[^a-z0-9]/g, '_')}`;
        getCol('users').set(uid, {
          uid,
          email,
          displayName: fallbackName,
          roles: ['alumno'],
        });
        return { id: uid, name: fallbackName };
      },
      createEnrollment: async (data: Record<string, unknown>) => {
        getCol('enrollments').set(String(data.id), data as Record<string, any>);
      },
      getProductInfo: async (productId: string, productType: string) => {
        const colName = productType === 'followup' ? 'followups' : 'courses';
        const prod = getCol(colName).get(productId);
        if (!prod) return null;
        return { price: prod.price || 0, title: prod.title || 'Producto' };
      },
      getMentorInfo: async (mentorId: string) => {
        const m = getCol('users').get(mentorId);
        return m ? { name: m.displayName, email: m.email } : null;
      },
      incrementMentorSales: async () => {},
      incrementPageConversions: async () => {},
      convertLead: async (email: string, productId: string, paymentId: string) => {
        for (const [id, lead] of getCol('leads').entries()) {
          if (lead.studentEmail === email && lead.courseId === productId) {
            getCol('leads').set(id, { ...lead, status: 'converted', paymentId });
          }
        }
      },
      recordOrder: async (_id: string, entry: Record<string, unknown>) => {
        orderLedgerEntries.push(entry as unknown as OrderLedger);
      },
    };

    const emailService: EmailService = {
      sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    };

    const enrollmentService: EnrollmentService = {
      completeEnrollment: async (input) => {
        const res = await processEnrollment({ gateway: commerceGateway, emails: emailService }, input);
        if (!res.ok) {
          return { success: false, reason: res.error.message };
        }
        return {
          success: true,
          enrollmentId: res.value.enrollmentId,
          alreadyEnrolled: res.value.alreadyEnrolled,
        };
      },
    };

    const leadMarker = {
      markLeadsConverted: async (params: {
        leadId?: string | null;
        studentEmail: string;
        landingId: string;
        paymentId: string;
      }) => {
        for (const [id, lead] of getCol('leads').entries()) {
          if (
            id === params.leadId ||
            (lead.studentEmail === params.studentEmail && lead.landingId === params.landingId)
          ) {
            getCol('leads').set(id, { ...lead, status: 'converted', paymentId: params.paymentId });
          }
        }
      },
    };

    /**
     * Réplica exacta de la consulta de la solapa "Link de Pago (Alta por Lead)"
     * (`GET /api/payments/link/leads?q=...`) sobre el store unificado.
     */
    function queryUnconvertedLeadsForTutor(mentorUid: string, searchQuery = '') {
      const q = searchQuery.trim().toLowerCase();
      const mentorLandings = new Map<string, Record<string, any>>();
      for (const [id, page] of getCol('salesPages').entries()) {
        if (page.mentorId === mentorUid) mentorLandings.set(id, page);
      }

      const activeEnrollsByEmail = new Map<string, { pageIds: Set<string>; productIds: Set<string> }>();
      for (const enroll of getCol('enrollments').values()) {
        if (enroll.mentorId !== mentorUid || enroll.status !== 'active') continue;
        const email = String(enroll.inviteEmail || '').toLowerCase();
        let entry = activeEnrollsByEmail.get(email);
        if (!entry) {
          entry = { pageIds: new Set(), productIds: new Set() };
          activeEnrollsByEmail.set(email, entry);
        }
        if (enroll.metadata?.pageId) entry.pageIds.add(enroll.metadata.pageId);
        if (enroll.productId) entry.productIds.add(enroll.productId);
      }

      const results: Array<{
        leadId: string;
        landingId: string;
        landingTitle: string;
        studentName: string;
        studentEmail: string;
      }> = [];

      for (const [leadId, lead] of getCol('leads').entries()) {
        if (lead.status === 'converted') continue;
        // Solo leads que ingresaron explícitamente por Link de Pago
        if (lead.paymentIntentMethod !== 'payment_link') continue;
        const page = mentorLandings.get(lead.landingId);
        if (!page) continue;

        const email = String(lead.studentEmail || '').toLowerCase();
        const name = String(lead.studentName || '');
        const studentEnrolls = activeEnrollsByEmail.get(email);

        if (studentEnrolls) {
          if (studentEnrolls.pageIds.has(lead.landingId)) continue;
          const requiredIds: string[] = Array.isArray(page.bundleItems) && page.bundleItems.length > 0
            ? page.bundleItems.map((b: any) => b.productId)
            : [page.productId || page.courseId].filter(Boolean);
          if (requiredIds.length > 0 && requiredIds.every((pid) => studentEnrolls.productIds.has(pid))) {
            continue;
          }
        }

        if (q && !name.toLowerCase().includes(q) && !email.includes(q)) continue;

        results.push({
          leadId,
          landingId: lead.landingId,
          landingTitle: page.title,
          studentName: name,
          studentEmail: email,
        });
      }

      return results;
    }

    return {
      getCol,
      gateway,
      enrollmentService,
      leadMarker,
      orderLedgerEntries,
      queryUnconvertedLeadsForTutor,
    };
  }

  it('1. Bloqueo por falta de WhatsApp: tutor sin WhatsApp no puede habilitar ni operar Link de Pago en ninguna capa', async () => {
    const { getCol, gateway } = createCrossEnvironment();
    const tutorSinWa = getCol('users').get(tutorSinWaId);

    // Validación UI/Dominio: perfil sin WhatsApp bloquea activar payment_link
    expect(hasValidTutorWhatsapp(tutorSinWa)).toBe(false);

    // Validación Backend: aunque la landing tenga URL Getnet, sin WhatsApp del tutor retorna 412
    const res = await handleInitiatePaymentLink(gateway, null, {
      pageId: 'landing_tutor_sin_wa',
      studentEmail: 'cliente@gmail.com',
      studentName: 'Cliente Prueba',
    });
    expect(res.status).toBe(412);
    const body = await res.json();
    expect(body.error).toMatch(/WhatsApp/i);
  });

  it('2. Configuración exclusiva por Landing: valida URL Getnet, oculta landings sin URL y expone opciones públicas sanitizadas', async () => {
    const { getCol, gateway } = createCrossEnvironment();
    const tutorProfile = getCol('users').get(tutorId);
    const comboLanding = getCol('salesPages').get(landingComboId)!;

    // 2.1 Tutor con WhatsApp habilitado
    expect(hasValidTutorWhatsapp(tutorProfile)).toBe(true);

    // 2.2 Validación de URL real de Getnet en la landing y resolución en pricing-model
    const urlValidation = validatePaymentLinkUrl(comboLanding.pricing.pricesByGateway.payment_link.paymentUrl);
    expect(urlValidation.valid).toBe(true);
    expect(urlValidation.providerLabel).toBe('Getnet Link & Pay');

    const effectivePricing = resolveEffectivePricing({
      price: comboLanding.price,
      currency: comboLanding.currency,
      pricing: comboLanding.pricing,
    });
    expect(effectivePricing.pricesByGateway.payment_link.paymentUrl).toBe(REAL_GETNET_LINK);
    expect(effectivePricing.pricesByGateway.payment_link.amount).toBe(75000);

    // 2.3 Listado público de métodos sanitizado para la landing
    const optionsRes = await listPaymentOptions(
      {
        listActiveTutorMethods: async () => Array.from(getCol(`users/${tutorId}/paymentMethods`).values()) as any,
        getMentorProfile: async () => tutorProfile as any,
      },
      { mentorId: tutorId, buyerCountry: 'AR' },
    );
    expect(optionsRes.ok).toBe(true);
    if (optionsRes.ok) {
      const linkOpt = optionsRes.value.methods.find((m) => m.type === 'payment_link');
      expect(linkOpt).toBeDefined();
      expect(linkOpt?.config.providerLabel).toBe('Getnet Link & Pay');
    }

    // 2.4 Landing sin URL de link de pago (landingSinLinkId) debe fallar con 412 aunque el tutor tenga el método activo
    const noUrlRes = await handleInitiatePaymentLink(gateway, null, {
      pageId: landingSinLinkId,
      studentEmail: 'lucia.fernandez@gmail.com',
      studentName: 'Lucía Fernández',
    });
    expect(noUrlRes.status).toBe(412);

    // 2.5 Regla de coherencia: si el tutor NO tiene dado de alta Link de Pago en Métodos de Cobro,
    // el backend debe rechazar con 412 aunque la landing tenga URL y el tutor tenga WhatsApp
    getCol(`users/${tutorId}/paymentMethods`).clear();
    const withoutGlobalPmRes = await handleInitiatePaymentLink(gateway, null, {
      pageId: landingComboId,
      studentEmail: 'lucia.fernandez@gmail.com',
      studentName: 'Lucía Fernández',
    });
    expect(withoutGlobalPmRes.status).toBe(412);
    const withoutGlobalPmBody = await withoutGlobalPmRes.json();
    expect(withoutGlobalPmBody.error).toMatch(/Métodos de Cobro/i);
  });

  it('3. Flujo Completo E2E: Cliente ingresa datos -> aviso WhatsApp -> 0 ruido en Transferencias -> Búsqueda de Leads -> Alta con Nro. Transacción -> Inscripción Multi-Producto (2 Cursos + Mentoría) + Reporte Contable', async () => {
    const {
      getCol,
      gateway,
      enrollmentService,
      leadMarker,
      orderLedgerEntries,
      queryUnconvertedLeadsForTutor,
    } = createCrossEnvironment();

    // ── ETAPA A: Cliente entra a 3 landings: 2 por Link de Pago y 1 lead histórico de Transferencia ──
    getCol('leads').set('lead_historico_otro_medio', {
      id: 'lead_historico_otro_medio',
      landingId: landingSinLinkId,
      courseId: course1Id,
      studentName: 'Lucía Fernández',
      studentEmail: 'lucia.fernandez@gmail.com',
      referidoId: null,
      status: 'pending',
      // sin paymentIntentMethod -> NO debe aparecer en la solapa de Link de Pago
    });
    getCol('leads').set('lead_lucia_combo', {
      id: 'lead_lucia_combo',
      landingId: landingComboId,
      courseId: 'combo',
      studentName: 'Lucía Fernández',
      studentEmail: 'lucia.fernandez@gmail.com',
      referidoId: 'ref_afiliado_1',
      status: 'pending',
    });
    getCol('leads').set('lead_lucia_copy', {
      id: 'lead_lucia_copy',
      landingId: landingCurso3Id,
      courseId: course3Id,
      studentName: 'Lucía Fernández',
      studentEmail: 'lucia.fernandez@gmail.com',
      referidoId: null,
      status: 'pending',
      paymentIntentMethod: 'payment_link',
    });

    const leadRecorder = {
      recordPaymentLinkLead: async (params: {
        landingId: string;
        courseId: string;
        studentEmail: string;
        studentName: string;
        referidoId: string | null;
      }) => {
        for (const [id, lead] of getCol('leads').entries()) {
          if (lead.studentEmail === params.studentEmail && lead.landingId === params.landingId) {
            getCol('leads').set(id, { ...lead, paymentIntentMethod: 'payment_link' });
            return;
          }
        }
        getCol('leads').set(`lead_${params.landingId}`, {
          ...params,
          status: 'pending',
          paymentIntentMethod: 'payment_link',
        });
      },
    };

    // ── ETAPA B: Cliente elige Link de Pago en Landing Combo -> marca lead con payment_link y recibe aviso WhatsApp ──
    const initRes = await handleInitiatePaymentLink(
      gateway,
      null,
      {
        pageId: landingComboId,
        studentEmail: 'Lucia.Fernandez@gmail.com',
        studentName: 'Lucía Fernández',
        referidoId: 'ref_afiliado_1',
      },
      { leadRecorder },
    );
    expect(initRes.status).toBe(200);
    const initData = await initRes.json();

    expect(initData.paymentUrl).toBe(REAL_GETNET_LINK);
    expect(initData.providerLabel).toBe('Getnet Link & Pay');
    expect(initData.amount).toBe(75000);
    expect(initData.tutorWhatsapp).toBe('5491176411666');
    expect(initData.whatsappReceiptUrl).toContain('https://wa.me/5491176411666?text=');
    const decodedWaMsg = decodeURIComponent(initData.whatsappReceiptUrl);
    expect(decodedWaMsg).toContain('Lucía Fernández');
    expect(decodedWaMsg).toContain('lucia.fernandez@gmail.com');
    expect(decodedWaMsg).toContain('Pack Master Ventas');

    // Garantía Cero Ruido: abrir el link NO crea ninguna orden pendiente en transferOrders
    expect(getCol('transferOrders').size).toBe(0);

    // ── ETAPA C: Tutor abre solapa "Link de Pago" y busca por nombre/correo ──
    const leadsBeforeActivation = queryUnconvertedLeadsForTutor(tutorId, 'lucia');
    expect(leadsBeforeActivation).toHaveLength(2);
    expect(leadsBeforeActivation.map((l) => l.landingId).sort()).toEqual(
      [landingComboId, landingCurso3Id].sort(),
    );

    // ── ETAPA D: Tutor selecciona Landing Combo e ingresa Número de Transacción de Getnet ──
    const activateRes = await handleActivatePaymentLinkLead(
      gateway,
      { uid: tutorId, isAdmin: false },
      {
        landingId: landingComboId,
        leadId: 'lead_lucia_combo',
        studentEmail: 'lucia.fernandez@gmail.com',
        studentName: 'Lucía Fernández',
        referidoId: 'ref_afiliado_1',
        transactionNumber: 'GETNET-884120',
      },
      {
        enrollment: enrollmentService,
        leads: leadMarker,
        nowMs: 1700001111000,
      },
    );
    expect(activateRes.status).toBe(200);
    const activateData = await activateRes.json();
    expect(activateData.transactionNumber).toBe('GETNET-884120');
    expect(activateData.amount).toBe(75000);

    // ── ETAPA E: Verificación de Inscripción Multi-Producto (2 Cursos + 1 Mentoría) ──
    const luciaEnrollments = Array.from(getCol('enrollments').values()).filter(
      (e) => e.inviteEmail === 'lucia.fernandez@gmail.com',
    );
    expect(luciaEnrollments).toHaveLength(3);
    expect(luciaEnrollments.map((e) => e.productId).sort()).toEqual(
      [course1Id, course2Id, mentoring1Id].sort(),
    );
    expect(luciaEnrollments.every((e) => e.status === 'active' && e.source === 'payment_link')).toBe(true);
    expect(luciaEnrollments.every((e) => e.metadata?.isBundle === true && e.metadata?.pageId === landingComboId)).toBe(true);

    // ── ETAPA F: Auditoría en transferOrders y actualización de la solapa de Leads ──
    const auditOrder = getCol('transferOrders').get(activateData.orderId);
    expect(auditOrder).toBeDefined();
    expect(auditOrder?.status).toBe('approved');
    expect(auditOrder?.paymentMethod).toBe('payment_link');
    expect(auditOrder?.transactionNumber).toBe('GETNET-884120');
    expect(auditOrder?.approvedBy).toBe(tutorId);

    // La solapa de Transferencias Bancarias (paymentMethod !== 'payment_link') sigue con 0 pendientes
    const bankTransfers = Array.from(getCol('transferOrders').values()).filter(
      (o) => o.paymentMethod !== 'payment_link',
    );
    expect(bankTransfers).toHaveLength(0);

    // Al volver a buscar "lucia.fernandez@gmail.com", Landing Combo desaparece y solo queda Landing Copywriting
    const leadsAfterCombo = queryUnconvertedLeadsForTutor(tutorId, 'lucia.fernandez@gmail.com');
    expect(leadsAfterCombo).toHaveLength(1);
    expect(leadsAfterCombo[0].landingId).toBe(landingCurso3Id);

    // ── ETAPA G: Consistencia Contable en OrderLedger y Reporte Financiero Mensual ──
    expect(orderLedgerEntries.length).toBe(3); // 1 asiento por producto del combo
    expect(orderLedgerEntries.every((o) => o.gatewayId === 'payment_link')).toBe(true);

    const statement = buildTutorFinancialStatement({
      tutorId,
      homeCountry: 'AR',
      homeCurrency: 'ARS',
      cycleLabel: '2026-12',
      orders: orderLedgerEntries,
      subscriptions: [],
      aiCredits: [],
    });
    expect(statement.reconciliation.isBalanced).toBe(true);
    // El combo de 3 productos ($75.000) se prorratea exactamente sin triplicar ingresos
    expect(statement.sales.grossTotalConsolidatedInHomeCurrency).toBe(75000);
    expect(statement.sales.totalGatewayFeesInHomeCurrency).toBe(3375); // 4.5% de 75.000
  });

  it('4. Seguridad, Anti-IDOR, Anti-Duplicado de Transacción y Alta posterior de Segunda Landing por Admin', async () => {
    const {
      getCol,
      gateway,
      enrollmentService,
      leadMarker,
      queryUnconvertedLeadsForTutor,
    } = createCrossEnvironment();

    getCol('leads').set('lead_1', {
      id: 'lead_1',
      landingId: landingComboId,
      courseId: 'combo',
      studentName: 'Martín Gómez',
      studentEmail: 'martin.gomez@gmail.com',
      paymentIntentMethod: 'payment_link',
      status: 'pending',
    });
    getCol('leads').set('lead_2', {
      id: 'lead_2',
      landingId: landingCurso3Id,
      courseId: course3Id,
      studentName: 'Martín Gómez',
      studentEmail: 'martin.gomez@gmail.com',
      paymentIntentMethod: 'payment_link',
      status: 'pending',
    });

    // 4.1 Sin número de transacción -> 400
    const missingTx = await handleActivatePaymentLinkLead(
      gateway,
      { uid: tutorId, isAdmin: false },
      {
        landingId: landingComboId,
        leadId: 'lead_1',
        studentEmail: 'martin.gomez@gmail.com',
        studentName: 'Martín Gómez',
        transactionNumber: '  ',
      },
      { enrollment: enrollmentService, leads: leadMarker },
    );
    expect(missingTx.status).toBe(400);

    // 4.2 Anti-IDOR: Tutor B intentando activar lead sobre landing de Tutor A -> 403
    const forbiddenRes = await handleActivatePaymentLinkLead(
      gateway,
      { uid: intrusoTutorId, isAdmin: false },
      {
        landingId: landingComboId,
        leadId: 'lead_1',
        studentEmail: 'martin.gomez@gmail.com',
        studentName: 'Martín Gómez',
        transactionNumber: 'TX-990011',
      },
      { enrollment: enrollmentService, leads: leadMarker },
    );
    expect(forbiddenRes.status).toBe(403);
    expect(getCol('enrollments').size).toBe(0);

    // 4.3 Alta legítima de Landing 1
    const firstOk = await handleActivatePaymentLinkLead(
      gateway,
      { uid: tutorId, isAdmin: false },
      {
        landingId: landingComboId,
        leadId: 'lead_1',
        studentEmail: 'martin.gomez@gmail.com',
        studentName: 'Martín Gómez',
        transactionNumber: 'TX-990011',
      },
      { enrollment: enrollmentService, leads: leadMarker, nowMs: 1700002222000 },
    );
    expect(firstOk.status).toBe(200);

    // 4.4 Anti-duplicado: intentar reutilizar el mismo número de transacción (con distinto formato) en Landing 2 -> 409 Conflict
    const dupRes = await handleActivatePaymentLinkLead(
      gateway,
      { uid: tutorId, isAdmin: false },
      {
        landingId: landingCurso3Id,
        leadId: 'lead_2',
        studentEmail: 'martin.gomez@gmail.com',
        studentName: 'Martín Gómez',
        transactionNumber: 'tx 990-011',
      },
      { enrollment: enrollmentService, leads: leadMarker },
    );
    expect(dupRes.status).toBe(409);

    // 4.5 Admin activa Landing 2 con su propio número de transacción -> 200 y 0 leads pendientes restantes
    const secondOk = await handleActivatePaymentLinkLead(
      gateway,
      { uid: adminId, isAdmin: true },
      {
        landingId: landingCurso3Id,
        leadId: 'lead_2',
        studentEmail: 'martin.gomez@gmail.com',
        studentName: 'Martín Gómez',
        transactionNumber: 'MP-554433',
      },
      { enrollment: enrollmentService, leads: leadMarker, nowMs: 1700002223000 },
    );
    expect(secondOk.status).toBe(200);

    const remainingLeads = queryUnconvertedLeadsForTutor(tutorId, 'martin');
    expect(remainingLeads).toHaveLength(0);
    expect(
      Array.from(getCol('enrollments').values()).filter((e) => e.inviteEmail === 'martin.gomez@gmail.com'),
    ).toHaveLength(4); // 3 del combo + 1 de Copywriting
  });
});
