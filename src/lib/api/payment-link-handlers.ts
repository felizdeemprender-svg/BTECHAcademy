/**
 * API — Handlers testeables para Link de Pago Externo (flujo simplificado con WhatsApp + Alta por Lead).
 */
import { NextResponse } from 'next/server';

import { FirestorePaymentMethodRepository } from '@/data/firestore/payment-method-repo';
import { FirestoreSalesPageLookup } from '@/data/firestore/sales-lookup-repo';
import { FirestoreTransferOrderRepository } from '@/data/firestore/transfer-order-repo';
import { LegacyEnrollmentService } from '@/data/payments/legacy-payment-services';
import type { FirestoreGateway } from '@/data/firestore/gateway';
import type { EnrollmentService } from '@/domain/commerce/payment-ports';
import {
  activatePaymentLinkLead,
  initiatePaymentLink,
  type LeadConversionMarker,
  type PaymentLinkLeadRecorder,
} from '@/domain/commerce/use-cases';

import type { Caller } from './mentor-auth';
import { legacyErrorResponse } from './payment-handlers';

export interface PaymentLinkHandlerDeps {
  readonly enrollment?: EnrollmentService;
  readonly leads?: LeadConversionMarker;
  readonly leadRecorder?: PaymentLinkLeadRecorder;
  readonly nowMs?: number;
}

export async function handleInitiatePaymentLink(
  gateway: FirestoreGateway,
  _caller: Caller | null,
  body: unknown,
  deps?: PaymentLinkHandlerDeps,
): Promise<NextResponse> {
  try {
    const result = await initiatePaymentLink(
      {
        pages: new FirestoreSalesPageLookup(gateway),
        payments: new FirestorePaymentMethodRepository(gateway),
        leadRecorder: deps?.leadRecorder,
      },
      body,
    );
    if (!result.ok) return legacyErrorResponse(result.error);
    return NextResponse.json({
      success: true,
      ...result.value,
    });
  } catch (error: unknown) {
    console.error('[PaymentLinkInitiate] Error:', error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Error interno del servidor', details }, { status: 500 });
  }
}

export async function handleActivatePaymentLinkLead(
  gateway: FirestoreGateway,
  caller: Caller,
  body: unknown,
  deps?: PaymentLinkHandlerDeps,
): Promise<NextResponse> {
  try {
    const payload = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const result = await activatePaymentLinkLead(
      {
        pages: new FirestoreSalesPageLookup(gateway),
        payments: new FirestorePaymentMethodRepository(gateway),
        transfers: new FirestoreTransferOrderRepository(gateway),
        enrollment: deps?.enrollment ?? new LegacyEnrollmentService(),
        leads: deps?.leads,
        nowMs: deps?.nowMs,
      },
      {
        ...payload,
        callerId: caller.uid,
        isAdmin: caller.isAdmin,
      },
    );
    if (!result.ok) return legacyErrorResponse(result.error);
    return NextResponse.json({
      success: true,
      ...result.value,
    });
  } catch (error: unknown) {
    console.error('[PaymentLinkActivateLead] Error:', error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Error interno del servidor', details }, { status: 500 });
  }
}
