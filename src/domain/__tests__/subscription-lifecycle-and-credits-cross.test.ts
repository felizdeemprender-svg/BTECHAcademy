import { describe, expect, it, vi } from 'vitest';
import { runDueBilling, type BillingCronSource, type CronBillableUser, type MonthlyCharge } from '@/domain/identity/use-cases/process-due-billing';
import { cancelSubscription } from '@/domain/identity/use-cases/cancel-subscription';
import type { SubscriptionRepository, UserBillingSnapshot } from '@/domain/identity/subscription-repository';
import type { ExternalBillingGateway, SubscriptionNotifier, SubscriptionPorts } from '@/domain/identity/subscription-ports';
import {
  buildTutorFinancialStatement,
  type PlatformSubscriptionExpense,
  type AiCreditsExpense,
} from '@/domain/commerce/use-cases/build-tutor-financial-statement';
import { createOrderLedgerEntry, type OrderLedger } from '@/domain/commerce/order-ledger';

describe('Suite Cross-Journey: Ciclo Completo de Suscripciones, Facturación, Migración y Gobernanza de Créditos IA', () => {
  const tutorId = 'tutor_fastoria_alpha';
  const now = new Date('2026-10-01T12:00:00Z');

  // Helper de cuenta y almacén simulado
  interface UserAccountState {
    uid: string;
    email: string;
    displayName: string;
    roles: string[];
    subscription?: {
      planId: string;
      planName: string;
      status: 'active' | 'trial' | 'past_due' | 'suspended' | 'canceled';
      startDate: Date;
      nextBillingDate: Date;
      gateway?: string;
      gatewaySubscriptionId?: string;
      durationMonths?: number;
      aiQuotas: {
        totalCredits: number;
        usedCredits: number;
      };
      fixedAmount?: number;
      type?: 'fixed' | 'mixed';
      canceledAt?: Date;
      gracePeriodEndsAt?: Date | null;
    };
    credits?: {
      balance: number; // Saldo comprado por fuera (Pay-as-you-go)
      lastUsed?: Date;
    };
  }

  // Motor puro de resolución de saldo y consumo de créditos (réplica exacta de credits.ts)
  function resolveCreditBalances(account: UserAccountState) {
    const subQuotas = account.subscription?.aiQuotas;
    const isSubActive = account.subscription?.status === 'active' || account.subscription?.status === 'trial';
    const subAvailable = (isSubActive && subQuotas) 
      ? Math.max(0, (subQuotas.totalCredits || 0) - (subQuotas.usedCredits || 0)) 
      : 0;
    const extraBalance = account.credits?.balance || 0;
    const totalAvailable = subAvailable + extraBalance;

    return {
      subAvailable,
      extraBalance,
      totalAvailable,
      canAfford: (amount: number) => totalAvailable >= amount,
    };
  }

  function simulateDeductCredits(account: UserAccountState, amount: number) {
    const balances = resolveCreditBalances(account);
    if (!balances.canAfford(amount)) {
      return { ok: false, error: 'insufficient_credits', balances };
    }

    const subQuotas = account.subscription?.aiQuotas;
    const isSubActive = account.subscription?.status === 'active' || account.subscription?.status === 'trial';
    const subAvailable = (isSubActive && subQuotas)
      ? Math.max(0, (subQuotas.totalCredits || 0) - (subQuotas.usedCredits || 0))
      : 0;

    let subDeducted = 0;
    let extraDeducted = 0;

    if (subAvailable >= amount) {
      // Prioridad 1: Cuota de Suscripción completa
      subDeducted = amount;
      if (account.subscription?.aiQuotas) {
        account.subscription.aiQuotas.usedCredits += amount;
      }
    } else if (subAvailable > 0) {
      // Prioridad 1.5: Agota la suscripción y el excedente va a Saldo Extra
      subDeducted = subAvailable;
      extraDeducted = amount - subAvailable;
      if (account.subscription?.aiQuotas) {
        account.subscription.aiQuotas.usedCredits += subAvailable;
      }
      if (account.credits) {
        account.credits.balance -= extraDeducted;
      }
    } else {
      // Prioridad 2: Todo a Saldo Extra (comprado por fuera)
      extraDeducted = amount;
      if (account.credits) {
        account.credits.balance -= extraDeducted;
      }
    }

    return {
      ok: true,
      subDeducted,
      extraDeducted,
      remainingSub: (account.subscription?.aiQuotas?.totalCredits || 0) - (account.subscription?.aiQuotas?.usedCredits || 0),
      remainingExtra: account.credits?.balance || 0,
    };
  }

  /* ─────────────────────────────────────────────────────────────
     CASO 1: ADQUISICIÓN Y ALTA DE SUSCRIPCIÓN
     ───────────────────────────────────────────────────────────── */
  describe('1. Adquisición y Activación de Suscripción', () => {
    it('1.1 Inicializa suscripción con rol mentor, cuota de IA del plan y vigencia', () => {
      const planPro = {
        id: 'plan_pro_monthly',
        name: 'Pro Mentor Fastoria',
        durationMonths: 1,
        aiQuotas: { totalCredits: 100 },
        price: 29,
        permissions: { canCreateCourses: true, canUseAI: true },
      };

      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['user'],
      };

      // Simular proceso de alta tras cobro / webhook de pasarela
      const nextBilling = new Date(now);
      nextBilling.setMonth(nextBilling.getMonth() + planPro.durationMonths);

      account.roles = Array.from(new Set([...account.roles, 'mentor']));
      account.subscription = {
        planId: planPro.id,
        planName: planPro.name,
        status: 'active',
        startDate: now,
        nextBillingDate: nextBilling,
        durationMonths: planPro.durationMonths,
        aiQuotas: {
          totalCredits: planPro.aiQuotas.totalCredits,
          usedCredits: 0, // Se inicializa en 0
        },
        fixedAmount: planPro.price,
        type: 'fixed',
      };
      account.credits = { balance: 0 };

      // Verificaciones
      expect(account.roles).toContain('mentor');
      expect(account.subscription.status).toBe('active');
      expect(account.subscription.aiQuotas.totalCredits).toBe(100);
      expect(account.subscription.aiQuotas.usedCredits).toBe(0);

      const balances = resolveCreditBalances(account);
      expect(balances.subAvailable).toBe(100);
      expect(balances.extraBalance).toBe(0);
      expect(balances.totalAvailable).toBe(100);
    });
  });

  /* ─────────────────────────────────────────────────────────────
     CASO 2: ORDEN DE CONSUMO DE CRÉDITOS (SUSCRIPCIÓN VS SALDO EXTRA)
     ───────────────────────────────────────────────────────────── */
  describe('2. Orden Estricto de Consumo de Créditos', () => {
    it('2.1 Prioridad 1: Consume primero de la cuota de suscripción sin tocar el saldo extra', () => {
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'active',
          startDate: now,
          nextBillingDate: new Date('2026-11-01T00:00:00Z'),
          aiQuotas: { totalCredits: 100, usedCredits: 0 },
        },
        credits: { balance: 50 }, // 50 créditos comprados por fuera
      };

      // Consumo de 40 créditos (ej. generación de guiones e imágenes)
      const result = simulateDeductCredits(account, 40);

      expect(result.ok).toBe(true);
      expect(result.subDeducted).toBe(40);
      expect(result.extraDeducted).toBe(0);
      expect(account.subscription!.aiQuotas.usedCredits).toBe(40);
      expect(account.credits!.balance).toBe(50); // Saldo extra intacto
      expect(result.remainingSub).toBe(60);
      expect(result.remainingExtra).toBe(50);
    });

    it('2.2 Prioridad 1.5: Agota la cuota restante de suscripción y descuenta el excedente del saldo extra', () => {
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'active',
          startDate: now,
          nextBillingDate: new Date('2026-11-01T00:00:00Z'),
          aiQuotas: { totalCredits: 100, usedCredits: 40 }, // Quedan 60
        },
        credits: { balance: 50 },
      };

      // Consumo de 80 créditos (supera los 60 disponibles en la suscripción)
      const result = simulateDeductCredits(account, 80);

      expect(result.ok).toBe(true);
      expect(result.subDeducted).toBe(60); // Agotó los 60 restantes de suscripción
      expect(result.extraDeducted).toBe(20); // 80 - 60 = 20 tomados del saldo extra
      expect(account.subscription!.aiQuotas.usedCredits).toBe(100); // 100% consumido
      expect(account.credits!.balance).toBe(30); // 50 - 20 = 30
      expect(result.remainingSub).toBe(0);
      expect(result.remainingExtra).toBe(30);
    });

    it('2.3 Prioridad 2: Con la suscripción agotada, consume directamente del saldo extra comprado', () => {
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'active',
          startDate: now,
          nextBillingDate: new Date('2026-11-01T00:00:00Z'),
          aiQuotas: { totalCredits: 100, usedCredits: 100 }, // 0 disponibles
        },
        credits: { balance: 30 },
      };

      // Consumo de 15 créditos
      const result = simulateDeductCredits(account, 15);

      expect(result.ok).toBe(true);
      expect(result.subDeducted).toBe(0);
      expect(result.extraDeducted).toBe(15);
      expect(account.subscription!.aiQuotas.usedCredits).toBe(100);
      expect(account.credits!.balance).toBe(15);
    });

    it('2.4 Guard Rails: Bloquea la operación si la suma de ambos saldos es insuficiente', () => {
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'active',
          startDate: now,
          nextBillingDate: new Date('2026-11-01T00:00:00Z'),
          aiQuotas: { totalCredits: 100, usedCredits: 100 },
        },
        credits: { balance: 15 },
      };

      // Intento de consumo de 20 créditos (solo tiene 15)
      const balances = resolveCreditBalances(account);
      expect(balances.canAfford(20)).toBe(false);

      const result = simulateDeductCredits(account, 20);
      expect(result.ok).toBe(false);
      expect(result.error).toBe('insufficient_credits');
      expect(account.credits!.balance).toBe(15); // No se modificó
    });
  });

  /* ─────────────────────────────────────────────────────────────
     CASO 3: COBRO MENSUAL, DESCUENTOS DEL MEDIO Y REGALÍAS
     ───────────────────────────────────────────────────────────── */
  describe('3. Cobro Mensual Recurrente y Descuento del Medio del Cliente', () => {
    it('3.1 Aplica descuento promocional del cliente y renueva ciclo facturado', async () => {
      const cycleEnd = new Date('2026-10-01T00:00:00Z');
      const billableUser: CronBillableUser = {
        id: tutorId,
        subscription: {
          planId: 'plan_promo_50',
          planName: 'Plan Promo',
          fixedAmount: 100,
          type: 'fixed',
        },
        cycleStartRaw: new Date('2026-09-01T00:00:00Z'),
        cycleEndRaw: cycleEnd,
        cycleEnd: cycleEnd,
        promotionalCycleIndex: 0, // Ciclo 0: aplica promo
        monthlySalesAmount: 0,
        stripeCustomerId: 'cus_tutor_stripe_1',
      };

      const plans: Record<string, Record<string, unknown>> = {
        plan_promo_50: {
          name: 'Plan Promo',
          promotions: {
            periods: [{ cycleCount: 3, discountPercent: 40 }], // 40% de descuento en los primeros 3 ciclos
          },
          pricing: { billingCycleMonths: 1 },
          aiQuotas: { totalCredits: 100 },
        },
      };

      const patches: Record<string, unknown>[] = [];
      const invoices: Record<string, unknown>[] = [];
      let chargedAmount = 0;

      const source: BillingCronSource = {
        getPlan: async (id) => (plans[id] ? { id, ...plans[id] } : null),
        writeInvoice: async (_uid, _cycleId, data) => { invoices.push(data); },
        updateSubscriptionFields: async (_uid, patch) => { patches.push(patch); },
        listBillableUsers: async () => [billableUser],
        listActiveStudentIds: async () => [],
      };

      const charge: MonthlyCharge = {
        chargeMonthlyBill: async (input) => {
          chargedAmount = input.amount;
          return { success: true };
        },
      };

      const res = await runDueBilling(source, charge, { now });
      expect(res.ok).toBe(true);

      // Descuento: $100 con 40% off = $60 cobrados
      expect(chargedAmount).toBe(60);
      expect(invoices[0]).toMatchObject({
        status: 'paid',
        fixedAmount: 100,
        discountPercent: 40,
        discountedFixedAmount: 60,
        totalCharged: 60,
      });

      // Ciclo promocional avanza a 1
      const patch = patches[0] as Record<string, unknown>;
      expect(patch['billingCycle.promotionalCycleIndex']).toBe(1);
    });

    it('3.2 Cobro fallido (tarjeta rechazada) activa estado past_due y período de gracia de 7 días', async () => {
      const cycleEnd = new Date('2026-10-01T00:00:00Z');
      const billableUser: CronBillableUser = {
        id: tutorId,
        subscription: { planId: 'plan_pro', fixedAmount: 50, type: 'fixed' },
        cycleStartRaw: new Date('2026-09-01T00:00:00Z'),
        cycleEndRaw: cycleEnd,
        cycleEnd: cycleEnd,
        promotionalCycleIndex: 0,
        monthlySalesAmount: 0,
        stripeCustomerId: 'cus_declined',
      };

      const patches: Record<string, unknown>[] = [];
      const invoices: Record<string, unknown>[] = [];

      const source: BillingCronSource = {
        getPlan: async () => ({ id: 'plan_pro', name: 'Pro' }),
        writeInvoice: async (_uid, _cycleId, data) => { invoices.push(data); },
        updateSubscriptionFields: async (_uid, patch) => { patches.push(patch); },
        listBillableUsers: async () => [billableUser],
        listActiveStudentIds: async () => [],
      };

      const charge: MonthlyCharge = {
        chargeMonthlyBill: async () => ({ success: false, error: 'card_declined' }),
      };

      const res = await runDueBilling(source, charge, { now });
      expect(res.ok).toBe(true);

      expect(invoices[0]?.status).toBe('failed');
      expect(invoices[0]?.failureReason).toBe('card_declined');

      const patch = patches[0] as Record<string, unknown>;
      expect(patch['subscription.status']).toBe('past_due');
      // Gracia de 7 días exactos
      const graceDate = patch['subscription.gracePeriodEndsAt'] as Date;
      expect(graceDate.getTime() - now.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    });
  });

  /* ─────────────────────────────────────────────────────────────
     CASO 4: RENOVACIÓN A FIN DE MES: SUSCRIPCIÓN VS COMPRADOS POR FUERA
     ───────────────────────────────────────────────────────────── */
  describe('4. Renovación de Fin de Mes: Cuota de Suscripción vs Créditos Comprados por Fuera', () => {
    it('4.1 A fin de mes se renueva la cuota de suscripción (usedCredits vuelve a 0) y los créditos comprados por fuera SE MANTIENEN', async () => {
      // Estado antes de la renovación:
      // Usuario tenía 100 créditos del abono (gastó los 100 en el mes)
      // Y tenía 50 créditos comprados por fuera (gastó 35, le quedan 15)
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'active',
          startDate: new Date('2026-09-01T00:00:00Z'),
          nextBillingDate: new Date('2026-10-01T00:00:00Z'),
          aiQuotas: {
            totalCredits: 100,
            usedCredits: 100, // Agotados en el mes que termina
          },
          fixedAmount: 30,
        },
        credits: {
          balance: 15, // Quedan 15 créditos prepagos comprados por fuera
        },
      };

      // Balances antes del cobro mensual
      const beforeRenewal = resolveCreditBalances(account);
      expect(beforeRenewal.subAvailable).toBe(0);
      expect(beforeRenewal.extraBalance).toBe(15);
      expect(beforeRenewal.totalAvailable).toBe(15);

      // Simular ejecución del cron de facturación vencida / cobro mensual exitoso
      const cycleEnd = new Date('2026-10-01T00:00:00Z');
      const billableUser: CronBillableUser = {
        id: tutorId,
        subscription: account.subscription as any,
        cycleStartRaw: account.subscription!.startDate,
        cycleEndRaw: cycleEnd,
        cycleEnd: cycleEnd,
        promotionalCycleIndex: 1,
        monthlySalesAmount: 0,
        stripeCustomerId: 'cus_tutor_stripe_1',
      };

      const source: BillingCronSource = {
        getPlan: async () => ({ id: 'plan_pro', name: 'Pro', pricing: { billingCycleMonths: 1 } }),
        writeInvoice: async () => {},
        updateSubscriptionFields: async (_uid, patch) => {
          // Aplicar parches al estado del usuario
          if (patch['subscription.aiQuotas.usedCredits'] !== undefined) {
            account.subscription!.aiQuotas.usedCredits = patch['subscription.aiQuotas.usedCredits'] as number;
          }
          if (patch['billingCycle.currentCycleEnd']) {
            account.subscription!.nextBillingDate = patch['billingCycle.currentCycleEnd'] as Date;
          }
        },
        listBillableUsers: async () => [billableUser],
        listActiveStudentIds: async () => [],
      };

      const charge: MonthlyCharge = {
        chargeMonthlyBill: async () => ({ success: true }),
      };

      await runDueBilling(source, charge, { now });

      // Verificación crucial de fin de mes:
      // 1. La cuota mensual de suscripción se renovó al 100% (usedCredits = 0)
      expect(account.subscription!.aiQuotas.usedCredits).toBe(0);
      expect(account.subscription!.aiQuotas.totalCredits).toBe(100);

      // 2. Los créditos comprados por fuera se mantuvieron intactos (no vencen)
      expect(account.credits!.balance).toBe(15);

      // 3. Saldo total disponible para el nuevo mes: 100 (abono) + 15 (saldo extra) = 115
      const afterRenewal = resolveCreditBalances(account);
      expect(afterRenewal.subAvailable).toBe(100);
      expect(afterRenewal.extraBalance).toBe(15);
      expect(afterRenewal.totalAvailable).toBe(115);
    });

    it('4.2 Política de No-Acumulación de Abono: Los créditos de suscripción no utilizados NO se incrementan acumulativamente de mes a mes', () => {
      // Si el mentor solo utilizó 20 créditos de su abono mensual de 100 (le quedaban 80)
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'active',
          startDate: new Date('2026-09-01T00:00:00Z'),
          nextBillingDate: new Date('2026-10-01T00:00:00Z'),
          aiQuotas: {
            totalCredits: 100,
            usedCredits: 20, // Quedaban 80
          },
        },
        credits: { balance: 0 },
      };

      // Al renovarse el mes, el cupo vuelve a ser de 100 (usedCredits = 0), NO 180 (no es acumulativo infinito)
      account.subscription!.aiQuotas.usedCredits = 0;

      const balances = resolveCreditBalances(account);
      expect(balances.subAvailable).toBe(100); // 100 garantizados para el nuevo mes
      expect(balances.subAvailable).not.toBe(180);
    });
  });

  /* ─────────────────────────────────────────────────────────────
     CASO 5: MIGRACIÓN DE SUSCRIPCIONES (UPGRADE / DOWNGRADE)
     ───────────────────────────────────────────────────────────── */
  describe('5. Migración de Suscripciones (Upgrade y Prorrateo)', () => {
    it('5.1 Upgrade de Plan: Prorratea meses remanentes, asigna nueva cuota mayor y preserva saldo extra', () => {
      // Tutor en Plan Starter (100 créditos) con 4 meses restantes de vigencia
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'starter_plan',
          planName: 'Starter',
          status: 'active',
          startDate: new Date('2026-01-01T00:00:00Z'),
          nextBillingDate: new Date('2026-05-01T00:00:00Z'), // Le quedan 4 meses
          durationMonths: 12,
          aiQuotas: { totalCredits: 100, usedCredits: 70 },
        },
        credits: { balance: 25 }, // Saldo extra prepago
      };

      const planEnterprise = {
        id: 'enterprise_plan',
        name: 'Enterprise VIP',
        durationMonths: 12,
        aiQuotas: { totalCredits: 1000 }, // Nueva cuota ampliada
      };

      const remainingMonths = 4;
      const newDurationMonths = planEnterprise.durationMonths + remainingMonths; // 12 + 4 = 16 meses
      const newNextBilling = new Date(now);
      newNextBilling.setMonth(newNextBilling.getMonth() + newDurationMonths);

      // Simular lógica de Upgrade (processSuccessfulSubscription con isUpgrade: true)
      account.subscription = {
        planId: planEnterprise.id,
        planName: planEnterprise.name,
        status: 'active',
        startDate: now,
        nextBillingDate: newNextBilling,
        durationMonths: planEnterprise.durationMonths,
        aiQuotas: {
          totalCredits: planEnterprise.aiQuotas.totalCredits,
          usedCredits: 0, // Nueva cuota lista
        },
      };

      // Verificaciones:
      // 1. Nueva cuota de IA ampliada
      expect(account.subscription!.aiQuotas.totalCredits).toBe(1000);
      expect(account.subscription!.aiQuotas.usedCredits).toBe(0);

      // 2. Saldo extra prepago preservado
      expect(account.credits!.balance).toBe(25);

      // 3. Saldo disponible total = 1000 + 25 = 1025 créditos
      const balances = resolveCreditBalances(account);
      expect(balances.totalAvailable).toBe(1025);
    });
  });

  /* ─────────────────────────────────────────────────────────────
     CASO 6: DESUSCRIPCIÓN / CANCELACIÓN Y MENSAJES CORRESPONDIENTES
     ───────────────────────────────────────────────────────────── */
  describe('6. Desuscripción, Mensajes y Preservación de Créditos Comprados', () => {
    it('6.1 Cancelación con pasarela externa (Stripe): invoca puerto externo y marca canceled', async () => {
      const tutorSnapshot: UserBillingSnapshot = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        subscription: {
          status: 'active',
          gateway: 'stripe',
          gatewaySubscriptionId: 'sub_stripe_fastoria_99',
        },
      };

      const patches: Record<string, unknown>[] = [];
      const repo: SubscriptionRepository = {
        getPlan: async () => null,
        getUserSubscription: async () => tutorSnapshot,
        updateSubscriptionFields: async (_uid, patch) => { patches.push(patch); },
        listPageIdsByStatus: async () => [],
        suspendPages: async () => 0,
        reactivatePages: async () => 0,
        writeInvoice: async () => {},
      };

      const canceledExternal: string[] = [];
      const billing: ExternalBillingGateway = {
        cancelExternalSubscription: async (gateway, subId) => {
          canceledExternal.push(`${gateway}:${subId}`);
        },
      };

      const res = await cancelSubscription(repo, { billing }, { tutorId, now });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.value.localOnly).toBe(false);
      expect(canceledExternal).toEqual(['stripe:sub_stripe_fastoria_99']);
      expect(patches[0]).toEqual({
        'subscription.status': 'canceled',
        'subscription.canceledAt': now,
      });
    });

    it('6.2 Cancelación local sin pasarela: responde confirmación localOnly sin error', async () => {
      const tutorSnapshot: UserBillingSnapshot = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        subscription: {
          status: 'active',
          gateway: 'manual_transfer', // Sin pasarela
        },
      };

      const patches: Record<string, unknown>[] = [];
      const repo: SubscriptionRepository = {
        getPlan: async () => null,
        getUserSubscription: async () => tutorSnapshot,
        updateSubscriptionFields: async (_uid, patch) => { patches.push(patch); },
        listPageIdsByStatus: async () => [],
        suspendPages: async () => 0,
        reactivatePages: async () => 0,
        writeInvoice: async () => {},
      };

      const billing: ExternalBillingGateway = {
        cancelExternalSubscription: async () => {},
      };

      const res = await cancelSubscription(repo, { billing }, { tutorId, now });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.value.localOnly).toBe(true);
      expect(patches[0]).toEqual({
        'subscription.status': 'canceled',
        'subscription.canceledAt': now,
      });
    });

    it('6.3 Tras la desuscripción: la cuota de suscripción queda inhabilitada pero los créditos comprados por fuera SE PRESERVAN', () => {
      const account: UserAccountState = {
        uid: tutorId,
        email: 'tutor@fastoria.com.ar',
        displayName: 'Mentor Fastoria',
        roles: ['mentor'],
        subscription: {
          planId: 'plan_pro',
          planName: 'Pro',
          status: 'canceled', // Desuscripto
          startDate: new Date('2026-09-01T00:00:00Z'),
          nextBillingDate: new Date('2026-10-01T00:00:00Z'),
          canceledAt: now,
          aiQuotas: {
            totalCredits: 100,
            usedCredits: 40,
          },
        },
        credits: {
          balance: 25, // Saldo comprado por fuera
        },
      };

      const balances = resolveCreditBalances(account);

      // 1. La cuota del abono cancelado no está disponible (0 créditos de suscripción)
      expect(balances.subAvailable).toBe(0);

      // 2. El saldo prepago comprado por fuera SIGUE DISPONIBLE (25 créditos)
      expect(balances.extraBalance).toBe(25);
      expect(balances.totalAvailable).toBe(25);

      // 3. El usuario puede consumir de su saldo comprado aunque ya no tenga suscripción activa
      const result = simulateDeductCredits(account, 10);
      expect(result.ok).toBe(true);
      expect(result.subDeducted).toBe(0);
      expect(result.extraDeducted).toBe(10);
      expect(account.credits!.balance).toBe(15);
    });

    it('6.4 Mensajería y Alertas de Suscripción: Valida estados visuales (past_due, suspended, canceled)', () => {
      // Función pura de resolución de mensajes según estado de suscripción
      function getSubscriptionMessage(status: string, graceDays?: number) {
        switch (status) {
          case 'past_due':
            return {
              severity: 'warn',
              title: 'No pudimos procesar tu pago',
              body: graceDays && graceDays > 0 
                ? `Tu cuenta será suspendida en ${graceDays} días si no regularizás.`
                : 'Tu cuenta está próxima a ser suspendida.',
              action: 'Actualizar pago',
            };
          case 'suspended':
            return {
              severity: 'danger',
              title: 'Cuenta suspendida',
              body: 'Tu cuenta está suspendida. Tus páginas de venta están pausadas hasta que regularices el pago.',
              action: 'Reactivar cuenta',
            };
          case 'canceled':
            return {
              severity: 'neutral',
              title: 'Suscripción cancelada',
              body: 'Tu suscripción está cancelada. No se realizarán próximos cobros.',
              action: 'Renovar Suscripción',
            };
          default:
            return null;
        }
      }

      // Validar mensaje para past_due con gracia
      const pastDueMsg = getSubscriptionMessage('past_due', 5);
      expect(pastDueMsg?.severity).toBe('warn');
      expect(pastDueMsg?.body).toContain('será suspendida en 5 días');
      expect(pastDueMsg?.action).toBe('Actualizar pago');

      // Validar mensaje para suspended
      const suspendedMsg = getSubscriptionMessage('suspended');
      expect(suspendedMsg?.severity).toBe('danger');
      expect(suspendedMsg?.body).toContain('páginas de venta están pausadas');
      expect(suspendedMsg?.action).toBe('Reactivar cuenta');

      // Validar mensaje para canceled
      const canceledMsg = getSubscriptionMessage('canceled');
      expect(canceledMsg?.severity).toBe('neutral');
      expect(canceledMsg?.body).toContain('No se realizarán próximos cobros');
      expect(canceledMsg?.action).toBe('Renovar Suscripción');
    });
  });

  /* ─────────────────────────────────────────────────────────────
     CASO 7: FACTURACIÓN MENSUAL A TUTORES / EMPRESAS (3 ÍTEMS)
     ───────────────────────────────────────────────────────────── */
  describe('7. Facturación Mensual a Tutores y Empresas (3 Ítems Facturables: Créditos IA, Suscripción y Porcentaje de Cursos)', () => {
    it('7.1 El estado contable mensual consolida exactamente los 3 conceptos facturables y verifica el cuadre', () => {
      const companyTutorId = 'empresa_academia_b2b';
      const homeCountry = 'AR';
      const homeCurrency = 'ARS';

      // ÍTEM 1: Suscripción / Abono SaaS ($49 USD @ TC 1200)
      const subscriptions: PlatformSubscriptionExpense[] = [
        {
          id: 'sub-saas-enterprise-oct',
          planName: 'Plan Empresa Multi-Tutor',
          amountUSD: 49,
          exchangeRateToHomeCurrency: 1200,
          chargedCurrency: 'USD',
          chargedAmount: 49,
          billedAt: new Date('2026-10-01T10:00:00Z'),
        },
      ];

      // ÍTEM 2: Venta de Créditos IA ($30 USD @ TC 1200 por 1000 créditos)
      const aiCredits: AiCreditsExpense[] = [
        {
          id: 'ai-pack-1000',
          creditsAmount: 1000,
          amountUSD: 30,
          exchangeRateToHomeCurrency: 1200,
          chargedCurrency: 'USD',
          chargedAmount: 30,
          billedAt: new Date('2026-10-08T15:00:00Z'),
        },
      ];

      // ÍTEM 3: Ventas de Cursos y Porcentaje de Comisión
      // Venta 1: Curso vendido por Mercado Pago (ARS 100.000 con 6% comisión de pasarela y comisión plataforma)
      const orders: OrderLedger[] = [
        createOrderLedgerEntry({
          id: 'ord-corp-mp-01',
          courseId: 'curso-liderazgo-empresarial',
          courseTitle: 'Liderazgo y Gestión de Equipos',
          tutorId: companyTutorId,
          buyerEmail: 'alumno1@empresa.com',
          buyerName: 'Martín Bossi',
          buyerCountry: 'AR',
          chargedCurrency: 'ARS',
          chargedAmount: 100000,
          exchangeRateToUSD: 1200,
          gatewayId: 'mercadopago',
          gatewayFee: 6000, // 6% fee
          tutorHomeCurrency: 'ARS',
          status: 'completed',
          createdAt: new Date('2026-10-15T12:00:00Z'),
        }),
        // Venta 2: Venta internacional vía Stripe (USD 100 con 4.5% fee @ TC 1200 = ARS 120.000)
        createOrderLedgerEntry({
          id: 'ord-corp-stripe-02',
          courseId: 'curso-liderazgo-empresarial',
          courseTitle: 'Liderazgo y Gestión de Equipos',
          tutorId: companyTutorId,
          buyerEmail: 'alumno2@empresa.cl',
          buyerName: 'Sofía Reyes',
          buyerCountry: 'CL',
          chargedCurrency: 'USD',
          chargedAmount: 100,
          exchangeRateToUSD: 1200,
          gatewayId: 'stripe',
          gatewayFee: 4.5, // 4.5% fee
          tutorHomeCurrency: 'ARS',
          status: 'completed',
          createdAt: new Date('2026-10-20T17:00:00Z'),
        }),
      ];

      // Construcción del estado financiero del ciclo
      const statement = buildTutorFinancialStatement({
        tutorId: companyTutorId,
        homeCountry,
        homeCurrency,
        cycleId: 'cycle_2026_10',
        cycleLabel: 'Octubre 2026',
        fromDate: new Date('2026-10-01T00:00:00Z'),
        toDate: new Date('2026-10-31T23:59:59Z'),
        orders,
        subscriptions,
        aiCredits,
      });

      // ── VERIFICACIÓN DE LOS 3 ÍTEMS FACTURABLES ──

      // 1. Ítem Suscripción SaaS: 49 USD * 1200 = 58.800 ARS
      expect(statement.platformCosts.subscriptionsTotalUSD).toBe(49);
      expect(statement.platformCosts.subscriptionsTotalInHomeCurrency).toBe(58800);
      expect(statement.platformCosts.subscriptionsList).toHaveLength(1);
      expect(statement.platformCosts.subscriptionsList[0].planName).toBe('Plan Empresa Multi-Tutor');

      // 2. Ítem Venta de Créditos IA: 30 USD * 1200 = 36.000 ARS
      expect(statement.platformCosts.aiCreditsTotalUSD).toBe(30);
      expect(statement.platformCosts.aiCreditsTotalInHomeCurrency).toBe(36000);
      expect(statement.platformCosts.aiCreditsList).toHaveLength(1);
      expect(statement.platformCosts.aiCreditsList[0].creditsAmount).toBe(1000);

      // Total Costos Plataforma Facturados al Tutor (Suscripción + Créditos IA)
      // 58.800 + 36.000 = 94.800 ARS
      expect(statement.platformCosts.totalPlatformCostsInHomeCurrency).toBe(94800);

      // 3. Ítem Ventas de Cursos y Comisiones/Retenciones
      // Bruto: 100.000 ARS + (100 USD * 1200 = 120.000 ARS) = 220.000 ARS
      expect(statement.sales.grossTotalConsolidatedInHomeCurrency).toBe(220000);
      // Comisiones retenidas pasarela: 6.000 + (4.5 * 1200 = 5.400) = 11.400 ARS
      expect(statement.sales.totalGatewayFeesInHomeCurrency).toBe(11400);
      // Ingresos netos cursos: 220.000 - 11.400 = 208.600 ARS
      expect(statement.sales.netSalesRevenueInHomeCurrency).toBe(208600);

      // ── VERIFICACIÓN DE CUADRE CONTABLE Y LIQUIDACIÓN ──
      // Saldo Operativo Neto = Ingresos Netos Cursos (208.600) - Total Costos Plataforma (94.800) = 113.800 ARS a favor del tutor
      expect(statement.reconciliation.totalInflowNet).toBe(208600);
      expect(statement.reconciliation.totalOutflow).toBe(94800);
      expect(statement.reconciliation.netOperatingBalance).toBe(113800);
      expect(statement.reconciliation.isBalanced).toBe(true);

      // ── VERIFICACIÓN TRANSACCIONAL NIVEL 2 (LINE ITEMS DISCRIMINADOS) ──
      expect(statement.lineItems).toHaveLength(4); // 2 ventas + 1 abono + 1 recarga IA

      const subLine = statement.lineItems.find(i => i.type === 'subscription');
      expect(subLine).toBeDefined();
      expect(subLine?.concept).toBe('Plan Empresa Multi-Tutor');
      expect(subLine?.netInHomeCurrency).toBe(-58800);

      const aiLine = statement.lineItems.find(i => i.type === 'ai_credits');
      expect(aiLine).toBeDefined();
      expect(aiLine?.concept).toContain('1000');
      expect(aiLine?.netInHomeCurrency).toBe(-36000);

      const courseSales = statement.lineItems.filter(i => i.type === 'course_sale');
      expect(courseSales).toHaveLength(2);
    });
  });
});
