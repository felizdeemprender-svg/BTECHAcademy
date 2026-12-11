import { NextRequest, NextResponse } from 'next/server';
import { authenticateCaller } from '@/lib/api/mentor-auth';
import { getAdminAuth } from '@/firebase/admin';

/**
 * Emite un Firebase Custom Token de corta duracion para transferir una sesion
 * ya autenticada en el navegador web hacia Fastoria Studio Desktop.
 * Si el entorno (ej. App Hosting / Cloud Run sin permiso iam.serviceAccounts.signBlob)
 * no puede firmar custom tokens, responde fallbackMode='google_oauth' para completar
 * la vinculacion con GoogleAuthProvider.credential sin requerir clave privada IAM.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateCaller(req);
    if (!caller) {
      return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
    }

    try {
      const customToken = await getAdminAuth().createCustomToken(caller.uid, {
        admin: caller.isAdmin === true,
      });

      return NextResponse.json({
        success: true,
        customToken,
        uid: caller.uid,
        email: caller.email || null,
      });
    } catch (signErr: any) {
      console.warn(
        '[DesktopHandoff] createCustomToken no disponible en este entorno, usando fallback Google OAuth:',
        signErr?.message || signErr,
      );
      return NextResponse.json({
        success: false,
        code: 'CUSTOM_TOKEN_UNAVAILABLE',
        fallbackMode: 'google_oauth',
        uid: caller.uid,
        email: caller.email || null,
      });
    }
  } catch (err: any) {
    console.error('[DesktopHandoff] Error inesperado:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'No se pudo generar el token de vinculacion para Desktop.' },
      { status: 500 },
    );
  }
}
