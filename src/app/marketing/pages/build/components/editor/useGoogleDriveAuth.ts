'use client';

import { useState, useEffect, useCallback } from 'react';
import { getFastoriaDesktop } from '@/lib/desktop/desktop-bridge';

/**
 * Verifica conectividad real y validez del token OAuth contra la API de Google Drive
 * antes de iniciar un renderizado costoso (video o infografía).
 */
export async function verifyGoogleDriveConnectivity(accessToken: string): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
}> {
  if (!accessToken || accessToken === 'null') {
    return { ok: false, status: 401, error: 'No hay token de Google Drive disponible.' };
  }
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined,
    });
    if (res.ok) {
      return { ok: true, status: res.status };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        error: 'La sesión de Google Drive venció o no tiene permisos suficientes.',
      };
    }
    return {
      ok: false,
      status: res.status,
      error: `Google Drive respondió con error HTTP ${res.status}.`,
    };
  } catch {
    return {
      ok: false,
      error: 'Sin conectividad con Google Drive. Verificá tu conexión a internet antes de generar.',
    };
  }
}

/**
 * Hook para gestionar la autenticación OAuth y el ciclo de vida de tokens de Google Drive
 * requeridos para la exportación y guardado de videos producidos.
 */
export function useGoogleDriveAuth() {
  const [googleToken, setGoogleToken] = useState<string | null>(null);

  // 1. Cargar token persistido al montar
  useEffect(() => {
    try {
      const savedToken = localStorage.getItem('evo_google_token');
      if (savedToken && savedToken !== 'null') {
        setGoogleToken(savedToken);
      }
    } catch (e) {
      console.warn('[useGoogleDriveAuth] Fallo al leer evo_google_token desde localStorage:', e);
    }
  }, []);

  // 2. Persistir token cuando cambie
  useEffect(() => {
    if (googleToken && googleToken !== 'null') {
      try {
        localStorage.setItem('evo_google_token', googleToken);
      } catch (e) {
        console.warn('[useGoogleDriveAuth] Fallo al guardar evo_google_token en localStorage:', e);
      }
    }
  }, [googleToken]);

  // 3. Obtener o renovar token de forma segura (con verificación real opcional contra Google Drive)
  const ensureGoogleToken = useCallback(
    async (options?: { verifyConnectivity?: boolean }): Promise<string | null> => {
      const shouldVerify = Boolean(options?.verifyConnectivity);
      let storedToken: string | null = null;
      let storedExpiry: string | null = null;

      try {
        storedToken = localStorage.getItem('evo_google_token');
        storedExpiry = localStorage.getItem('evo_google_token_expiry');
      } catch (e) {
        console.warn('[useGoogleDriveAuth] Fallo al acceder a localStorage:', e);
      }

      // Los tokens de Google Drive expiran en 1 hora. Validamos con margen de seguridad.
      const isLocallyValid = Boolean(
        storedToken && storedToken !== 'null' && storedExpiry && Date.now() < Number(storedExpiry),
      );

      if (isLocallyValid && storedToken) {
        if (!shouldVerify) {
          if (googleToken !== storedToken) setGoogleToken(storedToken);
          return storedToken;
        }

        const check = await verifyGoogleDriveConnectivity(storedToken);
        if (check.ok) {
          if (googleToken !== storedToken) setGoogleToken(storedToken);
          return storedToken;
        }
        // Si falló por red/offline, abortar de inmediato sin abrir popups inútiles
        if (!check.status) {
          throw new Error(check.error || 'Sin conectividad con Google Drive.');
        }
        // Si es 401/403 (token revocado o vencido), limpiar cache y renovar abajo
        try {
          localStorage.removeItem('evo_google_token');
          localStorage.removeItem('evo_google_token_expiry');
        } catch {
          // ignore
        }
        setGoogleToken(null);
      }

      // Si estamos en Fastoria Studio Desktop, renovar vía navegador del sistema (RFC 8252)
      const desktopApi = getFastoriaDesktop();
      if (desktopApi) {
        let res: { accessToken: string; expiresInSec: number };
        try {
          res = await desktopApi.authenticateGoogleDrive();
        } catch (desktopAuthErr: any) {
          throw new Error(
            desktopAuthErr?.message ||
              'No se pudo conectar con Google Drive desde Fastoria Studio Desktop.',
          );
        }
        if (!res?.accessToken) {
          throw new Error('No se recibió un token válido de Google Drive.');
        }
        if (shouldVerify) {
          const check = await verifyGoogleDriveConnectivity(res.accessToken);
          if (!check.ok) {
            throw new Error(check.error || 'No se pudo constatar conectividad con Google Drive.');
          }
        }
        setGoogleToken(res.accessToken);
        try {
          localStorage.setItem('evo_google_token', res.accessToken);
          localStorage.setItem(
            'evo_google_token_expiry',
            String(Date.now() + Math.max(60, (res.expiresInSec || 3300) - 120) * 1000),
          );
        } catch {
          // ignore storage errors
        }
        return res.accessToken;
      }

      // Si expiró o no existe en navegador web, renovarlo transparentemente con Firebase Auth
      const { initializeFirebase } = await import('@/firebase');
      const { auth } = initializeFirebase();
      const { signInWithPopup, GoogleAuthProvider } = await import('firebase/auth');

      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');

      if (auth.currentUser?.email) {
        provider.setCustomParameters({ login_hint: auth.currentUser.email });
      }

      try {
        const authResult = await signInWithPopup(auth, provider);
        const accessToken = GoogleAuthProvider.credentialFromResult(authResult)?.accessToken || null;

        if (!accessToken) {
          throw new Error('Google no devolvió un token de acceso a Drive.');
        }
        if (shouldVerify) {
          const check = await verifyGoogleDriveConnectivity(accessToken);
          if (!check.ok) {
            throw new Error(check.error || 'No se pudo constatar conectividad con Google Drive.');
          }
        }

        setGoogleToken(accessToken);
        try {
          localStorage.setItem('evo_google_token', accessToken);
          // Guardamos expiración a los 55 minutos (3300000 ms)
          localStorage.setItem('evo_google_token_expiry', String(Date.now() + 3300000));
        } catch (e) {
          console.warn('[useGoogleDriveAuth] Fallo al almacenar nuevo token en localStorage:', e);
        }
        return accessToken;
      } catch (error: any) {
        console.warn('[useGoogleDriveAuth] No se pudo renovar token de Google Drive:', error.message || error);
        if (error.code === 'auth/popup-closed-by-user') {
          throw new Error('Proceso cancelado. Se necesita acceso a Drive para guardar el video.');
        }
        throw new Error(error.message || 'No se pudo conectar con tu Google Drive de tutor.');
      }
    },
    [googleToken],
  );

  return {
    googleToken,
    setGoogleToken,
    ensureGoogleToken
  };
}
