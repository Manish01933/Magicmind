import { GoogleGenAI } from '@google/genai';

export type HumanTtsVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
export type HumanTtsLanguage = 'en-IN' | 'hi-IN' | 'en-US';
export type HumanTtsStyle = 'calm_whisper' | 'natural_friend' | 'clear_studio';

export const HUMAN_TTS_VOICES: ReadonlyArray<HumanTtsVoice> = [
  'Kore',
  'Zephyr',
  'Puck',
  'Charon',
  'Fenrir',
];

export const HUMAN_TTS_STYLES: ReadonlyArray<HumanTtsStyle> = [
  'calm_whisper',
  'natural_friend',
  'clear_studio',
];

const STYLE_PROMPTS: Record<HumanTtsStyle, string> = {
  calm_whisper:
    'Speak like a real person talking very softly and privately right beside a close friend—low, calm, intimate, warm, and completely natural with crisp consonants so every word is easy to hear in an earbud. Do not force harsh breathy hiss or robotic flatness.',
  natural_friend:
    'Speak like an ordinary real human quietly telling a friend an answer in person. Warm, relaxed, everyday conversational tone with natural chest resonance, gentle inflection, and clear pacing at commas or dots. Sound completely authentic, never like a narrator, AI, or announcer.',
  clear_studio:
    'Speak with warm, lifelike, relaxed human clarity and smooth conversational intonation. Pause naturally where dots or commas appear. Sound genuinely human and calm, never stiff or robotic.',
};

const LANG_LABEL: Record<HumanTtsLanguage, string> = {
  'en-IN': 'en-IN',
  'hi-IN': 'hi-IN',
  'en-US': 'en-US',
};

const MAX_CACHE_ENTRIES = 180;
const wavCache = new Map<string, Buffer>();
const inFlight = new Map<string, Promise<HumanTtsResult>>();

let audioAiClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAudioAi(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!audioAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    // Gemini 3.8 TTS requires v1beta (SDK 3.x defaults to v1).
    audioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return audioAiClient;
}

export function normalizeHumanVoice(raw: unknown): HumanTtsVoice {
  const v = String(raw || '').trim();
  if ((HUMAN_TTS_VOICES as readonly string[]).includes(v)) {
    return v as HumanTtsVoice;
  }
  return 'Kore';
}

export function normalizeHumanStyle(raw: unknown): HumanTtsStyle {
  const s = String(raw || '').trim();
  if ((HUMAN_TTS_STYLES as readonly string[]).includes(s)) {
    return s as HumanTtsStyle;
  }
  return 'calm_whisper';
}

export function normalizeHumanLanguage(raw: unknown): HumanTtsLanguage {
  const l = String(raw || '').trim();
  if (l === 'hi-IN' || l === 'en-US' || l === 'en-IN') return l;
  return 'en-IN';
}

export type HumanTtsResult =
  | { ok: true; wav: Buffer; mimeType: 'audio/wav'; cached: boolean }
  | { ok: false; status: number; code: string; error: string };

function classifyError(err: unknown): { status: number; code: string; error: string } {
  const rawMsg = err instanceof Error ? err.message : String(err || 'TTS generation failed');
  const lower = rawMsg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      error: 'Gemini API key issue. Please check your key in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMIT',
      error: 'Voice API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      code: 'MODEL_NOT_FOUND',
      error: 'Natural voice model unavailable right now.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    error: rawMsg.slice(0, 180) || 'Natural voice generation failed.',
  };
}

async function callGeminiTts(params: {
  ai: GoogleGenAI;
  text: string;
  lang: HumanTtsLanguage;
  voice: HumanTtsVoice;
  style: HumanTtsStyle;
}): Promise<Buffer> {
  const styleInstruction = STYLE_PROMPTS[params.style];
  const hasDevanagari = /[\u0900-\u097F]/.test(params.text);
  const effectiveLang: HumanTtsLanguage = hasDevanagari ? 'hi-IN' : params.lang;
  const langAccentHint =
    effectiveLang === 'hi-IN'
      ? 'Use a genuine, warm, everyday Indian Hindi / Hinglish speaking voice.'
      : effectiveLang === 'en-IN'
        ? 'Use a genuine, warm, everyday Indian English speaking voice.'
        : 'Use a genuine, warm, relaxed conversational English speaking voice.';

  const interaction = await params.ai.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: params.text,
        annotations: [
          {
            type: 'speech_metadata',
            style: `${styleInstruction} ${langAccentHint}`,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: LANG_LABEL[effectiveLang],
          voice: params.voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Empty audio returned from Gemini TTS');
  }
  const wavBuffer = Buffer.from(audio.data, 'base64');
  if (wavBuffer.length < 128) {
    throw new Error('Invalid WAV audio returned from Gemini TTS');
  }
  return wavBuffer;
}

export async function synthesizeHumanSpeech(options: {
  text: string;
  lang?: unknown;
  voice?: unknown;
  style?: unknown;
}): Promise<HumanTtsResult> {
  const cleanText = String(options.text ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);

  if (!cleanText) {
    return { ok: false, status: 400, code: 'EMPTY_TEXT', error: 'Missing text to speak' };
  }

  const lang = normalizeHumanLanguage(options.lang);
  const voice = normalizeHumanVoice(options.voice);
  const style = normalizeHumanStyle(options.style);

  const cacheKey = `${lang}::${voice}::${style}::${cleanText.toLowerCase()}`;
  const cached = wavCache.get(cacheKey);
  if (cached) {
    return { ok: true, wav: cached, mimeType: 'audio/wav', cached: true };
  }

  const existing = inFlight.get(cacheKey);
  if (existing) return existing;

  const ai = getAudioAi();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      code: 'MISSING_KEY',
      error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
    };
  }

  const task = (async (): Promise<HumanTtsResult> => {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const wav = await callGeminiTts({ ai, text: cleanText, lang, voice, style });
        if (wavCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = wavCache.keys().next().value;
          if (oldest) wavCache.delete(oldest);
        }
        wavCache.set(cacheKey, wav);
        return { ok: true, wav, mimeType: 'audio/wav', cached: false };
      } catch (err) {
        lastErr = err;
        const info = classifyError(err);
        if (info.code === 'AUTH_ERROR' || info.code === 'RATE_LIMIT' || info.code === 'MODEL_NOT_FOUND') {
          return { ok: false, status: info.status, code: info.code, error: info.error };
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 320));
        }
      }
    }
    const info = classifyError(lastErr);
    return { ok: false, status: info.status, code: info.code, error: info.error };
  })();

  inFlight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlight.delete(cacheKey);
  }
}
