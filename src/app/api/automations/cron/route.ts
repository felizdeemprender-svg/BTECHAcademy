import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth/verify-admin';
import { handleRunAutomationsCron } from '@/lib/api/automation-handlers';

/**
 * Endpoint protegido para ejecutar el Motor Real de Reglas por Tiempo (Cron Job).
 * Procesa inactividad, cumpleaños, fecha específica y abandono de landing desde Firestore real.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  const cronSecretHeader = request.headers.get('x-cron-secret');
  const isAdmin = await verifyAdmin(request);
  const isValidCronSecret = Boolean(
    process.env.CRON_SECRET &&
      (cronSecretHeader === process.env.CRON_SECRET ||
        authHeader === `Bearer ${process.env.CRON_SECRET}`),
  );

  if (!isAdmin && !isValidCronSecret) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  return handleRunAutomationsCron();
}
