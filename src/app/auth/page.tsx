'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Sparkles, AlertCircle, Loader2, Globe, ShieldCheck, ShieldAlert, Copy, Cookie, ArrowRight } from 'lucide-react';
import { useAuth } from '@/components/auth-context';
import { getFastoriaDesktop } from '@/lib/desktop/desktop-bridge';
import { useToast } from '@/hooks/use-toast';

// Fallback for Alert components if local import fails
const CustomAlert = ({ variant, children, className }: any) => (
  <div className={`p-4 rounded-sm border flex gap-3 ${variant === 'destructive' ? 'bg-danger/10 border-danger/25 text-danger' : 'bg-blue-50 border-blue-200 text-blue-900'} ${className}`}>
    {children}
  </div>
);

export default function AuthPage() {
  const [loading, setLoading] = useState(false);
  const [showPopupWarning, setShowPopupWarning] = useState(false);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [popupLostError, setPopupLostError] = useState(false);
  const [mounted, setMounted] = useState(false);
  
  const {
    loginWithGoogle,
    loginWithGoogleRedirect,
    loginWithCustomToken,
    loginWithGoogleCredential,
    user,
    isLoading: authLoading,
    isRedirecting
  } = useAuth();
  
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted && user) {
      router.push('/dashboard');
    }
  }, [user, mounted, router]);

  if (!mounted) return null;

  const handleCopyDomain = () => {
    if (unauthorizedDomain) {
      navigator.clipboard.writeText(unauthorizedDomain);
      toast({ title: 'Copiado', description: 'Dominio listo para pegar en Firebase Console.' });
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setShowPopupWarning(false);
    setUnauthorizedDomain(null);
    setPopupLostError(false);
    
    try {
      const desktopApi = getFastoriaDesktop();
      if (desktopApi?.authenticateWithBrowser) {
        const { customToken, googleIdToken, googleAccessToken, googleToken } =
          await desktopApi.authenticateWithBrowser();
        const effectiveDriveToken = googleToken || googleAccessToken;
        if (effectiveDriveToken) {
          try {
            localStorage.setItem('evo_google_token', effectiveDriveToken);
            localStorage.setItem('evo_google_token_expiry', String(Date.now() + 3300000));
          } catch {
            // ignore storage errors
          }
        }
        if (customToken) {
          await loginWithCustomToken(customToken);
        } else if (googleIdToken || googleAccessToken) {
          await loginWithGoogleCredential(googleIdToken, googleAccessToken);
        } else {
          throw new Error('No se recibieron credenciales validas desde el navegador.');
        }
        toast({ title: 'Bienvenido', description: 'Sesión vinculada con Fastoria Studio Desktop.' });
        return;
      }

      await loginWithGoogle();
      toast({ title: 'Bienvenido', description: 'Has iniciado sesión con Google Workspace.' });
    } catch (error: any) {
      console.warn("[Login Error]", error);
      
      // En Cloud Workstations, el popup es bloqueado casi siempre
      if (error.code === 'auth/popup-blocked' || error.message?.includes('popup-blocked')) {
        setShowPopupWarning(true);
      } else if (error.code === 'auth/unauthorized-domain') {
        setUnauthorizedDomain(window.location.hostname);
      } else if (error.code === 'auth/popup-closed-by-user' || error.message?.includes('missing initial state')) {
        setPopupLostError(true);
      } else {
        toast({ 
          variant: 'destructive', 
          title: 'Error de acceso', 
          description: error.message || 'No se pudo completar el inicio de sesión con Google.' 
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRedirectLogin = async () => {
    setLoading(true);
    setPopupLostError(false);
    setShowPopupWarning(false);
    try {
      await loginWithGoogleRedirect();
    } catch (error: any) {
      console.warn("[Redirect Login Error]", error);
      if (error.code === 'auth/unauthorized-domain') {
        setUnauthorizedDomain(window.location.hostname);
      } else if (error.message?.includes('missing initial state')) {
        setPopupLostError(true);
      } else {
        toast({ 
          variant: 'destructive', 
          title: 'Error de redirección', 
          description: error.message 
        });
      }
      setLoading(false);
    }
  };

  if (isRedirecting || (authLoading && !user)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6 text-center space-y-5">
        <div className="w-14 h-14 bg-card border border-border rounded-xl flex items-center justify-center">
          <Loader2 className="animate-spin text-primary h-7 w-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-foreground">Verificando Sesión</h2>
          <p className="text-muted-foreground text-sm">Conectando con el entorno seguro de Evolución...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6">
      <div className="w-full max-w-[440px] space-y-7 animate-in fade-in duration-200">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary text-primary-foreground mb-2">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="text-3xl font-headline font-bold text-foreground tracking-tight">Evolución Académica</h1>
          <p className="text-sm text-muted-foreground font-medium">Plataforma Institucional de Formación</p>
        </div>

        <Card className="overflow-hidden bg-card">
          <CardContent className="p-7 pt-8 space-y-6">
            {showPopupWarning && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <CustomAlert variant="destructive">
                  <div className="space-y-1">
                    <p className="font-semibold text-sm flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> Popup Bloqueado</p>
                    <p className="text-xs leading-relaxed">Tu navegador bloqueó la ventana de Google. Usa el método de redirección para evitar este bloqueo.</p>
                  </div>
                </CustomAlert>
                <Button variant="default" className="w-full h-12 font-semibold bg-accent hover:bg-accent/90 flex items-center justify-center gap-2 text-white" onClick={handleGoogleRedirectLogin}>
                  <ArrowRight className="h-4 w-4" /> Entrar por Redirección
                </Button>
              </div>
            )}

            {unauthorizedDomain && (
              <CustomAlert variant="destructive">
                <div className="space-y-3">
                  <p className="font-semibold text-sm flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> Dominio no Autorizado</p>
                  <p className="text-xs leading-relaxed">Añade este dominio en <strong>Firebase Console &gt; Authentication &gt; Settings</strong>:</p>
                  <div className="flex items-center gap-2">
                    <code className="bg-card p-2 rounded-sm border border-danger/25 flex-1 font-code break-all text-xs text-danger">
                      {unauthorizedDomain}
                    </code>
                    <Button size="icon" variant="outline" className="h-9 w-9 shrink-0 bg-card" onClick={handleCopyDomain}>
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CustomAlert>
            )}

            {popupLostError && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <CustomAlert variant="destructive" className="bg-warn/10 border-warn/25 text-warn">
                  <div className="space-y-2">
                    <p className="font-semibold text-sm flex items-center gap-2"><Cookie className="h-4 w-4 text-warn shrink-0" /> Error de Comunicación (401)</p>
                    <p className="text-xs leading-relaxed">En Cloud Workstations, el navegador bloquea la sesión por seguridad. <strong>Usa Modo Incógnito</strong> para una solución definitiva.</p>
                  </div>
                </CustomAlert>
                <div className="grid gap-2">
                  <Button variant="default" className="w-full h-12 font-semibold bg-warn hover:bg-warn/90 flex items-center justify-center gap-2 text-white" onClick={handleGoogleRedirectLogin}>
                    <ArrowRight className="h-4 w-4" /> Entrar por Redirección (Recomendado)
                  </Button>
                </div>
              </div>
            )}

            {!popupLostError && !showPopupWarning && (
              <div className="space-y-6">
                <div className="text-center space-y-1.5">
                  <h2 className="text-lg font-headline font-semibold text-foreground">Acceso a la plataforma</h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Utiliza tu cuenta de Google o institucional para acceder a tus cursos y contenido.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button variant="outline" className="w-full h-12 text-sm font-semibold flex items-center justify-center gap-2.5" onClick={handleGoogleLogin} disabled={loading}>
                    <Globe className="h-4 w-4 text-accent" /> Continuar con Google
                  </Button>
                  <Button variant="ghost" className="w-full h-10 text-xs font-medium text-muted-foreground" onClick={handleGoogleRedirectLogin} disabled={loading}>
                    ¿Problemas con el popup? <span className="text-accent ml-1 underline underline-offset-4">Usar redirección</span>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
          <CardFooter className="bg-muted/40 p-5 border-t border-border">
            <div className="flex flex-col items-center gap-1.5 mx-auto">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-muted-foreground shrink-0" />
                <p className="text-xs text-foreground/80 font-semibold">Entorno Seguro Evolución</p>
              </div>
              <p className="text-xs text-muted-foreground max-w-[300px] text-center leading-relaxed">Solo usuarios previamente autorizados por la institución pueden acceder a este entorno.</p>
            </div>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
