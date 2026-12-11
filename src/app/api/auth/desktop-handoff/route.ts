import { NextRequest, NextResponse } from 'next/server';
import { authenticateCaller } from '@/lib/api/mentor-auth';
import { getAdminAuth } from '@/firebase/admin';

/**
 * Emite un Firebase Custom Token de corta duración para transferir una sesión
 * ya autenticada en el navegador web hacia Fastoria Studio Desktop.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateCaller(req);
    if (!caller) {
      return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
    }

    const customToken = await getAdminAuth().createCustomToken(caller.uid, {
      admin: caller.isAdmin === true,
    });

    return NextResponse.json({
      success: true,
      customToken,
      uid: caller.uid,
      email: caller.email || null,
    });
  } catch (err: any) {
    console.error('[DesktopHandoff] Error generando custom token:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'No se pudo generar el token de vinculación para Desktop.' },
      { status: 500 },
    );
  }
}
