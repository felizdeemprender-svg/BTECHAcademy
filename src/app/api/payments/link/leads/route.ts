import { NextRequest, NextResponse } from 'next/server';

import { adminDb, getAdminAuth } from '@/firebase/admin';

async function authenticateMentor(req: NextRequest): Promise<{ uid: string; isAdmin: boolean } | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    const roles: string[] = Array.isArray(userDoc.data()?.roles) ? userDoc.data()!.roles : [];
    const isAdmin = roles.includes('admin') || decoded.role === 'admin' || decoded.admin === true;
    return { uid: decoded.uid, isAdmin };
  } catch {
    return null;
  }
}

function getRequiredProductIds(page: Record<string, unknown>): string[] {
  const bundleItems = Array.isArray(page.bundleItems) ? page.bundleItems : [];
  if (bundleItems.length > 0) {
    return bundleItems
      .map((item: any) => String(item?.productId || '').trim())
      .filter(Boolean);
  }
  const single = String(page.productId || page.courseId || '').trim();
  return single && single !== 'combo' ? [single] : [];
}

/**
 * GET /api/payments/link/leads?q=texto
 * Retorna las landings del tutor donde un usuario fue Lead y aún NO se convirtió en alumno.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateMentor(req);
    if (!auth) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const queryText = (searchParams.get('q') || '').trim().toLowerCase();

    // 1. Obtener landings del tutor (o todas si admin)
    const pagesSnap = auth.isAdmin
      ? await adminDb.collection('salesPages').limit(500).get()
      : await adminDb.collection('salesPages').where('mentorId', '==', auth.uid).get();

    const landingMap = new Map<string, Record<string, unknown>>();
    pagesSnap.docs.forEach((d) => {
      landingMap.set(d.id, { id: d.id, ...d.data() });
    });

    if (landingMap.size === 0) {
      return NextResponse.json({ success: true, items: [] });
    }

    // 2. Obtener inscripciones activas del tutor para detectar qué leads ya son alumnos de cada landing
    const enrollmentsSnap = auth.isAdmin
      ? await adminDb.collection('enrollments').where('status', '==', 'active').limit(1000).get()
      : await adminDb.collection('enrollments').where('mentorId', '==', auth.uid).get();

    const enrolledByEmail = new Map<string, { pageIds: Set<string>; productIds: Set<string> }>();
    enrollmentsSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.status && data.status !== 'active') return;
      const email = String(data.inviteEmail || data.studentEmail || '').toLowerCase().trim();
      if (!email) return;
      let entry = enrolledByEmail.get(email);
      if (!entry) {
        entry = { pageIds: new Set(), productIds: new Set() };
        enrolledByEmail.set(email, entry);
      }
      const pageId = String(data.metadata?.pageId || '').trim();
      if (pageId) entry.pageIds.add(pageId);
      const prodId = String(data.productId || data.courseId || '').trim();
      if (prodId) entry.productIds.add(prodId);
    });

    // 3. Consultar leads pertenecientes a las landings del tutor (chunks de 30 por límite de Firestore 'in')
    const landingIds = Array.from(landingMap.keys());
    const rawLeads: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (let i = 0; i < landingIds.length; i += 30) {
      const chunk = landingIds.slice(i, i + 30);
      const snap = await adminDb.collection('leads').where('landingId', 'in', chunk).get();
      snap.docs.forEach((d) => rawLeads.push({ id: d.id, data: d.data() }));
    }

    // 4. Filtrar no convertidos, deduplicar por (studentEmail + landingId) y aplicar filtro de búsqueda
    const seenKeys = new Set<string>();
    const items: Array<{
      leadId: string;
      landingId: string;
      landingTitle: string;
      studentName: string;
      studentEmail: string;
      referidoId: string | null;
      amount: number;
      currency: string;
      providerLabel: string;
      hasPaymentLinkConfigured: boolean;
      isBundle: boolean;
      itemsCount: number;
      createdAtMs: number;
    }> = [];

    for (const { id: leadId, data } of rawLeads) {
      if (data.status === 'converted') continue;
      // Solo incluir leads que iniciaron flujo por Link de Pago (nunca leads de otros medios o históricos)
      if (data.paymentIntentMethod !== 'payment_link') continue;

      const landingId = String(data.landingId || '').trim();
      const page = landingMap.get(landingId);
      if (!page) continue;

      const studentEmail = String(data.studentEmail || data.email || '').toLowerCase().trim();
      if (!studentEmail) continue;
      const studentName = String(data.studentName || data.name || studentEmail.split('@')[0] || 'Sin nombre').trim();

      const dedupKey = `${studentEmail}::${landingId}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      // Verificar si ya está inscripto en esta landing o en todos los productos de esta landing
      const studentEnrolls = enrolledByEmail.get(studentEmail);
      if (studentEnrolls) {
        if (studentEnrolls.pageIds.has(landingId)) continue;
        const requiredProducts = getRequiredProductIds(page);
        if (
          requiredProducts.length > 0 &&
          requiredProducts.every((pid) => studentEnrolls.productIds.has(pid))
        ) {
          continue;
        }
      }

      // Filtro por nombre o correo electrónico
      if (queryText) {
        const matchesName = studentName.toLowerCase().includes(queryText);
        const matchesEmail = studentEmail.includes(queryText);
        if (!matchesName && !matchesEmail) continue;
      }

      const pricing = page.pricing as { pricesByGateway?: Record<string, Record<string, unknown>> } | undefined;
      const linkPricing = pricing?.pricesByGateway?.payment_link;
      const amount =
        typeof linkPricing?.amount === 'number' && linkPricing.amount >= 0
          ? linkPricing.amount
          : typeof page.price === 'number'
            ? page.price
            : 0;
      const currency =
        typeof linkPricing?.currency === 'string' && linkPricing.currency
          ? linkPricing.currency.toUpperCase()
          : typeof page.currency === 'string' && page.currency
            ? page.currency.toUpperCase()
            : 'ARS';
      const providerLabel =
        (typeof linkPricing?.providerLabel === 'string' && linkPricing.providerLabel) || 'Link de Pago';
      const hasPaymentLinkConfigured =
        typeof linkPricing?.paymentUrl === 'string' && linkPricing.paymentUrl.startsWith('https://');

      const bundleItems = Array.isArray(page.bundleItems) ? page.bundleItems : [];
      const createdAtRaw = (data.paymentLinkInitiatedAt || data.createdAt) as any;
      const createdAtMs =
        typeof createdAtRaw?.toMillis === 'function'
          ? createdAtRaw.toMillis()
          : typeof createdAtRaw?.seconds === 'number'
            ? createdAtRaw.seconds * 1000
            : typeof createdAtRaw === 'string'
              ? Date.parse(createdAtRaw) || 0
              : 0;

      items.push({
        leadId,
        landingId,
        landingTitle: String(page.title || 'Landing sin título'),
        studentName,
        studentEmail,
        referidoId: (typeof data.referidoId === 'string' && data.referidoId) || null,
        amount,
        currency,
        providerLabel,
        hasPaymentLinkConfigured,
        isBundle: bundleItems.length > 1,
        itemsCount: bundleItems.length > 0 ? bundleItems.length : 1,
        createdAtMs,
      });
    }

    items.sort((a, b) => b.createdAtMs - a.createdAtMs);

    return NextResponse.json({ success: true, items });
  } catch (error: unknown) {
    console.error('[PaymentLinkLeads] Error:', error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Error al consultar leads', details }, { status: 500 });
  }
}
