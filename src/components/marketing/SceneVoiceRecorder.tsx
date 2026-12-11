'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Loader2, CheckCircle2, RotateCcw, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

interface SceneVoiceRecorderProps {
  courseId: string;
  socialIndex: number;
  sceneIndex: number;
  voiceAudioUrl?: string;
  onRecorded: (data: { url: string; durationSec: number }) => void;
  onClear: () => void;
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SceneVoiceRecorder({
  courseId,
  socialIndex,
  sceneIndex,
  voiceAudioUrl,
  onRecorded,
  onClear,
}: SceneVoiceRecorderProps) {
  const { toast } = useToast();
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanupStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => cleanupStream();
  }, []);

  const measureBlobDuration = async (blob: Blob, fallbackSec: number): Promise<number> => {
    try {
      const arrayBuf = await blob.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          if (decoded.duration > 0.2) {
            return Number(decoded.duration.toFixed(2));
          }
        } finally {
          ctx.close().catch(() => null);
        }
      }
    } catch {
      // usar fallback
    }
    return Math.max(1, Number(fallbackSec.toFixed(2)));
  };

  const uploadVoiceBlob = async (blob: Blob, ext: string, contentType: string, fallbackDur: number) => {
    setIsUploading(true);
    try {
      const durationSec = await measureBlobDuration(blob, fallbackDur);
      const { initializeFirebase } = await import('@/firebase');
      const { ref, uploadBytes, getDownloadURL } = await import('firebase/storage');
      const { storage } = initializeFirebase();

      const storagePath = `courses/${courseId || 'draft'}/voiceovers/scene_${socialIndex}_${sceneIndex}_${Date.now()}.${ext}`;
      const snap = await uploadBytes(ref(storage, storagePath), blob, { contentType });
      const url = await getDownloadURL(snap.ref);
      onRecorded({ url, durationSec });
      toast({
        title: 'Voz guardada',
        description: `Audio de ${durationSec.toFixed(1)}s listo. Al renderizar se limpiará automáticamente con calidad de estudio.`,
      });
    } catch (uploadErr: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando audio',
        description: uploadErr?.message || 'No se pudo subir el archivo de voz.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (file.size < 512) {
      toast({ variant: 'destructive', title: 'Archivo inválido', description: 'El audio seleccionado está vacío.' });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast({ variant: 'destructive', title: 'Archivo demasiado grande', description: 'El máximo permitido por escena es 25 MB.' });
      return;
    }
    const rawExt = file.name.split('.').pop()?.toLowerCase() || 'mp3';
    const safeExt = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'mp3';
    await uploadVoiceBlob(file, safeExt, file.type || 'audio/mpeg', 4.5);
  };

  const startRecording = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast({
        variant: 'destructive',
        title: 'Micrófono no disponible',
        description: 'Tu navegador o dispositivo no permite capturar audio desde micrófono.',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        const fallbackDur = Math.max(1, (Date.now() - startedAtRef.current) / 1000);
        cleanupStream();
        setIsRecording(false);

        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 512) {
          toast({ variant: 'destructive', title: 'Grabación vacía', description: 'Intentá grabar al menos 1 segundo.' });
          return;
        }

        const ext = (recorder.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
        await uploadVoiceBlob(blob, ext, recorder.mimeType || 'audio/webm', fallbackDur);
      };

      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 250);
    } catch (err: any) {
      cleanupStream();
      toast({
        variant: 'destructive',
        title: 'Permiso de micrófono requerido',
        description: err?.message || 'Habilitá el acceso al micrófono para grabar tu voz.',
      });
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  if (isRecording) {
    return (
      <div className="rounded-xl border border-danger/40 bg-danger/5 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-danger animate-pulse" />
            <span className="text-xs font-bold text-danger uppercase tracking-wider tabular-nums">
              Grabando · {formatSeconds(elapsedSec)}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            className="h-8 text-xs font-bold gap-1.5"
            onClick={stopRecording}
          >
            <Square className="h-3 w-3 fill-current" />
            Detener y Guardar
          </Button>
        </div>
      </div>
    );
  }

  if (voiceAudioUrl) {
    return (
      <div className="rounded-xl border border-success/30 bg-success/5 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-success">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Voz propia grabada (limpieza de estudio automática · 0 créditos TTS)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px] font-semibold gap-1"
              onClick={startRecording}
              disabled={isUploading}
            >
              <RotateCcw className="h-3 w-3" />
              Regrabar
            </Button>
            <label className="inline-flex">
              <input
                type="file"
                accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*"
                className="hidden"
                disabled={isUploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = '';
                }}
              />
              <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-border bg-card text-[11px] font-semibold cursor-pointer hover:bg-muted">
                <Upload className="h-3 w-3" />
                Subir audio
              </span>
            </label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-[11px] text-danger hover:text-danger gap-1"
              onClick={onClear}
              disabled={isUploading}
            >
              <Trash2 className="h-3 w-3" />
              Volver a TTS
            </Button>
          </div>
        </div>
        <audio controls src={voiceAudioUrl} className="w-full h-8" />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
      <span className="text-[11px] text-muted-foreground">
        ¿Querés máxima naturalidad? Grabá o subí tu propia voz para esta escena (limpieza de estudio automática).
      </span>
      <div className="flex items-center gap-1.5 shrink-0">
        <label className="inline-flex">
          <input
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*"
            className="hidden"
            disabled={isUploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
              e.target.value = '';
            }}
          />
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-card text-xs font-semibold cursor-pointer hover:bg-muted">
            <Upload className="h-3.5 w-3.5 text-muted-foreground" />
            Subir audio
          </span>
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs font-semibold gap-1.5 shrink-0 bg-card"
          onClick={startRecording}
          disabled={isUploading}
        >
          {isUploading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Guardando...
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5 text-primary" />
              Grabar mi voz
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
