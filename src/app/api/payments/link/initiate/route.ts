import { NextRequest, NextResponse } from 'next/server';

import { adminDb } from '@/firebase/admin';
import { resolveGateway } from '@/lib/api/gateway';
import { handleInitiatePaymentLink } from '@/lib/api/payment-link-handlers';

export async function POST(req: NextRequest) {
  try {
    const gateway = await resolveGateway();
    const body = await req.json();
    return handleInitiatePaymentLink(gateway, null, body, {
      leadRecorder: {
        async recordPaymentLinkLead({ landingId, courseId, studentEmail, studentName, referidoId }) {
          const nowIso = new Date().toISOString();
          const existingSnap = await adminDb
            .collection('leads')
            .where('studentEmail', '==', studentEmail)
            .where('landingId', '==', landingId)
            .limit(1)
            .get();

          if (!existingSnap.empty) {
            const docSnap = existingSnap.docs[0];
            const prev = docSnap.data() || {};
            await docSnap.ref.update({
              studentName: studentName || prev.studentName || '',
              name: studentName || prev.name || '',
              paymentIntentMethod: 'payment_link',
              paymentLinkInitiatedAt: nowIso,
              updatedAt: nowIso,
            });
            return;
          }

          await adminDb.collection('leads').add({
            email: studentEmail,
            studentEmail,
            name: studentName,
            studentName,
            landingId,
            courseId,
            mentorId: referidoId,
            referidoId,
            status: 'pending',
            paymentIntentMethod: 'payment_link',
            paymentLinkInitiatedAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        },
      },
    });
  } catch (error: unknown) {
    console.error('[PaymentLinkInitiate] Error:', error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Error interno del servidor', details }, { status: 500 });
  }
}
