export type EarpieceSpeakMode = 'word_by_word' | 'spell_letters' | 'digits' | 'natural';
export type EarpieceWordsMode = 'letter_by_letter' | 'word_by_word' | 'full_word';
export type EarpieceNumbersMode = 'digits' | 'natural';
export type EarpieceLanguage = 'en-IN' | 'hi-IN' | 'en-US';
export type EarpieceVoiceEngine = 'human_hd' | 'device';
export type EarpieceHumanVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
export type EarpieceVoiceStyle = 'calm_whisper' | 'natural_friend' | 'clear_studio';

export interface HumanTtsFetchOptions {
  voice?: EarpieceHumanVoice;
  style?: EarpieceVoiceStyle;
}

export interface HumanTtsFetchResult {
  url: string | null;
  error?: string;
}

export function scoreEarpieceVoice(v: SpeechSynthesisVoice, lang: EarpieceLanguage): number {
  let score = 0;
  const vLang = v.lang.toLowerCase();
  const target = lang.toLowerCase();
  const targetPrefix = target.split('-')[0];
  const name = v.name.toLowerCase();

  if (vLang === target) score += 60;
  else if (vLang.startsWith(targetPrefix)) score += 35;

  if (/natural|neural|online|wavenet|studio|enhanced|premium|siri/i.test(name)) score += 110;
  if (/google/i.test(name)) score += 55;
  if (
    /neerja|prabhat|swara|madhur|rishi|veena|samantha|ava|allison|serena|daniel|moira|karen|aria|jenny|guy/i.test(
      name
    )
  ) {
    score += 48;
  }
  if (/microsoft/i.test(name)) score += 30;
  if (!v.localService) score += 15;
  if (/espeak|festival|pico|flite|robot|eloquence|compact/i.test(name)) score -= 90;
  return score;
}

export function pickBestEarpieceVoice(
  voices: SpeechSynthesisVoice[],
  lang: EarpieceLanguage,
  selectedURI = ''
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  if (selectedURI) {
    const chosen = voices.find((v) => v.voiceURI === selectedURI);
    if (chosen) return chosen;
  }
  return (
    [...voices].sort((a, b) => scoreEarpieceVoice(b, lang) - scoreEarpieceVoice(a, lang))[0] ||
    null
  );
}

/**
 * Splits text using SEPARATE words vs numbers modes so:
 * - Numeric "4582" with digits mode -> ["4", "5", "8", "2"]
 * - Word "manish" with letter_by_letter -> ["M", "A", "N", "I", "S", "H"]
 * - Phrase "lion king" with word_by_word -> ["lion", "king"]
 * - Phrase "manish" with full_word -> ["manish"]
 */
export function buildEarpieceSplitChunks(
  rawValue: string,
  wordsMode: EarpieceWordsMode,
  numbersMode: EarpieceNumbersMode
): string[] {
  const cleaned = rawValue.replace(/[.,;]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const isPureNumeric = /^-?\d+(\.\d+)?$/.test(cleaned);
  if (isPureNumeric) {
    if (numbersMode === 'natural') return [cleaned];
    return cleaned.split('').map((ch) => {
      if (ch === '.') return 'point';
      if (ch === '-') return 'minus';
      return ch;
    });
  }

  // Mixed or word input
  if (wordsMode === 'full_word') {
    return [rawValue.trim()];
  }

  const tokens = cleaned.split(' ').filter(Boolean);
  const out: string[] = [];

  for (const tok of tokens) {
    if (/^-?\d+(\.\d+)?$/.test(tok)) {
      if (numbersMode === 'digits') {
        for (const ch of tok.split('')) {
          if (ch === '.') out.push('point');
          else if (ch === '-') out.push('minus');
          else out.push(ch);
        }
      } else {
        out.push(tok);
      }
      continue;
    }

    if (wordsMode === 'letter_by_letter') {
      for (const ch of tok.split('')) {
        if (/[a-zA-Z0-9\u0900-\u097F]/.test(ch)) {
          out.push(ch.toUpperCase());
        }
      }
    } else {
      out.push(tok);
    }
  }

  return out;
}

export function buildEarpieceChunks(rawValue: string, speakMode: EarpieceSpeakMode): string[] {
  if (speakMode === 'spell_letters') {
    return buildEarpieceSplitChunks(rawValue, 'letter_by_letter', 'digits');
  }
  if (speakMode === 'natural') {
    return buildEarpieceSplitChunks(rawValue, 'full_word', 'natural');
  }
  return buildEarpieceSplitChunks(rawValue, 'word_by_word', 'digits');
}

export function earpiecePauseMs(speakMode: EarpieceSpeakMode): number {
  if (speakMode === 'spell_letters') return 380;
  if (speakMode === 'word_by_word') return 340;
  if (speakMode === 'digits') return 320;
  return 0;
}

/**
 * Formats a value into one seamless natural spoken script so Gemini TTS reads
 * letters/digits/words in a single warm human take with organic pacing instead
 * of stitching separate choppy clips together.
 */
export function buildNaturalSpeechScript(
  rawValue: string,
  wordsMode: EarpieceWordsMode,
  numbersMode: EarpieceNumbersMode,
  pauseMs = 380
): string {
  const chunks = buildEarpieceSplitChunks(rawValue, wordsMode, numbersMode);
  if (chunks.length === 0) return '';
  if (chunks.length === 1) {
    const only = chunks[0];
    return `${only}.`;
  }
  const sep = pauseMs >= 620 ? ' ... ... ' : pauseMs >= 320 ? ' ... ' : ', ';
  return `${chunks.join(sep)}.`;
}

export function playEarpieceLeadChime(
  audioCtx: AudioContext | null,
  volume: number
): AudioContext | null {
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = audioCtx || new AC();
    if (ctx.state === 'suspended') void ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.02, volume * 0.08), ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
    return ctx;
  } catch {
    return audioCtx;
  }
}

export function startEarpieceKeepAlive(audioCtx: AudioContext | null): {
  ctx: AudioContext | null;
  osc: OscillatorNode | null;
} {
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = audioCtx || new AC();
    if (ctx.state === 'suspended') void ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 30;
    gain.gain.value = 0.00001; // effectively silent, keeps Bluetooth/wired route awake
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    return { ctx, osc };
  } catch {
    return { ctx: audioCtx, osc: null };
  }
}

// Client-side objectURL cache so repeated words/letters/numbers replay instantly with ZERO latency
const clientTtsBlobCache = new Map<string, string>();
const clientTtsInFlight = new Map<string, Promise<HumanTtsFetchResult>>();
const CLIENT_TTS_CACHE_MAX = 160;

export async function fetchHumanTtsWithStatus(
  text: string,
  lang: EarpieceLanguage,
  options?: HumanTtsFetchOptions
): Promise<HumanTtsFetchResult> {
  const clean = text.trim();
  if (!clean) return { url: null };
  const voice = options?.voice || 'Kore';
  const style = options?.style || 'calm_whisper';
  const key = `${lang}::${voice}::${style}::${clean.toLowerCase()}`;

  const cached = clientTtsBlobCache.get(key);
  if (cached) return { url: cached };

  const pending = clientTtsInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<HumanTtsFetchResult> => {
    try {
      const url =
        `/api/air/tts?text=${encodeURIComponent(clean)}` +
        `&lang=${encodeURIComponent(lang)}` +
        `&voice=${encodeURIComponent(voice)}` +
        `&style=${encodeURIComponent(style)}`;
      const res = await fetch(url);
      if (!res.ok) {
        let msg = `Voice error (${res.status})`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) msg = data.error;
        } catch {
          // ignore non-JSON error
        }
        return { url: null, error: msg };
      }
      const blob = await res.blob();
      if (blob.size < 128) {
        return { url: null, error: 'Received empty voice clip.' };
      }
      const objUrl = URL.createObjectURL(blob);
      if (clientTtsBlobCache.size >= CLIENT_TTS_CACHE_MAX) {
        const oldest = clientTtsBlobCache.keys().next().value;
        if (oldest) {
          const oldUrl = clientTtsBlobCache.get(oldest);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          clientTtsBlobCache.delete(oldest);
        }
      }
      clientTtsBlobCache.set(key, objUrl);
      return { url: objUrl };
    } catch {
      return { url: null, error: 'Network error while generating human voice.' };
    }
  })();

  clientTtsInFlight.set(key, task);
  try {
    return await task;
  } finally {
    clientTtsInFlight.delete(key);
  }
}

export async function fetchHumanTtsUrl(
  text: string,
  lang: EarpieceLanguage,
  options?: HumanTtsFetchOptions
): Promise<string | null> {
  const res = await fetchHumanTtsWithStatus(text, lang, options);
  return res.url;
}

const TINY_SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

/**
 * Unlocks HTML5 audio playback inside a user gesture so subsequent Bluetooth/wired/earbud
 * WAV whispers never get blocked by mobile browser autoplay policies.
 */
export function primeHumanAudioElement(existing: HTMLAudioElement | null): HTMLAudioElement {
  const audio = existing || new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', 'true');
  if (!audio.dataset.unlocked) {
    audio.dataset.unlocked = '1';
    try {
      const prevSrc = audio.getAttribute('src');
      if (!prevSrc) {
        audio.src = TINY_SILENT_WAV;
        audio.volume = 0.01;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            audio.pause();
            audio.currentTime = 0;
          }).catch(() => {
            delete audio.dataset.unlocked;
          });
        }
      }
    } catch {
      delete audio.dataset.unlocked;
    }
  }
  return audio;
}

export function playHumanAudioClip(
  audio: HTMLAudioElement,
  src: string,
  rate: number,
  volume: number
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      resolve(ok);
    };

    try {
      audio.pause();
      audio.src = src;
      audio.volume = Math.max(0.05, Math.min(1, volume));
      // Keep natural 1.0x rate near default so mobile Bluetooth stacks never add robotic phase warp
      const safeRate = Math.abs(rate - 1.0) <= 0.08 ? 1.0 : Math.max(0.75, Math.min(1.3, rate));
      audio.playbackRate = safeRate;
      const pitchAudio = audio as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      if ('preservesPitch' in pitchAudio) pitchAudio.preservesPitch = true;
      if ('webkitPreservesPitch' in pitchAudio) pitchAudio.webkitPreservesPitch = true;

      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => done(false));
      }
    } catch {
      done(false);
    }
  });
}

/**
 * Warm up a natural readiness cue so the first reveal plays instantaneously.
 */
export function prefetchCommonHumanDigits(
  lang: EarpieceLanguage,
  options?: HumanTtsFetchOptions
): void {
  void fetchHumanTtsUrl('Ready.', lang, options);
}
