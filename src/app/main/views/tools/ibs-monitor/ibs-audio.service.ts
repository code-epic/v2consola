import { Injectable } from '@angular/core';

export type IBSSignalLevel = 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED';
export type IBSSoundPack =
  | 'sandra_soft'
  | 'noc_classic'
  | 'sonar_pulse'
  | 'industrial_klaxon'
  | 'digital_chime'
  | 'fire_alarm_deep';

interface ToneStep {
  freq: number;
  freqEnd?: number;
  startSec: number;
  durationSec: number;
  type: OscillatorType;
  gain?: number;
  lowpassHz?: number;
}

@Injectable({ providedIn: 'root' })
export class IbsAudioService {
  private audioCtx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    if (!this.audioCtx) {
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private getPattern(level: IBSSignalLevel, pack: IBSSoundPack = 'sandra_soft'): ToneStep[] {
    if (pack === 'noc_classic') {
      if (level === 'GREEN') {
        return [
          { freq: 523.25, startSec: 0, durationSec: 0.14, type: 'triangle', gain: 0.7 },
          { freq: 659.25, startSec: 0.15, durationSec: 0.16, type: 'triangle', gain: 0.75 },
          { freq: 783.99, startSec: 0.32, durationSec: 0.28, type: 'triangle', gain: 0.8 },
        ];
      }
      if (level === 'YELLOW') {
        return [
          { freq: 587.33, startSec: 0, durationSec: 0.18, type: 'sawtooth', gain: 0.45 },
          { freq: 587.33, startSec: 0.26, durationSec: 0.22, type: 'sawtooth', gain: 0.5 },
        ];
      }
      if (level === 'ORANGE') {
        return [
          { freq: 740, startSec: 0, durationSec: 0.16, type: 'sawtooth', gain: 0.55 },
          { freq: 554.37, startSec: 0.19, durationSec: 0.16, type: 'sawtooth', gain: 0.55 },
          { freq: 740, startSec: 0.4, durationSec: 0.2, type: 'sawtooth', gain: 0.6 },
        ];
      }
      // RED
      return [
        { freq: 880, startSec: 0, durationSec: 0.18, type: 'square', gain: 0.5 },
        { freq: 622.25, startSec: 0.2, durationSec: 0.18, type: 'square', gain: 0.5 },
        { freq: 880, startSec: 0.42, durationSec: 0.18, type: 'square', gain: 0.55 },
        { freq: 622.25, startSec: 0.62, durationSec: 0.22, type: 'square', gain: 0.55 },
      ];
    }

    if (pack === 'sonar_pulse') {
      if (level === 'GREEN') {
        return [
          { freq: 698.46, startSec: 0, durationSec: 0.24, type: 'sine', gain: 0.65 },
          { freq: 1046.5, startSec: 0.18, durationSec: 0.35, type: 'sine', gain: 0.55 },
        ];
      }
      if (level === 'YELLOW') {
        return [
          { freq: 440, startSec: 0, durationSec: 0.22, type: 'sine', gain: 0.7 },
          { freq: 554.37, startSec: 0.28, durationSec: 0.25, type: 'sine', gain: 0.7 },
        ];
      }
      if (level === 'ORANGE') {
        return [
          { freq: 659.25, startSec: 0, durationSec: 0.16, type: 'sine', gain: 0.78 },
          { freq: 523.25, startSec: 0.18, durationSec: 0.16, type: 'sine', gain: 0.78 },
          { freq: 659.25, startSec: 0.38, durationSec: 0.2, type: 'sine', gain: 0.8 },
        ];
      }
      return [
        { freq: 987.77, startSec: 0, durationSec: 0.15, type: 'sine', gain: 0.85 },
        { freq: 739.99, startSec: 0.17, durationSec: 0.15, type: 'sine', gain: 0.85 },
        { freq: 987.77, startSec: 0.38, durationSec: 0.15, type: 'sine', gain: 0.9 },
        { freq: 739.99, startSec: 0.55, durationSec: 0.22, type: 'sine', gain: 0.9 },
      ];
    }

    if (pack === 'industrial_klaxon') {
      if (level === 'GREEN') {
        return [
          { freq: 440, startSec: 0, durationSec: 0.14, type: 'triangle', gain: 0.65 },
          { freq: 659.25, startSec: 0.16, durationSec: 0.24, type: 'triangle', gain: 0.7 },
        ];
      }
      if (level === 'YELLOW') {
        return [
          { freq: 392, startSec: 0, durationSec: 0.2, type: 'sawtooth', gain: 0.55 },
          { freq: 493.88, startSec: 0.24, durationSec: 0.22, type: 'sawtooth', gain: 0.6 },
        ];
      }
      if (level === 'ORANGE') {
        return [
          { freq: 330, startSec: 0, durationSec: 0.22, type: 'sawtooth', gain: 0.65 },
          { freq: 520, startSec: 0.24, durationSec: 0.22, type: 'sawtooth', gain: 0.7 },
          { freq: 330, startSec: 0.5, durationSec: 0.24, type: 'sawtooth', gain: 0.7 },
        ];
      }
      // RED: klaxon bitonal grave-agudo de alta urgencia
      return [
        { freq: 293.66, startSec: 0, durationSec: 0.22, type: 'sawtooth', gain: 0.75 },
        { freq: 587.33, startSec: 0.23, durationSec: 0.22, type: 'square', gain: 0.6 },
        { freq: 293.66, startSec: 0.48, durationSec: 0.22, type: 'sawtooth', gain: 0.75 },
        { freq: 587.33, startSec: 0.71, durationSec: 0.28, type: 'square', gain: 0.65 },
      ];
    }

    if (pack === 'digital_chime') {
      if (level === 'GREEN') {
        return [
          { freq: 783.99, startSec: 0, durationSec: 0.12, type: 'sine', gain: 0.55 },
          { freq: 1046.5, startSec: 0.11, durationSec: 0.14, type: 'sine', gain: 0.6 },
          { freq: 1318.51, startSec: 0.23, durationSec: 0.28, type: 'sine', gain: 0.55 },
        ];
      }
      if (level === 'YELLOW') {
        return [
          { freq: 880, startSec: 0, durationSec: 0.12, type: 'sine', gain: 0.6 },
          { freq: 740, startSec: 0.15, durationSec: 0.18, type: 'sine', gain: 0.6 },
        ];
      }
      if (level === 'ORANGE') {
        return [
          { freq: 1046.5, startSec: 0, durationSec: 0.1, type: 'triangle', gain: 0.7 },
          { freq: 830.61, startSec: 0.13, durationSec: 0.1, type: 'triangle', gain: 0.7 },
          { freq: 1046.5, startSec: 0.28, durationSec: 0.12, type: 'triangle', gain: 0.75 },
        ];
      }
      return [
        { freq: 1174.66, startSec: 0, durationSec: 0.12, type: 'triangle', gain: 0.8 },
        { freq: 880, startSec: 0.14, durationSec: 0.12, type: 'triangle', gain: 0.8 },
        { freq: 1174.66, startSec: 0.3, durationSec: 0.12, type: 'triangle', gain: 0.85 },
        { freq: 880, startSec: 0.44, durationSec: 0.22, type: 'triangle', gain: 0.85 },
      ];
    }

    if (pack === 'fire_alarm_deep') {
      if (level === 'GREEN') {
        return [
          { freq: 523.25, startSec: 0, durationSec: 0.16, type: 'triangle', gain: 0.65, lowpassHz: 2400 },
          { freq: 659.25, startSec: 0.15, durationSec: 0.24, type: 'triangle', gain: 0.7, lowpassHz: 2600 },
        ];
      }
      if (level === 'YELLOW') {
        return [
          { freq: 520, freqEnd: 820, startSec: 0, durationSec: 0.26, type: 'sawtooth', gain: 0.6, lowpassHz: 2200 },
          { freq: 520, freqEnd: 820, startSec: 0.34, durationSec: 0.26, type: 'sawtooth', gain: 0.62, lowpassHz: 2200 },
        ];
      }
      if (level === 'ORANGE') {
        return [
          { freq: 560, freqEnd: 1020, startSec: 0, durationSec: 0.28, type: 'sawtooth', gain: 0.72, lowpassHz: 2400 },
          { freq: 840, freqEnd: 1280, startSec: 0, durationSec: 0.28, type: 'triangle', gain: 0.55, lowpassHz: 2600 },
          { freq: 560, freqEnd: 1020, startSec: 0.36, durationSec: 0.3, type: 'sawtooth', gain: 0.75, lowpassHz: 2400 },
          { freq: 840, freqEnd: 1280, startSec: 0.36, durationSec: 0.3, type: 'triangle', gain: 0.58, lowpassHz: 2600 },
        ];
      }
      // RED: Sirena / Alarma de Incendio brillante Temporal-3 (barrido ascendente-descendente + armónico)
      return [
        // Ráfaga 1
        { freq: 600, freqEnd: 1180, startSec: 0, durationSec: 0.34, type: 'sawtooth', gain: 0.82, lowpassHz: 2600 },
        { freq: 900, freqEnd: 1520, startSec: 0, durationSec: 0.34, type: 'triangle', gain: 0.55, lowpassHz: 2800 },
        // Ráfaga 2
        { freq: 600, freqEnd: 1180, startSec: 0.42, durationSec: 0.34, type: 'sawtooth', gain: 0.85, lowpassHz: 2600 },
        { freq: 900, freqEnd: 1520, startSec: 0.42, durationSec: 0.34, type: 'triangle', gain: 0.58, lowpassHz: 2800 },
        // Ráfaga 3 (sirena completa sube y baja dramáticamente)
        { freq: 620, freqEnd: 1240, startSec: 0.84, durationSec: 0.26, type: 'sawtooth', gain: 0.88, lowpassHz: 2800 },
        { freq: 1240, freqEnd: 560, startSec: 1.1, durationSec: 0.36, type: 'sawtooth', gain: 0.82, lowpassHz: 2200 },
        { freq: 930, freqEnd: 1580, startSec: 0.84, durationSec: 0.26, type: 'triangle', gain: 0.58, lowpassHz: 2900 },
        { freq: 1580, freqEnd: 780, startSec: 1.1, durationSec: 0.36, type: 'triangle', gain: 0.5, lowpassHz: 2200 },
      ];
    }

    // Default: sandra_soft (elegante y nítido para sala NOC)
    if (level === 'GREEN') {
      return [
        { freq: 523.25, startSec: 0, durationSec: 0.14, type: 'sine', gain: 0.6 },
        { freq: 659.25, startSec: 0.13, durationSec: 0.16, type: 'sine', gain: 0.65 },
        { freq: 783.99, startSec: 0.27, durationSec: 0.3, type: 'sine', gain: 0.7 },
      ];
    }
    if (level === 'YELLOW') {
      return [
        { freq: 520, startSec: 0, durationSec: 0.17, type: 'triangle', gain: 0.65 },
        { freq: 660, startSec: 0.22, durationSec: 0.22, type: 'triangle', gain: 0.7 },
      ];
    }
    if (level === 'ORANGE') {
      return [
        { freq: 720, startSec: 0, durationSec: 0.15, type: 'triangle', gain: 0.78 },
        { freq: 540, startSec: 0.18, durationSec: 0.15, type: 'triangle', gain: 0.78 },
        { freq: 720, startSec: 0.38, durationSec: 0.2, type: 'triangle', gain: 0.82 },
      ];
    }
    return [
      { freq: 860, startSec: 0, durationSec: 0.16, type: 'triangle', gain: 0.85 },
      { freq: 600, startSec: 0.18, durationSec: 0.16, type: 'triangle', gain: 0.85 },
      { freq: 860, startSec: 0.4, durationSec: 0.16, type: 'triangle', gain: 0.9 },
      { freq: 600, startSec: 0.58, durationSec: 0.24, type: 'triangle', gain: 0.9 },
    ];
  }

  /**
   * Reproduce en vivo la alerta sonora correspondiente al estado del semáforo IBS.
   */
  public playAlert(
    level: IBSSignalLevel,
    volume: number = 0.65,
    pack: IBSSoundPack = 'sandra_soft',
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const clampedVol = Math.max(0.02, Math.min(1, volume));
    const steps = this.getPattern(level, pack);
    const now = ctx.currentTime + 0.01;

    steps.forEach((step) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.type;
      osc.frequency.setValueAtTime(step.freq, now + step.startSec);
      if (step.freqEnd && step.freqEnd !== step.freq) {
        osc.frequency.linearRampToValueAtTime(
          step.freqEnd,
          now + step.startSec + step.durationSec,
        );
      }

      const peak = clampedVol * (step.gain ?? 0.7);
      gain.gain.setValueAtTime(0.0001, now + step.startSec);
      gain.gain.exponentialRampToValueAtTime(peak, now + step.startSec + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + step.startSec + step.durationSec,
      );

      if (step.lowpassHz) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(step.lowpassHz, now + step.startSec);
        filter.Q.setValueAtTime(3.2, now + step.startSec);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }

      gain.connect(ctx.destination);
      osc.start(now + step.startSec);
      osc.stop(now + step.startSec + step.durationSec + 0.03);
    });
  }

  /**
   * Sintetiza un archivo WAV PCM 16-bit mono (44.1 kHz) y dispara su descarga directa.
   */
  public downloadAlertWav(
    level: IBSSignalLevel,
    pack: IBSSoundPack = 'sandra_soft',
    volume: number = 0.75,
  ): void {
    const sampleRate = 44100;
    const steps = this.getPattern(level, pack);
    const totalDuration =
      Math.max(...steps.map((s) => s.startSec + s.durationSec)) + 0.15;
    const totalSamples = Math.ceil(totalDuration * sampleRate);
    const samples = new Float32Array(totalSamples);
    const clampedVol = Math.max(0.1, Math.min(1, volume));

    for (const step of steps) {
      const startIdx = Math.floor(step.startSec * sampleRate);
      const len = Math.floor(step.durationSec * sampleRate);
      const amp = clampedVol * (step.gain ?? 0.7) * 0.72;
      const f0 = step.freq;
      const f1 = step.freqEnd ?? step.freq;
      let phase = 0;
      let lpPrev = 0;
      const rc = step.lowpassHz ? 1 / (2 * Math.PI * step.lowpassHz) : 0;
      const dt = 1 / sampleRate;
      const alpha = rc > 0 ? dt / (rc + dt) : 1;

      for (let i = 0; i < len && startIdx + i < totalSamples; i++) {
        const progress = i / Math.max(1, len);
        const instFreq = f0 + (f1 - f0) * progress;
        phase += (2 * Math.PI * instFreq) / sampleRate;

        const attack = Math.min(1, i / (sampleRate * 0.018));
        const release = Math.min(1, (len - i) / (sampleRate * 0.04));
        const env = Math.min(attack, release) * (1 - progress * 0.12);

        let wave = Math.sin(phase);
        if (step.type === 'square') {
          wave = Math.sin(phase) >= 0 ? 0.65 : -0.65;
        } else if (step.type === 'triangle') {
          wave = (2 / Math.PI) * Math.asin(Math.sin(phase));
        } else if (step.type === 'sawtooth') {
          const norm = (phase / (2 * Math.PI)) % 1;
          wave = (2 * norm - 1) * 0.65;
        }

        if (rc > 0) {
          lpPrev = lpPrev + alpha * (wave - lpPrev);
          wave = lpPrev;
        }

        samples[startIdx + i] = Math.max(
          -0.98,
          Math.min(0.98, samples[startIdx + i] + wave * amp * env),
        );
      }
    }

    const wavBuffer = this.encodeWavPCM16(samples, sampleRate);
    const blob = new Blob([wavBuffer], { type: 'audio/wav' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    const levelSlug =
      level === 'GREEN'
        ? 'verde'
        : level === 'YELLOW'
          ? 'amarillo'
          : level === 'ORANGE'
            ? 'naranja_msgw'
            : 'rojo_critico';
    link.href = url;
    link.download = `ibs_alerta_${levelSlug}_${pack}.wav`;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  private encodeWavPCM16(samples: Float32Array, sampleRate: number): ArrayBuffer {
    const numChannels = 1;
    const bitsPerSample = 16;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const byteRate = sampleRate * blockAlign;
    const dataSize = samples.length * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }

    return buffer;
  }
}
