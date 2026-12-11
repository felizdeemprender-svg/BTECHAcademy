'use client';

import React, { useEffect, useState } from 'react';
import { Monitor, Download, CheckCircle2, Cloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getDesktopDownloadUrl,
  getFastoriaDesktop,
  type DesktopCapabilities,
} from '@/lib/desktop/desktop-bridge';

interface DesktopRenderBannerProps {
  hasInfographic: boolean;
  className?: string;
}

export function DesktopRenderBanner({ hasInfographic, className = '' }: DesktopRenderBannerProps) {
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<DesktopCapabilities | null>(null);

  useEffect(() => {
    const api = getFastoriaDesktop();
    if (!api) return;
    setDesktopVersion(api.version || '1.0.0');
    api
      .getCapabilities()
      .then((cap) => setCapabilities(cap))
      .catch(() => null);
  }, []);

  if (desktopVersion) {
    const encoderLabel =
      capabilities?.hwEncoder && capabilities.hwEncoder !== 'cpu'
        ? `Aceleración GPU (${capabilities.hwEncoder.toUpperCase()})`
        : 'Procesamiento local nativo';

    return (
      <div
        className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border border-success/30 bg-success/5 ${className}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-success/15 text-success flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">
              Fastoria Studio Desktop v{desktopVersion} activo · 0 créditos de render
            </p>
            <p className="text-[11px] text-muted-foreground">
              {encoderLabel}. Videos e infografías se renderizan en tu equipo y se suben directo a tu Google Drive.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border ${
        hasInfographic ? 'border-primary/40 bg-primary/5' : 'border-border bg-muted/40'
      } ${className}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div
          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
            hasInfographic ? 'bg-primary/15 text-primary' : 'bg-card border border-border text-muted-foreground'
          }`}
        >
          {hasInfographic ? <Monitor className="h-4 w-4" /> : <Cloud className="h-4 w-4" />}
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="text-xs font-bold text-foreground">
            {hasInfographic
              ? 'Infografías Animadas: exportación MP4 exclusiva de Fastoria Studio Desktop'
              : 'Renderizando desde navegador web (nube · consume créditos)'}
          </p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {hasInfographic
              ? 'Podés editar el contenido y ver la animación en vivo desde el navegador. Para exportar el video MP4 a tu Drive sin costo de créditos, abrí esta campaña en Fastoria Studio Desktop.'
              : 'El render en servidor es más lento y descuenta créditos. Con Fastoria Studio Desktop generás videos e infografías gratis, hasta 10x más rápido y directo a tu Drive.'}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant={hasInfographic ? 'default' : 'outline'}
        size="sm"
        className="shrink-0 h-9 rounded-lg text-xs font-semibold gap-1.5"
        onClick={() => window.open(getDesktopDownloadUrl(), '_blank', 'noopener,noreferrer')}
      >
        <Download className="h-3.5 w-3.5" />
        Descargar App
      </Button>
    </div>
  );
}
