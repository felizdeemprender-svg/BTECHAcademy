import { describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import {
  buildVoicePreprocessFilter,
  preprocessSceneVoice,
  resolveSharedFfmpegBin,
} from '../audio-preprocess';

describe('audio-preprocess (silenceremove + limpieza de estudio afftdn)', () => {
  it('genera cadenas de filtro diferenciadas para grabación humana y para TTS', () => {
    const humanFilter = buildVoicePreprocessFilter(true);
    expect(humanFilter).toContain('afftdn');
    expect(humanFilter).toContain('highpass=f=85');
    expect(humanFilter).toContain('silenceremove');

    const ttsFilter = buildVoicePreprocessFilter(false);
    expect(ttsFilter).not.toContain('afftdn');
    expect(ttsFilter).toContain('silenceremove');
  });

  it('recorta silencios muertos en FFmpeg real y retorna duración exacta del MP3 resultante', async () => {
    const ffmpegBin = resolveSharedFfmpegBin();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-pre-test-'));
    try {
      const rawInput = path.join(tmpDir, 'raw_with_silence.mp3');
      const cleanedOut = path.join(tmpDir, 'cleaned.mp3');

      // Generar 1s tono + 1.5s silencio + 1s tono (= 3.5s total)
      execFileSync(
        ffmpegBin,
        [
          '-y',
          '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
          '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=1.5',
          '-f', 'lavfi', '-i', 'sine=frequency=520:duration=1',
          '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[a]',
          '-map', '[a]',
          '-c:a', 'libmp3lame',
          rawInput,
        ],
        { stdio: 'pipe' },
      );

      const res = await preprocessSceneVoice({
        inputPath: rawInput,
        outputPath: cleanedOut,
        isHumanRecording: true,
        ffmpegBin,
      });

      expect(fs.existsSync(res.outputPath)).toBe(true);
      // Debe haber recortado la pausa de 1.5s, dejando ~2.0s–2.6s (< 3.1s original)
      expect(res.durationSec).toBeGreaterThan(1.5);
      expect(res.durationSec).toBeLessThan(3.1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
