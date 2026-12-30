import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

export type DoodleVisionKind = 'number' | 'text' | 'drawing' | 'mixed';

export interface DoodleVisionResult {
  ok: boolean;
  exactValue: string;
  spokenText: string;
  kind: DoodleVisionKind;
  color: string;
  provider: 'gemini' | 'openrouter' | 'none';
  error?: string;
}

interface CacheEntry {
  result: DoodleVisionResult;
  at: number;
}

const MAX_CACHE = 80;
const visionCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<DoodleVisionResult>>();
let geminiCooldownUntil = 0;

function getGeminiClient(): GoogleGenAI | null {
  if (Date.now() < geminiCooldownUntil) return null;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getOpenRouterKey(): string | null {
  const raw = process.env.OPENROUTER_API_KEY?.trim();
  if (!raw || raw === 'MY_OPENROUTER_API_KEY') return null;
  return raw;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

function sanitizeShort(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeKind(raw: unknown): DoodleVisionKind {
  const v = String(raw || '').toLowerCase();
  if (v === 'number' || v === 'text' || v === 'drawing' || v === 'mixed') return v;
  return 'drawing';
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through to brace extraction
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1)) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

const SYSTEM_INSTRUCTION =
  'You are an ultra-accurate handwriting, digit, word, shape, and doodle recognition engine for a live mentalism stage app. ' +
  'Look closely at the white canvas image (ink may be red, blue, black, or any color, drawn with a finger on a phone screen). ' +
  'Identify EXACTLY what the spectator wrote, typed, or drew.\n' +
  'Rules:\n' +
  '1. If it shows handwritten or typed WORDS, NAMES, or LETTERS (lowercase or uppercase, English or Hindi/Devanagari — e.g. "men", "MANISH", "love", "cat", "A", "दिल्ली"), ' +
  'read every letter carefully and output the EXACT word/name verbatim.\n' +
  '2. If it shows handwritten or typed NUMBERS, DIGITS, DATES, PINs, or MATH (e.g. "786", "4582", "14/08", "25"), ' +
  'output the EXACT digits/value verbatim.\n' +
  '3. If it shows a DRAWING, SKETCH, OBJECT, ANIMAL, PERSON, FACE, SHAPE, SYMBOL, or LOGO ' +
  '(e.g. "Heart", "Car", "Bicycle", "House", "Tree", "Star", "Sun", "Fish", "Cat", "Dog", "Flower", "Smiley Face", "Umbrella", "Eye", "Clock", "Crown", "Moon", "Arrow", "Key", "Apple", "Triangle", "Circle", "Square", "Diamond", "Stickman"), ' +
  'output the shortest exact common name (1 to 3 words).\n' +
  '4. If both a drawing AND text/number appear, combine them briefly (e.g. "Heart 786" or "Star men").\n' +
  '5. Identify the primary ink color separately in the "color" field (e.g. "Red", "Blue", "Black", "Green"). ' +
  'NEVER include the color name inside "exactValue" unless the word itself is literally a color name written on canvas.\n' +
  '6. NEVER output vague placeholders like "Writing", "Number", "Writing / Number", "Text", "Drawing", "Sketch", or "Red color number". Always read the actual letters, digits, or object shown.\n' +
  '7. If the canvas is completely blank, set exactValue to "".\n' +
  '8. Return ONLY valid JSON with keys: exactValue, kind ("number" | "text" | "drawing" | "mixed"), color.';

function buildPrompt(writtenTextHint: string): string {
  const hint = writtenTextHint.trim();
  if (hint) {
    return (
      `Read the canvas image carefully. Note: the spectator also typed "${hint}". ` +
      'If there is a drawing alongside the typed text, include both clearly in exactValue. Otherwise return the exact typed text.'
    );
  }
  return 'Read EXACTLY what is handwritten, typed, or drawn on this white canvas image. Return JSON only.';
}

async function recognizeWithGemini(
  mimeType: string,
  base64: string,
  writtenTextHint: string
): Promise<DoodleVisionResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      exactValue: '',
      spokenText: '',
      kind: 'drawing',
      color: '',
      provider: 'none',
      error: 'GEMINI_API_KEY not configured',
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64,
        },
        {
          type: 'text',
          text: buildPrompt(writtenTextHint),
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            exactValue: {
              type: 'string',
              description: 'Exact number, word, name, or 1-3 word drawing name seen on the canvas.',
            },
            kind: {
              type: 'string',
              enum: ['number', 'text', 'drawing', 'mixed'],
            },
            color: {
              type: 'string',
              description: 'Primary ink color name such as Red, Blue, Black, Green.',
            },
          },
          required: ['exactValue', 'kind', 'color'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '';
    const parsed = extractJsonObject(raw);
    let exactValue = sanitizeShort(parsed?.exactValue ?? raw, 80);
    // Reject generic placeholder responses so the earpiece never says "writing / number"
    if (/^(writing\s*\/\s*number|writing|number|text|drawing|sketch|doodle|unknown)$/i.test(exactValue)) {
      exactValue = '';
    }
    const kind = normalizeKind(parsed?.kind);
    const color = sanitizeShort(parsed?.color, 24) || 'Black';

    if (!exactValue) {
      return {
        ok: false,
        exactValue: '',
        spokenText: '',
        kind,
        color,
        provider: 'gemini',
        error: 'Canvas appeared blank or unreadable',
      };
    }

    return {
      ok: true,
      exactValue,
      spokenText: exactValue,
      kind,
      color,
      provider: 'gemini',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/429|RESOURCE_EXHAUSTED|quota|rate[- ]limit/i.test(msg)) {
      geminiCooldownUntil = Date.now() + 20_000;
    }
    return {
      ok: false,
      exactValue: '',
      spokenText: '',
      kind: 'drawing',
      color: '',
      provider: 'gemini',
      error: msg.slice(0, 140) || 'Gemini recognition failed',
    };
  }
}

async function recognizeWithOpenRouter(
  dataUrl: string,
  writtenTextHint: string
): Promise<DoodleVisionResult> {
  const apiKey = getOpenRouterKey();
  if (!apiKey) {
    return {
      ok: false,
      exactValue: '',
      spokenText: '',
      kind: 'drawing',
      color: '',
      provider: 'none',
      error: 'No AI vision key configured',
    };
  }

  const model = process.env.OPENROUTER_MODEL?.trim() || 'google/gemini-2.0-flash-001';
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.PUBLIC_APP_URL?.trim() || 'https://m01.in',
        'X-Title': 'Voice Doodle Recognition',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 120,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_INSTRUCTION },
          {
            role: 'user',
            content: [
              { type: 'text', text: buildPrompt(writtenTextHint) },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      return {
        ok: false,
        exactValue: '',
        spokenText: '',
        kind: 'drawing',
        color: '',
        provider: 'openrouter',
        error: `Vision service returned ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data?.choices?.[0]?.message?.content?.trim() || '';
    const parsed = extractJsonObject(raw);
    const exactValue = sanitizeShort(parsed?.exactValue ?? raw, 80);
    const kind = normalizeKind(parsed?.kind);
    const color = sanitizeShort(parsed?.color, 24) || 'Black';

    if (!exactValue) {
      return {
        ok: false,
        exactValue: '',
        spokenText: '',
        kind,
        color,
        provider: 'openrouter',
        error: 'Canvas appeared blank or unreadable',
      };
    }

    return {
      ok: true,
      exactValue,
      spokenText: exactValue,
      kind,
      color,
      provider: 'openrouter',
    };
  } catch (err) {
    return {
      ok: false,
      exactValue: '',
      spokenText: '',
      kind: 'drawing',
      color: '',
      provider: 'openrouter',
      error: err instanceof Error ? err.message.slice(0, 140) : 'Vision request failed',
    };
  }
}

/**
 * Recognizes handwritten words, numbers, typed text, and drawings from a canvas data URL
 * using server-side Gemini Vision (`gemini-helium`) with optional OpenRouter fallback.
 */
export async function recognizeDoodleImage(
  imageDataUrl: string,
  writtenTextHint = '',
  bypassCache = false
): Promise<DoodleVisionResult> {
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) {
    return {
      ok: false,
      exactValue: '',
      spokenText: '',
      kind: 'drawing',
      color: '',
      provider: 'none',
      error: 'Invalid canvas image format',
    };
  }

  const hash = crypto
    .createHash('sha256')
    .update(parsed.base64)
    .update('::')
    .update(writtenTextHint.trim())
    .digest('hex')
    .slice(0, 24);

  if (!bypassCache) {
    const cached = visionCache.get(hash);
    if (cached && cached.result.ok) {
      return cached.result;
    }
    const existing = inFlight.get(hash);
    if (existing) {
      return existing;
    }
  }

  const task = (async (): Promise<DoodleVisionResult> => {
    let result = await recognizeWithGemini(parsed.mimeType, parsed.base64, writtenTextHint);
    if (!result.ok && getOpenRouterKey()) {
      const fallback = await recognizeWithOpenRouter(imageDataUrl, writtenTextHint);
      if (fallback.ok || result.provider === 'none') {
        result = fallback;
      }
    }

    if (result.ok) {
      if (visionCache.size >= MAX_CACHE) {
        const oldest = visionCache.keys().next().value;
        if (oldest) visionCache.delete(oldest);
      }
      visionCache.set(hash, { result, at: Date.now() });
    }
    return result;
  })();

  inFlight.set(hash, task);
  try {
    return await task;
  } finally {
    inFlight.delete(hash);
  }
}
