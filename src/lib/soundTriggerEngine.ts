import type { SoundTriggerSettings } from '../types/remoteFlash.ts';

export interface SoundLevelTelemetry {
  levelPct: number; // 0 - 100 instantaneous transient level
  noiseFloorPct: number; // 0 - 100 adaptive room noise floor
  thresholdPct: number; // 0 - 100 active trigger threshold
}

export interface SoundTriggerCallbacks {
  onLevel?: (telemetry: SoundLevelTelemetry) => void;
  onTrigger?: (peakPct: number) => void;
  onStateChange?: (running: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * Foreground-only Web Audio API Snap / Clap Sound Trigger Engine.
 * - Explicitly requests user microphone permission via getUserMedia
 * - Runs a high-pass BiquadFilterNode to isolate sharp transients (finger snap / clap) and reject low-frequency rumble
 * - Maintains an adaptive ambient noise floor with configurable sensitivity, noise filter, and minimum trigger interval
 * - NEVER records, saves, or transmits audio over the network
 */
export class SoundTriggerEngine {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private highPass: BiquadFilterNode | null = null;
  private rafId: number | null = null;
  private running = false;
  private lastTriggerAt = 0;
  private rollingNoiseFloor = 0.015;
  private settings: SoundTriggerSettings;
  private callbacks: SoundTriggerCallbacks;

  constructor(initialSettings: SoundTriggerSettings, callbacks: SoundTriggerCallbacks = {}) {
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
  }

  updateSettings(next: SoundTriggerSettings) {
    this.settings = { ...next };
    if (this.highPass && this.audioCtx) {
      // Noise filter 0..100 maps high-pass cutoff from 450Hz to 2400Hz (removes speech/room hum, isolates crisp snaps/claps)
      const cutoff = 450 + (this.settings.noiseFilter / 100) * 1950;
      this.highPass.frequency.setTargetAtTime(cutoff, this.audioCtx.currentTime, 0.05);
    }
  }

  isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<{ ok: boolean; message: string }> {
    if (this.running) {
      return { ok: true, message: 'Sound trigger is already active.' };
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const msg = 'Microphone access is unavailable in this browser context (requires HTTPS).';
      this.callbacks.onError?.(msg);
      return { ok: false, message: msg };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (!AudioCtxCtor) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('Web Audio API is unavailable on this browser.');
      }

      const audioCtx = new AudioCtxCtor();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const highPass = audioCtx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 450 + (this.settings.noiseFilter / 100) * 1950;
      highPass.Q.value = 0.85;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.15;

      source.connect(highPass);
      highPass.connect(analyser);

      this.stream = stream;
      this.audioCtx = audioCtx;
      this.highPass = highPass;
      this.analyser = analyser;
      this.running = true;
      this.rollingNoiseFloor = 0.018;
      this.lastTriggerAt = Date.now() - this.settings.minIntervalMs + 300; // small warm-up guard
      this.callbacks.onStateChange?.(true);

      this.loop();
      return {
        ok: true,
        message: 'Foreground snap/clap detector active (audio stays 100% local, never recorded).',
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone permission denied. Allow microphone access to enable Sound Trigger.';
      this.callbacks.onError?.(msg);
      return { ok: false, message: msg };
    }
  }

  private loop = () => {
    if (!this.running || !this.analyser) return;

    const buffer = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buffer);

    // Compute peak transient amplitude and RMS energy
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < buffer.length; i++) {
      const v = Math.abs(buffer[i]);
      sumSq += v * v;
      if (v > peak) peak = v;
    }
    const rms = Math.sqrt(sumSq / buffer.length);

    // Snap/clap signature combines sharp peak amplitude with crest factor (peak vs rms)
    const crestBoost = rms > 0.002 ? Math.min(2.2, peak / (rms * 2.2)) : 1;
    const transientScore = Math.min(1, peak * (0.75 + 0.35 * crestBoost));

    // Slowly adapt ambient noise floor when signal is not a sharp spike
    if (transientScore < this.rollingNoiseFloor * 2.1) {
      this.rollingNoiseFloor = this.rollingNoiseFloor * 0.94 + transientScore * 0.06;
    }

    // Map sensitivity (1..100) to threshold: higher sensitivity = lower threshold
    const baseThreshold = 0.42 - (this.settings.sensitivity / 100) * 0.36; // 0.42 down to 0.06
    const noiseMultiplier = 1.6 + (this.settings.noiseFilter / 100) * 2.1;
    const effectiveThreshold = Math.min(
      0.85,
      Math.max(baseThreshold, this.rollingNoiseFloor * noiseMultiplier)
    );

    const levelPct = Math.round(Math.min(100, transientScore * 140));
    const noiseFloorPct = Math.round(Math.min(100, this.rollingNoiseFloor * 140));
    const thresholdPct = Math.round(Math.min(100, effectiveThreshold * 140));

    this.callbacks.onLevel?.({ levelPct, noiseFloorPct, thresholdPct });

    const now = Date.now();
    if (
      transientScore >= effectiveThreshold &&
      peak >= 0.045 &&
      now - this.lastTriggerAt >= this.settings.minIntervalMs
    ) {
      this.lastTriggerAt = now;
      this.callbacks.onTrigger?.(levelPct);
    }

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
    this.highPass = null;
    this.analyser = null;
    this.callbacks.onLevel?.({ levelPct: 0, noiseFloorPct: 0, thresholdPct: 0 });
    this.callbacks.onStateChange?.(false);
  }
}
