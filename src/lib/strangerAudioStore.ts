// Offline IndexedDB audio store + authentic Web Audio dialer/ringback/GSM-filter synthesizer for Stranger Dialer

import type {
  StrangerAmbienceLevel,
  StrangerBuiltInPack,
  StrangerRingRegion,
  StrangerScriptLanguage,
} from '../server/strangerHub.ts';

export interface StrangerTimedBeat {
  url: string;
  label: string;
  cue: string;
  pauseAfterSec: number;
}

export interface StrangerBuiltInPackMeta {
  id: Exclude<StrangerBuiltInPack, 'custom_only'>;
  name: string;
  voiceName: string;
  lang: 'hi-IN' | 'pa-IN';
  cardLabel: string;
  masterUrl: string;
  totalDurationLabel: string;
  pickupDelaySec: number;
  beats: StrangerTimedBeat[];
}

export const BUILT_IN_CALL_PACKS: Record<
  Exclude<StrangerBuiltInPack, 'custom_only'>,
  StrangerBuiltInPackMeta
> = {
  hindi_nishi: {
    id: 'hindi_nishi',
    name: 'Hindi Call (Nishi)',
    voiceName: 'Nishi · Female',
    lang: 'hi-IN',
    cardLabel: 'Ace of Spades (हुकुम का इक्का)',
    masterUrl: '/assets/stranger/hindi_master_timed.mp3',
    totalDurationLabel: '51.5s',
    pickupDelaySec: 0.9,
    beats: [
      {
        url: '/assets/stranger/hi_1.mp3',
        label: 'Hello? Kaun?',
        cue: 'Apni baat shuru karein ("Sorry galat number lag gaya shayad")',
        pauseAfterSec: 2.2,
      },
      {
        url: '/assets/stranger/hi_2.mp3',
        label: 'Awaaz kat rahi / Galat number',
        cue: 'Boliye: "Ek magic trick chal raha hai, help karoge?"',
        pauseAfterSec: 3.6,
      },
      {
        url: '/assets/stranger/hi_3.mp3',
        label: 'Prank call to nahi?',
        cue: 'Spectator ko bolein card dhyan se sochein',
        pauseAfterSec: 2.6,
      },
      {
        url: '/assets/stranger/hi_4.mp3',
        label: 'Haanji puchiye',
        cue: 'Puchein: "Mere dost ne kaun sa card chuna hai?"',
        pauseAfterSec: 3.8,
      },
      {
        url: '/assets/stranger/hi_5.mp3',
        label: 'REVEAL — हुकुम का इक्का',
        cue: 'Audience reaction ke liye pause!',
        pauseAfterSec: 2.4,
      },
      {
        url: '/assets/stranger/hi_6.mp3',
        label: 'Number kahan se mila? Bye!',
        cue: 'Call natural disconnect',
        pauseAfterSec: 0.9,
      },
    ],
  },
  punjabi_parveen: {
    id: 'punjabi_parveen',
    name: 'Punjabi Call (Parveen)',
    voiceName: 'Parveen · Male',
    lang: 'pa-IN',
    cardLabel: 'Queen of Hearts (ਪਾਨ ਦੀ ਰਾਣੀ)',
    masterUrl: '/assets/stranger/punjabi_master_timed.mp3',
    totalDurationLabel: '50.1s',
    pickupDelaySec: 0.9,
    beats: [
      {
        url: '/assets/stranger/pa_1.mp3',
        label: 'Hello? Kaun bol rahe ho?',
        cue: 'Boliye: "Sorry shayad wrong number lag gaya"',
        pauseAfterSec: 2.2,
      },
      {
        url: '/assets/stranger/pa_2.mp3',
        label: 'Awaaz kat rahi / Kis nal gal?',
        cue: 'Boliye: "Ek magic show chal raha hai, help karoge?"',
        pauseAfterSec: 3.6,
      },
      {
        url: '/assets/stranger/pa_3.mp3',
        label: 'Prank call ta nahi?',
        cue: 'Spectator ko card sochne ko bolein',
        pauseAfterSec: 2.6,
      },
      {
        url: '/assets/stranger/pa_4.mp3',
        label: 'Hanji tusi pucho',
        cue: 'Puchein: "Mere dost ne kehda patta chunya hai?"',
        pauseAfterSec: 3.8,
      },
      {
        url: '/assets/stranger/pa_5.mp3',
        label: 'REVEAL — ਪਾਨ ਦੀ ਰਾਣੀ',
        cue: 'Audience reaction ke liye pause!',
        pauseAfterSec: 2.4,
      },
      {
        url: '/assets/stranger/pa_6.mp3',
        label: 'Number kitho milya? Bye!',
        cue: 'Call natural disconnect',
        pauseAfterSec: 0.9,
      },
    ],
  },
};

export type StrangerClipRole = 'intro' | 'convincer' | 'outro';
export type StrangerClipPack = 'hi' | 'pa';
export type StrangerClipSlot =
  | 'intro'
  | 'convincer'
  | 'outro'
  | 'intro_hi'
  | 'convincer_hi'
  | 'outro_hi'
  | 'intro_pa'
  | 'convincer_pa'
  | 'outro_pa'
  | 'slot_3'
  | 'slot_4'
  | 'slot_5'
  | 'slot_6'
  | 'slot_7'
  | 'slot_8'
  | 'slot_9';

export function keypadSlotToClipSlot(num: number): StrangerClipSlot | null {
  if (num >= 3 && num <= 9) return `slot_${num}` as StrangerClipSlot;
  return null;
}

export interface StrangerClipMeta {
  slot: StrangerClipSlot;
  mimeType: string;
  sizeBytes: number;
  updatedAt: number;
  fileName: string;
}

export function resolveClipSlot(
  role: StrangerClipRole,
  lang: StrangerScriptLanguage
): StrangerClipSlot {
  if (lang === 'pa-IN') return `${role}_pa` as StrangerClipSlot;
  if (lang === 'hi-IN') return `${role}_hi` as StrangerClipSlot;
  return role;
}

const DB_NAME = 'stranger_audio_db_v1';
const STORE_NAME = 'clips';
const META_KEY = 'stranger_clip_meta_v1';
const OFFLINE_CFG_KEY = 'stranger_offline_cfg_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open audio DB'));
  });
}

export async function saveStrangerClip(
  slot: StrangerClipSlot,
  blob: Blob,
  fileName = `${slot}.webm`
): Promise<StrangerClipMeta> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save audio clip'));
  });
  db.close();

  const meta: StrangerClipMeta = {
    slot,
    mimeType: blob.type || 'audio/webm',
    sizeBytes: blob.size,
    updatedAt: Date.now(),
    fileName,
  };
  const all = getStrangerClipMetas();
  all[slot] = meta;
  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
  return meta;
}

export async function loadStrangerClip(slot: StrangerClipSlot): Promise<Blob | null> {
  try {
    const db = await openDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slot);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('Failed to read clip'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function loadStrangerClipWithFallback(
  role: StrangerClipRole,
  lang: StrangerScriptLanguage
): Promise<Blob | null> {
  const langSlot = resolveClipSlot(role, lang);
  const direct = await loadStrangerClip(langSlot);
  if (direct) return direct;
  if (langSlot !== role) {
    return loadStrangerClip(role);
  }
  return null;
}

export async function deleteStrangerClip(slot: StrangerClipSlot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete clip'));
    });
    db.close();
  } catch {
    // ignore
  }
  const all = getStrangerClipMetas();
  delete all[slot];
  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function getStrangerClipMetas(): Partial<Record<StrangerClipSlot, StrangerClipMeta>> {
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<StrangerClipSlot, StrangerClipMeta>>;
  } catch {
    return {};
  }
}

export function saveOfflineSnapshot(data: unknown): void {
  try {
    window.localStorage.setItem(OFFLINE_CFG_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export function loadOfflineSnapshot<T>(): T | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_CFG_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

// =========================================================================
// Web Audio API: Authentic DTMF, Ringback, GSM Filter & Call Line Ambience
// =========================================================================

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function primeDialerAudio(): void {
  getAudioContext();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      if (!window.speechSynthesis.speaking) {
        const silent = new SpeechSynthesisUtterance(' ');
        silent.volume = 0;
        silent.rate = 2;
        window.speechSynthesis.speak(silent);
      }
    } catch {
      // ignore
    }
  }
}

function makeSoftClipCurve(amount = 6): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Connects a source node through an authentic GSM / cellular telephone filter chain:
 * Highpass 320Hz -> Lowpass 3200Hz -> Mid presence +4.5dB @ 1250Hz -> gentle saturation -> DynamicsCompressor
 */
function connectThroughPhoneFilter(
  ctx: AudioContext,
  source: AudioNode,
  destination: AudioNode
): void {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 320;
  hp.Q.value = 0.8;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3200;
  lp.Q.value = 0.9;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 1250;
  presence.Q.value = 1.1;
  presence.gain.value = 4.5;

  const shaper = ctx.createWaveShaper();
  shaper.curve = makeSoftClipCurve(5);
  shaper.oversample = '2x';

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -24;
  comp.knee.value = 18;
  comp.ratio.value = 5;
  comp.attack.value = 0.005;
  comp.release.value = 0.14;

  source.connect(hp);
  hp.connect(lp);
  lp.connect(presence);
  presence.connect(shaper);
  shaper.connect(comp);
  comp.connect(destination);
}

export interface AmbienceController {
  setSpeaker: (speakerOn: boolean) => void;
  stop: () => void;
}

/**
 * Generates subtle realistic GSM line hiss / room ambience so connected calls
 * never drop into artificial dead digital silence between phrases.
 */
export function startCallAmbience(
  level: StrangerAmbienceLevel,
  initialSpeaker = true
): AmbienceController {
  const ctx = getAudioContext();
  if (!ctx || level === 'off') {
    return {
      setSpeaker: () => {},
      stop: () => {},
    };
  }

  let speakerOn = initialSpeaker;
  const durationSec = 2;
  const bufferSize = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  // Pink-ish noise feels much warmer and more natural than harsh white static
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    const streetRumble = level === 'street' ? Math.sin(i / 480) * 0.03 : 0;
    data[i] = (b0 + b1 + b2 + white * 0.09 + streetRumble) * 0.65;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = level === 'street' ? 920 : 1450;
  band.Q.value = level === 'street' ? 0.5 : 0.7;

  const gain = ctx.createGain();
  const baseVol = level === 'street' ? 0.032 : 0.014;
  gain.gain.setValueAtTime(speakerOn ? baseVol : baseVol * 0.35, ctx.currentTime);

  src.connect(band);
  band.connect(gain);
  gain.connect(ctx.destination);
  src.start();

  return {
    setSpeaker: (next: boolean) => {
      speakerOn = next;
      try {
        gain.gain.setTargetAtTime(next ? baseVol : baseVol * 0.35, ctx.currentTime, 0.05);
      } catch {
        // ignore
      }
    },
    stop: () => {
      try {
        gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        setTimeout(() => {
          try {
            src.stop();
            src.disconnect();
          } catch {
            // ignore
          }
        }, 120);
      } catch {
        // ignore
      }
    },
  };
}

const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

export function playDtmfTone(digit: string): void {
  const pair = DTMF_FREQS[digit];
  if (!pair) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.09, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
  gain.connect(ctx.destination);

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sine';
  osc2.type = 'sine';
  osc1.frequency.value = pair[0];
  osc2.frequency.value = pair[1];
  osc1.connect(gain);
  osc2.connect(gain);
  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + 0.14);
  osc2.stop(now + 0.14);
}

export interface RingbackController {
  setSpeaker: (speakerOn: boolean) => void;
  stop: () => void;
}

export function startRingbackTone(
  region: StrangerRingRegion,
  initialSpeaker = true
): RingbackController {
  const ctx = getAudioContext();
  let stopped = false;
  let speakerOn = initialSpeaker;
  let cycleTimer: ReturnType<typeof setTimeout> | null = null;
  let activeGain: GainNode | null = null;
  let oscA: OscillatorNode | null = null;
  let oscB: OscillatorNode | null = null;

  const killBurst = () => {
    try {
      oscA?.stop();
      oscB?.stop();
    } catch {
      // ignore
    }
    oscA = null;
    oscB = null;
    activeGain = null;
  };

  const playBurst = (durationMs: number, f1: number, f2: number) => {
    if (stopped || !ctx) return;
    killBurst();
    const now = ctx.currentTime;
    const g = ctx.createGain();
    const targetVol = speakerOn ? 0.16 : 0.038;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(targetVol, now + 0.025);
    g.gain.setValueAtTime(targetVol, now + durationMs / 1000 - 0.03);
    g.gain.linearRampToValueAtTime(0.001, now + durationMs / 1000);
    g.connect(ctx.destination);

    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    a.type = 'sine';
    b.type = 'sine';
    a.frequency.value = f1;
    b.frequency.value = f2;
    a.connect(g);
    b.connect(g);
    a.start(now);
    b.start(now);
    a.stop(now + durationMs / 1000 + 0.01);
    b.stop(now + durationMs / 1000 + 0.01);
    activeGain = g;
    oscA = a;
    oscB = b;
  };

  const runCycle = () => {
    if (stopped) return;
    if (region === 'US') {
      playBurst(2000, 440, 480);
      cycleTimer = setTimeout(runCycle, 6000);
    } else {
      // Authentic India / UK double-ring cadence: 0.4s ON, 0.2s OFF, 0.4s ON, 2.0s OFF
      playBurst(400, 400, 450);
      cycleTimer = setTimeout(() => {
        if (stopped) return;
        playBurst(400, 400, 450);
        cycleTimer = setTimeout(runCycle, 2400);
      }, 600);
    }
  };

  runCycle();

  return {
    setSpeaker: (next: boolean) => {
      speakerOn = next;
      if (activeGain && ctx) {
        try {
          activeGain.gain.setValueAtTime(next ? 0.16 : 0.038, ctx.currentTime);
        } catch {
          // ignore
        }
      }
    },
    stop: () => {
      stopped = true;
      if (cycleTimer) clearTimeout(cycleTimer);
      killBurst();
    },
  };
}

export function playCallConnectClick(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.07, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  g.connect(ctx.destination);
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(580, now);
  osc.frequency.exponentialRampToValueAtTime(280, now + 0.08);
  osc.connect(g);
  osc.start(now);
  osc.stop(now + 0.1);

  // Subtle soft pickup rustle right after line connects
  const len = Math.floor(ctx.sampleRate * 0.12);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    ch[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.25;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buf;
  const ng = ctx.createGain();
  ng.gain.value = 0.05;
  const filt = ctx.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.value = 1100;
  noise.connect(filt);
  filt.connect(ng);
  ng.connect(ctx.destination);
  noise.start(now + 0.04);
}

export function playCallEndTone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  [0, 0.22].forEach((offset) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + offset);
    g.gain.linearRampToValueAtTime(0.09, now + offset + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
    g.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 480;
    osc.connect(g);
    osc.start(now + offset);
    osc.stop(now + offset + 0.15);
  });
}

// =========================================================================
// Natural Speech Synthesis Helper (Fallback when no custom MP3 uploaded)
// =========================================================================

export function stopStrangerSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakStrangerLine(
  text: string,
  lang: StrangerScriptLanguage,
  speakerOn: boolean,
  altHindiFallbackText?: string
): Promise<void> {
  return new Promise((resolve) => {
    if (
      !text.trim() ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      setTimeout(resolve, Math.min(3500, Math.max(1200, text.length * 45)));
      return;
    }
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume();

      const voices = window.speechSynthesis.getVoices();
      const lower = lang.toLowerCase();
      const exactPa =
        voices.find((v) => v.lang.toLowerCase() === 'pa-in') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('pa'));
      const hiVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('hi'));

      const pickVoiceByHint = (list: SpeechSynthesisVoice[], preferFemale: boolean) => {
        if (list.length <= 1) return list[0];
        const femaleHints = /female|woman|lekha|kalpana|swara|heera|nishi|neerja|ananya|google hindi/i;
        const maleHints = /male|man|rishi|hemant|prabhat|madhur|parveen|arjun/i;
        return (
          list.find((v) => (preferFemale ? femaleHints.test(v.name) : maleHints.test(v.name))) ||
          list[0]
        );
      };

      let matched: SpeechSynthesisVoice | undefined;
      let finalText = text;
      let finalLang = lang;

      if (lang === 'pa-IN') {
        if (exactPa) {
          matched = exactPa;
        } else if (hiVoices.length > 0) {
          matched = pickVoiceByHint(hiVoices, false);
          finalLang = 'hi-IN';
          if (altHindiFallbackText) finalText = altHindiFallbackText;
        } else {
          matched = voices.find((v) => v.lang.toLowerCase() === 'en-in');
        }
      } else if (lang === 'hi-IN') {
        matched = pickVoiceByHint(hiVoices, true);
      } else {
        matched =
          voices.find((v) => v.lang.toLowerCase() === lower) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(lower.slice(0, 2)));
      }

      const utter = new SpeechSynthesisUtterance(finalText);
      utter.lang = finalLang;
      utter.rate = finalLang === 'pa-IN' ? 0.94 : finalLang === 'hi-IN' ? 0.95 : 0.98;
      utter.pitch = finalLang === 'pa-IN' ? 0.95 : 1.02;
      utter.volume = speakerOn ? 1.0 : 0.35;
      if (matched) utter.voice = matched;

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
      setTimeout(done, Math.max(5000, finalText.length * 120));
    } catch {
      setTimeout(resolve, 2000);
    }
  });
}

export interface ClipPlaybackHandle {
  stop: () => void;
  setSpeaker: (speakerOn: boolean) => void;
  ended: Promise<void>;
}

/**
 * Plays a recorded/uploaded audio clip with optional real GSM telephone bandpass filter
 * so even a regular voice memo sounds indistinguishable from a live cellular phone call!
 */
export async function playBlobClipFiltered(
  blob: Blob,
  speakerOn: boolean,
  phoneFilter = true
): Promise<ClipPlaybackHandle> {
  const ctx = getAudioContext();

  // Preferred Web Audio decode path (supports authentic GSM bandpass + compression!)
  if (ctx && phoneFilter) {
    try {
      const arrayBuf = await blob.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;

      const outGain = ctx.createGain();
      outGain.gain.value = speakerOn ? 1.15 : 0.34;
      outGain.connect(ctx.destination);

      connectThroughPhoneFilter(ctx, src, outGain);

      let stopped = false;
      const ended = new Promise<void>((resolve) => {
        src.onended = () => resolve();
      });

      src.start();
      return {
        stop: () => {
          if (stopped) return;
          stopped = true;
          try {
            src.stop();
            src.disconnect();
          } catch {
            // ignore
          }
        },
        setSpeaker: (next: boolean) => {
          try {
            outGain.gain.setTargetAtTime(next ? 1.15 : 0.34, ctx.currentTime, 0.04);
          } catch {
            // ignore
          }
        },
        ended,
      };
    } catch {
      // Fallback to HTMLAudioElement below if browser can't decode WebM blob
    }
  }

  const audio = await playBlobClip(blob, speakerOn);
  const ended = new Promise<void>((resolve) => {
    audio.addEventListener('ended', () => resolve(), { once: true });
    audio.addEventListener('error', () => resolve(), { once: true });
  });
  return {
    stop: () => {
      try {
        audio.pause();
        audio.src = '';
      } catch {
        // ignore
      }
    },
    setSpeaker: (next: boolean) => {
      audio.volume = next ? 1.0 : 0.32;
    },
    ended,
  };
}

export async function playBlobClip(blob: Blob, speakerOn: boolean): Promise<HTMLAudioElement> {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.volume = speakerOn ? 1.0 : 0.32;
  audio.addEventListener(
    'ended',
    () => {
      URL.revokeObjectURL(url);
    },
    { once: true }
  );
  await audio.play();
  return audio;
}

/**
 * Plays a built-in beat MP3 URL through the authentic GSM telephone bandpass filter
 * (with clean HTMLAudio fallback if decoding fails).
 */
export async function playUrlClipFiltered(
  url: string,
  speakerOn: boolean,
  phoneFilter = true
): Promise<ClipPlaybackHandle> {
  const ctx = getAudioContext();

  if (ctx && phoneFilter) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
        const src = ctx.createBufferSource();
        src.buffer = audioBuf;

        const outGain = ctx.createGain();
        outGain.gain.value = speakerOn ? 1.18 : 0.35;
        outGain.connect(ctx.destination);

        connectThroughPhoneFilter(ctx, src, outGain);

        let stopped = false;
        const ended = new Promise<void>((resolve) => {
          src.onended = () => resolve();
        });

        src.start();
        return {
          stop: () => {
            if (stopped) return;
            stopped = true;
            try {
              src.stop();
              src.disconnect();
            } catch {
              // ignore
            }
          },
          setSpeaker: (next: boolean) => {
            try {
              outGain.gain.setTargetAtTime(next ? 1.18 : 0.35, ctx.currentTime, 0.04);
            } catch {
              // ignore
            }
          },
          ended,
        };
      }
    } catch {
      // Fall through to HTMLAudioElement
    }
  }

  const audio = new Audio(url);
  audio.volume = speakerOn ? 1.0 : 0.32;
  const ended = new Promise<void>((resolve) => {
    audio.addEventListener('ended', () => resolve(), { once: true });
    audio.addEventListener('error', () => resolve(), { once: true });
  });
  await audio.play();
  return {
    stop: () => {
      try {
        audio.pause();
        audio.src = '';
      } catch {
        // ignore
      }
    },
    setSpeaker: (next: boolean) => {
      audio.volume = next ? 1.0 : 0.32;
    },
    ended,
  };
}
