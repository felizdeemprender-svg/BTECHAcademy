import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';

import { adminDb, getAdminAuth } from '@/firebase/admin';
import { resolveGateway } from '@/lib/api/gateway';
import { handleActivatePaymentLinkLead } from '@/lib/api/payment-link-handlers';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    const token = authHeader.slice(7).trim();
    let decoded;
    try {
      decoded = await getAdminAuth().verifyIdToken(token);
    } catch {
      return NextResponse.json({ error: 'Token inválido' }, { status: 401 });
    }

    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    const roles: string[] = Array.isArray(userDoc.data()?.roles) ? userDoc.data()!.roles : [];
    const isAdmin = roles.includes('admin') || decoded.role === 'admin' || decoded.admin === true;

    const gateway = await resolveGateway();
    const body = await req.json();

    return handleActivatePaymentLinkLead(
      gateway,
      { uid: decoded.uid, isAdmin },
      body,
      {
        leads: {
          async markLeadsConverted({ leadId, studentEmail, landingId, paymentId }) {
            const batch = adminDb.batch();
            if (leadId) {
              batch.update(adminDb.collection('leads').doc(leadId), {
                status: 'converted',
                paymentId,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
            const matchingSnap = await adminDb
              .collection('leads')
              .where('studentEmail', '==', studentEmail)
              .where('landingId', '==', landingId)
              .get();
            matchingSnap.docs.forEach((d) => {
              batch.update(d.ref, {
                status: 'converted',
                paymentId,
                updatedAt: FieldValue.serverTimestamp(),
              });
            });
            await batch.commit();
          },
        },
      },
    );
  } catch (error: unknown) {
    console.error('[PaymentLinkActivateLead] Error:', error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Error interno del servidor', details }, { status: 500 });
  }
}
