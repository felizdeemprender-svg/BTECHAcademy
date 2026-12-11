import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import ffmpegStatic from 'ffmpeg-static';

export interface PreprocessVoiceOptions {
  inputPath: string;
  outputPath: string;
  /** true = voz humana grabada por micrófono (aplica reducción de ruido afftdn + highpass + recorte suave). */
  isHumanRecording: boolean;
  ffmpegBin?: string;
}

export interface PreprocessVoiceResult {
  outputPath: string;
  durationSec: number;
}

export function resolveSharedFfmpegBin(explicitBin?: string): string {
  if (explicitBin && fs.existsSync(explicitBin)) return explicitBin;
  const customBin = path.join(process.cwd(), 'node_modules', 'custom-ffmpeg-build', 'ffmpeg');
  if (fs.existsSync(customBin)) return customBin;
  if (ffmpegStatic) {
    const unpacked = ffmpegStatic.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return 'ffmpeg';
}

export function buildVoicePreprocessFilter(isHumanRecording: boolean): string {
  if (isHumanRecording) {
    // Limpieza de estudio para grabación de micrófono real:
    // 1) afftdn reduce ruido de fondo/ambiente (-25dB floor)
    // 2) highpass=85Hz limpia golpes de mesa / retumbo de aire
    // 3) silenceremove quita silencios muertos al inicio y pausas largas > 350ms sin cortar respiraciones naturales
    return 'afftdn=nf=-25,highpass=f=85,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-40dB:stop_periods=-1:stop_duration=0.35:stop_threshold=-38dB';
  }
  // Recorte inteligente de pausas robóticas en TTS (> 220ms) para ritmo ágil de Reels/Stories
  return 'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-45dB:stop_periods=-1:stop_duration=0.22:stop_threshold=-42dB';
}

export function probeAudioDurationWithFfmpeg(filePath: string, ffmpegBin?: string): Promise<number> {
  const bin = resolveSharedFfmpegBin(ffmpegBin);
  return new Promise((resolve) => {
    const proc = spawn(bin, ['-i', filePath], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', () => resolve(0));
    proc.on('close', () => {
      const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
      if (!m) {
        resolve(0);
        return;
      }
      const hours = Number(m[1]);
      const mins = Number(m[2]);
      const secs = Number(m[3]);
      const total = hours * 3600 + mins * 60 + secs;
      resolve(Number.isFinite(total) && total > 0 ? total : 0);
    });
  });
}

function runFfmpegFilter(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg audio-preprocess falló (${code}): ${stderr.slice(-300)}`));
    });
  });
}

/**
 * Preprocesa una pista de voz por escena (TTS o grabación humana) ANTES de medir su duración
 * final, garantizando sincronía exacta entre video, subtítulos ASS y audio limpio.
 */
export async function preprocessSceneVoice(
  opts: PreprocessVoiceOptions,
): Promise<PreprocessVoiceResult> {
  const bin = resolveSharedFfmpegBin(opts.ffmpegBin);
  const filter = buildVoicePreprocessFilter(opts.isHumanRecording);

  try {
    await runFfmpegFilter(bin, [
      '-nostdin',
      '-y',
      '-i', opts.inputPath,
      '-af', filter,
      '-c:a', 'libmp3lame',
      '-b:a', '128k',
      '-ar', '44100',
      '-ac', '1',
      opts.outputPath,
    ]);

    const dur = await probeAudioDurationWithFfmpeg(opts.outputPath, bin);
    if (dur >= 0.25 && fs.existsSync(opts.outputPath)) {
      return { outputPath: opts.outputPath, durationSec: dur };
    }
  } catch (err) {
    console.warn('[AudioPreprocess] Fallback a pista original tras error en filtro:', err);
  }

  // Fallback seguro si silenceremove dejó el archivo vacío (ej. grabación muy baja)
  if (opts.inputPath !== opts.outputPath && fs.existsSync(opts.inputPath)) {
    fs.copyFileSync(opts.inputPath, opts.outputPath);
  }
  const fallbackDur = await probeAudioDurationWithFfmpeg(opts.outputPath, bin);
  return { outputPath: opts.outputPath, durationSec: fallbackDur };
}
