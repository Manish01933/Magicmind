import { fetchHumanTtsUrl, pickBestEarpieceVoice, type EarpieceLanguage } from './earpieceVoice.ts';

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Generates an organic pink-ish radio static buffer for authentic FM noise bursts.
 */
function createStaticNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    // Blend pink + white for warm analog FM hiss + crisp crackle
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    const crackle = Math.random() > 0.994 ? (Math.random() * 2 - 1) * 0.9 : 0;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2) * 0.7 + white * 0.42 + crackle));
  }
  return buffer;
}

/**
 * Soft analog saturation curve so the spoken letter sounds genuinely broadcast over FM radio.
 */
function createRadioSaturationCurve(amount = 22): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class FmRadioAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseCache: AudioBuffer | null = null;
  private activeNodes: Set<AudioScheduledSourceNode> = new Set();

  ensureContext(): AudioContext | null {
    const AC = getAudioContextCtor();
    if (!AC) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AC();
      this.noiseCache = null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseCache || this.noiseCache.sampleRate !== ctx.sampleRate) {
      this.noiseCache = createStaticNoiseBuffer(ctx, 2.5);
    }
    return this.noiseCache;
  }

  stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    this.activeNodes.clear();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  dispose(): void {
    this.stopAll();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.noiseCache = null;
  }

  /**
   * Plays authentic FM radio dial searching static + whistling carrier sweep + channel lock-in chime.
   */
  playScanTuneSequence(durationMs = 2400, intensity = 0.72): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) {
      return new Promise((resolve) => setTimeout(resolve, durationMs));
    }

    const now = ctx.currentTime;
    const durSec = Math.max(0.8, durationMs / 1000);
    const vol = Math.max(0.08, Math.min(0.42, intensity * 0.34));

    return new Promise((resolve) => {
      try {
        // Static hiss sweeping across frequencies like an analog tuner
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        noise.loop = true;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.6;
        bp.frequency.setValueAtTime(650, now);
        bp.frequency.exponentialRampToValueAtTime(2200, now + durSec * 0.25);
        bp.frequency.exponentialRampToValueAtTime(520, now + durSec * 0.5);
        bp.frequency.exponentialRampToValueAtTime(2600, now + durSec * 0.78);
        bp.frequency.exponentialRampToValueAtTime(1100, now + durSec * 0.94);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.08);
        // Quick station pass-by dips for hyper-realism
        gain.gain.linearRampToValueAtTime(vol * 0.3, now + durSec * 0.32);
        gain.gain.linearRampToValueAtTime(vol * 1.05, now + durSec * 0.45);
        gain.gain.linearRampToValueAtTime(vol * 0.25, now + durSec * 0.72);
        gain.gain.linearRampToValueAtTime(vol * 0.92, now + durSec * 0.86);
        gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);

        noise.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);

        // Subtle FM tuning heterodyne whistle sweeping past stations
        const whistle = ctx.createOscillator();
        whistle.type = 'sine';
        const wGain = ctx.createGain();
        whistle.frequency.setValueAtTime(3100, now);
        whistle.frequency.exponentialRampToValueAtTime(780, now + durSec * 0.35);
        whistle.frequency.exponentialRampToValueAtTime(2650, now + durSec * 0.65);
        whistle.frequency.exponentialRampToValueAtTime(560, now + durSec * 0.92);

        wGain.gain.setValueAtTime(0.0001, now);
        wGain.gain.linearRampToValueAtTime(vol * 0.14, now + durSec * 0.22);
        wGain.gain.linearRampToValueAtTime(0.002, now + durSec * 0.4);
        wGain.gain.linearRampToValueAtTime(vol * 0.12, now + durSec * 0.62);
        wGain.gain.exponentialRampToValueAtTime(0.0001, now + durSec * 0.96);

        whistle.connect(wGain);
        wGain.connect(ctx.destination);

        // Crisp subtle lock-in double tone when channel catches!
        const lockOsc = ctx.createOscillator();
        lockOsc.type = 'triangle';
        lockOsc.frequency.setValueAtTime(880, now + durSec - 0.16);
        lockOsc.frequency.setValueAtTime(1174, now + durSec - 0.08);
        const lockGain = ctx.createGain();
        lockGain.gain.setValueAtTime(0.0001, now + durSec - 0.17);
        lockGain.gain.linearRampToValueAtTime(vol * 0.32, now + durSec - 0.15);
        lockGain.gain.exponentialRampToValueAtTime(0.0001, now + durSec + 0.06);

        lockOsc.connect(lockGain);
        lockGain.connect(ctx.destination);

        this.activeNodes.add(noise);
        this.activeNodes.add(whistle);
        this.activeNodes.add(lockOsc);

        noise.start(now);
        noise.stop(now + durSec + 0.02);
        whistle.start(now);
        whistle.stop(now + durSec + 0.02);
        lockOsc.start(now + durSec - 0.17);
        lockOsc.stop(now + durSec + 0.08);

        noise.onended = () => {
          this.activeNodes.delete(noise);
          this.activeNodes.delete(whistle);
          this.activeNodes.delete(lockOsc);
        };
      } catch {
        // ignore audio errors
      }
      setTimeout(resolve, durationMs);
    });
  }

  /**
   * Plays an FM signal error burst:
   * - 'intro': longer dramatic interference break right at 30s before first letter
   * - 'letter': short crisp "halka sa error" radio static glitch between letters
   * - 'final': smooth re-tune interference before final word or song return
   */
  playFmErrorBurst(
    kind: 'intro' | 'letter' | 'final',
    intensity = 0.72
  ): Promise<void> {
    const durMs = kind === 'intro' ? 920 : kind === 'final' ? 560 : 320;
    const ctx = this.ensureContext();
    if (!ctx) {
      return new Promise((resolve) => setTimeout(resolve, durMs));
    }

    const now = ctx.currentTime;
    const durSec = durMs / 1000;
    const baseVol =
      Math.max(0.06, Math.min(0.45, intensity * (kind === 'intro' ? 0.38 : kind === 'final' ? 0.32 : 0.24)));

    return new Promise((resolve) => {
      try {
        // Filtered static burst
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        noise.loop = true;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = kind === 'letter' ? 2.4 : 1.4;
        bp.frequency.setValueAtTime(kind === 'intro' ? 1900 : 1450, now);
        bp.frequency.exponentialRampToValueAtTime(kind === 'intro' ? 680 : 2100, now + durSec * 0.55);
        bp.frequency.exponentialRampToValueAtTime(1200, now + durSec);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(baseVol, now + 0.025);
        if (kind === 'intro') {
          // Stuttering real signal-drop pulse
          nGain.gain.setValueAtTime(baseVol * 0.22, now + 0.22);
          nGain.gain.linearRampToValueAtTime(baseVol * 1.15, now + 0.32);
          nGain.gain.setValueAtTime(baseVol * 0.18, now + 0.55);
          nGain.gain.linearRampToValueAtTime(baseVol * 0.95, now + 0.66);
        }
        nGain.gain.exponentialRampToValueAtTime(0.001, now + durSec);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(ctx.destination);

        // Quick RF squelch chirp / signal error beep
        const glitchOsc = ctx.createOscillator();
        glitchOsc.type = kind === 'intro' ? 'sawtooth' : 'square';
        const gFilter = ctx.createBiquadFilter();
        gFilter.type = 'bandpass';
        gFilter.frequency.value = 1300;
        gFilter.Q.value = 3.0;
        const gGain = ctx.createGain();

        if (kind === 'intro') {
          glitchOsc.frequency.setValueAtTime(1650, now);
          glitchOsc.frequency.exponentialRampToValueAtTime(340, now + 0.18);
          glitchOsc.frequency.setValueAtTime(2150, now + 0.32);
          glitchOsc.frequency.exponentialRampToValueAtTime(510, now + 0.52);
          gGain.gain.setValueAtTime(0.0001, now);
          gGain.gain.linearRampToValueAtTime(baseVol * 0.28, now + 0.02);
          gGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
          gGain.gain.setValueAtTime(baseVol * 0.24, now + 0.33);
          gGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
        } else {
          glitchOsc.frequency.setValueAtTime(kind === 'final' ? 920 : 1480, now);
          glitchOsc.frequency.exponentialRampToValueAtTime(
            kind === 'final' ? 1720 : 720,
            now + durSec * 0.72
          );
          gGain.gain.setValueAtTime(0.0001, now);
          gGain.gain.linearRampToValueAtTime(baseVol * 0.18, now + 0.018);
          gGain.gain.exponentialRampToValueAtTime(0.0001, now + durSec * 0.78);
        }

        glitchOsc.connect(gFilter);
        gFilter.connect(gGain);
        gGain.connect(ctx.destination);

        this.activeNodes.add(noise);
        this.activeNodes.add(glitchOsc);

        noise.start(now);
        noise.stop(now + durSec + 0.02);
        glitchOsc.start(now);
        glitchOsc.stop(now + durSec + 0.02);

        noise.onended = () => {
          this.activeNodes.delete(noise);
          this.activeNodes.delete(glitchOsc);
        };
      } catch {
        // ignore audio errors
      }
      setTimeout(resolve, durMs);
    });
  }

  /**
   * Speaks a single chunk (e.g. "M" or "Manish") using natural human HD TTS
   * processed through a real FM Radio bandpass + warm saturation filter with
   * a faint static bed underneath. Falls back gracefully to device speechSynthesis.
   */
  async speakRadioChunk(
    chunk: string,
    language: EarpieceLanguage,
    intensity = 0.72,
    prefetchedUrlPromise?: Promise<string | null>,
    rate = 0.94
  ): Promise<void> {
    const clean = chunk.trim();
    if (!clean) return;

    const ctx = this.ensureContext();
    let staticNode: AudioBufferSourceNode | null = null;
    let staticGain: GainNode | null = null;

    // Gentle radio hiss bed under the spoken letter so it blends right into the FM broadcast
    if (ctx) {
      try {
        staticNode = ctx.createBufferSource();
        staticNode.buffer = this.getNoiseBuffer(ctx);
        staticNode.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1650;
        bp.Q.value = 0.9;
        staticGain = ctx.createGain();
        staticGain.gain.setValueAtTime(Math.max(0.015, intensity * 0.065), ctx.currentTime);
        staticNode.connect(bp);
        bp.connect(staticGain);
        staticGain.connect(ctx.destination);
        this.activeNodes.add(staticNode);
        staticNode.start();
      } catch {
        staticNode = null;
      }
    }

    const stopStaticBed = () => {
      if (staticNode) {
        try {
          if (staticGain && ctx) {
            staticGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
          }
          staticNode.stop(ctx ? ctx.currentTime + 0.1 : undefined);
        } catch {
          // ignore
        }
        this.activeNodes.delete(staticNode);
        staticNode = null;
      }
    };

    try {
      const url = prefetchedUrlPromise
        ? await prefetchedUrlPromise
        : await fetchHumanTtsUrl(clean, language);

      if (url && ctx) {
        const played = await this.playFilteredBlobUrl(ctx, url, rate);
        if (played) {
          stopStaticBed();
          return;
        }
      }

      if (url) {
        const playedPlain = await this.playPlainAudioUrl(url, rate);
        if (playedPlain) {
          stopStaticBed();
          return;
        }
      }

      await this.speakDeviceFallback(clean, language, rate);
    } finally {
      stopStaticBed();
    }
  }

  private async playFilteredBlobUrl(
    ctx: AudioContext,
    blobUrl: string,
    rate: number
  ): Promise<boolean> {
    try {
      const res = await fetch(blobUrl);
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr.slice(0));

      return await new Promise<boolean>((resolve) => {
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.playbackRate.value = Math.max(0.8, Math.min(1.25, rate));

        // FM radio vocal shaping: cuts deep rumble & ultra-high hiss, boosts warm mid clarity
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 280;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3400;

        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 1400;
        mid.Q.value = 1.2;
        mid.gain.value = 4.5;

        const shaper = ctx.createWaveShaper();
        shaper.curve = createRadioSaturationCurve(14);
        shaper.oversample = '2x';

        const gain = ctx.createGain();
        gain.gain.value = 1.35;

        src.connect(hp);
        hp.connect(lp);
        lp.connect(mid);
        mid.connect(shaper);
        shaper.connect(gain);
        gain.connect(ctx.destination);

        this.activeNodes.add(src);
        src.onended = () => {
          this.activeNodes.delete(src);
          resolve(true);
        };
        src.start();
      });
    } catch {
      return false;
    }
  }

  private playPlainAudioUrl(url: string, rate: number): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const audio = new Audio(url);
        audio.volume = 1;
        audio.playbackRate = Math.max(0.8, Math.min(1.25, rate));
        audio.onended = () => resolve(true);
        audio.onerror = () => resolve(false);
        void audio.play().catch(() => resolve(false));
      } catch {
        resolve(false);
      }
    });
  }

  private speakDeviceFallback(
    text: string,
    language: EarpieceLanguage,
    rate: number
  ): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve();
        return;
      }
      try {
        const voices = window.speechSynthesis.getVoices();
        const best = pickBestEarpieceVoice(voices, language);
        const u = new SpeechSynthesisUtterance(text);
        u.lang = best?.lang || language;
        if (best) u.voice = best;
        u.rate = rate;
        u.pitch = 0.96;
        u.volume = 1;
        u.onend = () => resolve();
        u.onerror = () => resolve();
        window.speechSynthesis.speak(u);
      } catch {
        resolve();
      }
    });
  }
}

/**
 * Splits a spectator's chosen word/phrase/number into crisp individual FM reveal characters.
 * E.g. "MANISH" -> ["M", "A", "N", "I", "S", "H"]
 *      "4582"   -> ["4", "5", "8", "2"]
 *      "7H"     -> ["7", "H"]
 */
export function splitWordForFmReveal(raw: string): string[] {
  const clean = raw.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const out: string[] = [];
  for (const ch of clean) {
    if (ch === ' ') continue;
    out.push(ch.toUpperCase());
  }
  return out;
}
