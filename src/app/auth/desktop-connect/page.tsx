'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/auth-context';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Globe, Loader2, Monitor, AlertCircle, HardDrive } from 'lucide-react';

function DesktopConnectContent() {
  const searchParams = useSearchParams();
  const { user, isLoading } = useAuth();
  const [status, setStatus] = useState<'idle' | 'handing_off' | 'need_drive' | 'need_google_confirm' | 'done' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [linkedEmail, setLinkedEmail] = useState<string | null>(null);
  const triggeredRef = useRef(false);

  const mode = searchParams?.get('mode') === 'drive' ? 'drive' : 'login';
  const port = Number(searchParams?.get('port') || 0);
  const state = searchParams?.get('state') || '';
  const validParams = port >= 1024 && port <= 65535 && state.length >= 16;

  const sendDriveTokenToDesktop = async (googleToken: string, expiresInSec: number) => {
    setStatus('handing_off');
    setErrorMsg(null);
    const cbRes = await fetch(`http://127.0.0.1:${port}/desktop-drive-callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state, googleToken, expiresInSec }),
    });
    if (!cbRes.ok) {
      throw new Error('Fastoria Studio Desktop no respondio al callback local de Drive.');
    }
    setStatus('done');
  };

  const sendAuthToDesktop = async (payload: {
    customToken?: string;
    googleIdToken?: string;
    googleAccessToken?: string;
    googleToken?: string;
  }) => {
    const cbRes = await fetch(`http://127.0.0.1:${port}/desktop-auth-callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        state,
        ...payload,
      }),
    });
    if (!cbRes.ok) {
      throw new Error('Fastoria Studio Desktop no respondio al callback local.');
    }
    setStatus('done');
  };

  const handleGoogleOAuthHandoff = async () => {
    triggeredRef.current = true;
    setStatus('handing_off');
    setErrorMsg(null);
    try {
      const { initializeFirebase } = await import('@/firebase');
      const { auth } = initializeFirebase();
      const { signInWithPopup, GoogleAuthProvider } = await import('firebase/auth');

      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      if (user?.email) {
        provider.setCustomParameters({ login_hint: user.email });
      }

      const authResult = await signInWithPopup(auth, provider);
      const cred = GoogleAuthProvider.credentialFromResult(authResult);
      const googleIdToken = cred?.idToken || undefined;
      const googleAccessToken = cred?.accessToken || undefined;

      if (!googleIdToken && !googleAccessToken) {
        throw new Error('Google no devolvio credenciales de sesion para Fastoria Desktop.');
      }

      if (googleAccessToken) {
        try {
          localStorage.setItem('evo_google_token', googleAccessToken);
          localStorage.setItem('evo_google_token_expiry', String(Date.now() + 3300000));
        } catch {
          // ignore storage errors
        }
      }

      setLinkedEmail(authResult.user?.email || user?.email || null);
      await sendAuthToDesktop({
        googleIdToken,
        googleAccessToken,
        googleToken: googleAccessToken,
      });
    } catch (err: any) {
      triggeredRef.current = false;
      setStatus('error');
      setErrorMsg(err?.message || 'No se pudo completar la autenticacion con Google.');
    }
  };

  const handleAuthorizeDrive = async () => {
    setStatus('handing_off');
    setErrorMsg(null);
    try {
      const { initializeFirebase } = await import('@/firebase');
      const { auth } = initializeFirebase();
      const { signInWithPopup, GoogleAuthProvider } = await import('firebase/auth');

      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      if (user?.email) {
        provider.setCustomParameters({ login_hint: user.email });
      }

      const authResult = await signInWithPopup(auth, provider);
      const accessToken = GoogleAuthProvider.credentialFromResult(authResult)?.accessToken;
      if (!accessToken) {
        throw new Error('Google no devolvio un token de acceso a Drive.');
      }

      try {
        localStorage.setItem('evo_google_token', accessToken);
        localStorage.setItem('evo_google_token_expiry', String(Date.now() + 3300000));
      } catch {
        // ignore storage errors
      }

      await sendDriveTokenToDesktop(accessToken, 3300);
    } catch (err: any) {
      setStatus('error');
      setErrorMsg(err?.message || 'No se pudo autorizar Google Drive.');
    }
  };

  useEffect(() => {
    if (!validParams || isLoading || triggeredRef.current) return;

    if (mode === 'drive') {
      try {
        const saved = localStorage.getItem('evo_google_token');
        const exp = Number(localStorage.getItem('evo_google_token_expiry') || 0);
        if (saved && saved !== 'null' && exp > Date.now() + 60000) {
          triggeredRef.current = true;
          const remainingSec = Math.max(60, Math.floor((exp - Date.now()) / 1000));
          sendDriveTokenToDesktop(saved, remainingSec).catch((err) => {
            triggeredRef.current = false;
            setStatus('error');
            setErrorMsg(err?.message || 'Error enviando token de Drive.');
          });
          return;
        }
      } catch {
        // ignore storage errors
      }
      setStatus('need_drive');
      return;
    }

    if (!user) return;
    triggeredRef.current = true;

    const handoffLogin = async () => {
      setStatus('handing_off');
      setErrorMsg(null);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/auth/desktop-handoff', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = await res.json();

        // Fallback universal sin IAM signBlob (Cloud Run / Firebase App Hosting):
        // confirmar con 1 clic via Google OAuth y pasar credencial directa + Google Drive a Desktop.
        if (data?.code === 'CUSTOM_TOKEN_UNAVAILABLE' || data?.fallbackMode === 'google_oauth') {
          setStatus('need_google_confirm');
          return;
        }

        if (!res.ok || !data.success || !data.customToken) {
          throw new Error(data.error || 'No se pudo autorizar la vinculacion.');
        }

        let googleToken: string | undefined;
        try {
          const saved = localStorage.getItem('evo_google_token');
          const exp = Number(localStorage.getItem('evo_google_token_expiry') || 0);
          if (saved && saved !== 'null' && exp > Date.now()) {
            googleToken = saved;
          }
        } catch {
          // opcional
        }

        setLinkedEmail(user.email || null);
        await sendAuthToDesktop({
          customToken: data.customToken,
          googleToken,
        });
      } catch (err: any) {
        triggeredRef.current = false;
        setStatus('error');
        setErrorMsg(err?.message || 'Error vinculando con Fastoria Studio Desktop.');
      }
    };

    handoffLogin();
  }, [validParams, isLoading, user, port, state, mode]);

  if (!validParams) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <Card className="w-full max-w-md border border-border">
          <CardContent className="p-6 text-center space-y-3">
            <AlertCircle className="h-8 w-8 text-danger mx-auto" />
            <h1 className="text-lg font-bold">Enlace de vinculacion invalido</h1>
            <p className="text-xs text-muted-foreground">
              Volve a iniciar la accion desde Fastoria Studio Desktop para generar un enlace nuevo.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md border border-border">
        <CardContent className="p-7 text-center space-y-5">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary mx-auto">
            {status === 'done' ? (
              <CheckCircle2 className="h-6 w-6 text-success" />
            ) : status === 'handing_off' || isLoading ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : mode === 'drive' ? (
              <HardDrive className="h-6 w-6" />
            ) : (
              <Monitor className="h-6 w-6" />
            )}
          </div>

          {status === 'done' ? (
            <div className="space-y-2">
              <h1 className="text-xl font-bold text-foreground">
                {mode === 'drive' ? 'Google Drive autorizado' : 'Sesion vinculada'}
              </h1>
              <p className="text-sm text-muted-foreground">
                {mode === 'drive'
                  ? 'Fastoria Studio Desktop ya tiene acceso a tu Google Drive y esta continuando el render local. Podes cerrar esta pestana.'
                  : `Fastoria Studio Desktop ya inicio sesion con tu cuenta (${linkedEmail || user?.email || 'Google'}). Podes cerrar esta pestana y volver a la aplicacion.`}
              </p>
            </div>
          ) : status === 'error' ? (
            <div className="space-y-3">
              <h1 className="text-lg font-bold text-foreground">No se pudo completar la vinculacion</h1>
              <p className="text-xs text-danger">{errorMsg}</p>
              <Button
                type="button"
                className="w-full"
                onClick={() =>
                  mode === 'drive' ? handleAuthorizeDrive() : handleGoogleOAuthHandoff()
                }
              >
                Reintentar con Google
              </Button>
            </div>
          ) : mode === 'drive' && status === 'need_drive' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-foreground">Autorizar Google Drive para Desktop</h1>
                <p className="text-sm text-muted-foreground">
                  Confirma el acceso a tu Google Drive en este navegador para que Fastoria Studio Desktop suba los videos e infografias generados en local.
                </p>
              </div>
              <Button
                type="button"
                className="w-full h-11 font-semibold gap-2"
                onClick={handleAuthorizeDrive}
              >
                <HardDrive className="h-4 w-4" />
                Autorizar Google Drive
              </Button>
            </div>
          ) : status === 'need_google_confirm' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-foreground">Confirmar acceso para Desktop</h1>
                <p className="text-sm text-muted-foreground">
                  Confirma con un clic tu cuenta de Google ({user?.email}) para vincular la sesion y Google Drive en Fastoria Studio Desktop.
                </p>
              </div>
              <Button
                type="button"
                className="w-full h-11 font-semibold gap-2"
                onClick={handleGoogleOAuthHandoff}
              >
                <Globe className="h-4 w-4" />
                Autorizar Fastoria Desktop con Google
              </Button>
            </div>
          ) : user ? (
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-foreground">Conectando con Fastoria Studio Desktop</h1>
              <p className="text-sm text-muted-foreground">
                Transfiriendo autorizacion de {user.email} de forma segura...
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-foreground">Vincular Fastoria Studio Desktop</h1>
                <p className="text-sm text-muted-foreground">
                  Inicia sesion en tu navegador habitual y volveras automaticamente a la app de escritorio (con Google Drive ya conectado).
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full h-11 font-semibold gap-2"
                onClick={handleGoogleOAuthHandoff}
              >
                <Globe className="h-4 w-4 text-primary" />
                Continuar con Google
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function DesktopConnectPage() {
  return (
    <Suspense fallback={null}>
      <DesktopConnectContent />
    </Suspense>
  );
}
