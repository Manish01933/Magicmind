export type EarpieceSpeakMode = 'word_by_word' | 'spell_letters' | 'digits' | 'natural';
export type EarpieceWordsMode = 'letter_by_letter' | 'word_by_word' | 'full_word';
export type EarpieceNumbersMode = 'digits' | 'natural';
export type EarpieceLanguage = 'en-IN' | 'hi-IN' | 'en-US';
export type EarpieceVoiceEngine = 'human_hd' | 'device';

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

// Client-side objectURL cache so letters A-Z and digits 0-9 replay instantaneously with ZERO latency
const clientTtsBlobCache = new Map<string, string>();
const CLIENT_TTS_CACHE_MAX = 160;

export async function fetchHumanTtsUrl(text: string, lang: EarpieceLanguage): Promise<string | null> {
  const key = `${lang}::${text.trim().toLowerCase()}`;
  const cached = clientTtsBlobCache.get(key);
  if (cached) return cached;

  try {
    const url = `/api/air/tts?text=${encodeURIComponent(text)}&lang=${encodeURIComponent(lang)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (blob.size < 256) return null;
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
    return objUrl;
  } catch {
    return null;
  }
}

/**
 * Unlocks HTML5 audio playback inside a user gesture so subsequent Bluetooth/wired/earbud
 * MP3 whispers never get blocked by mobile browser autoplay policies.
 */
export function primeHumanAudioElement(existing: HTMLAudioElement | null): HTMLAudioElement {
  const audio = existing || new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', 'true');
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
      audio.playbackRate = Math.max(0.7, Math.min(1.35, rate));
      // Keep natural human vocal pitch when slowing down or speeding up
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
 * Warm up common single digits in the background so calculator whispers hit instantly.
 */
export function prefetchCommonHumanDigits(lang: EarpieceLanguage): void {
  const items = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (const ch of items) {
    void fetchHumanTtsUrl(ch, lang);
  }
}
