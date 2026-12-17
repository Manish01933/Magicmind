import type { SyncRevealTargetMode } from './syncRevealHub.ts';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_OPENROUTER_MODEL = 'google/gemini-2.0-flash-001';

export interface AiProviderStatus {
  provider: 'openrouter' | 'gemini' | 'none';
  openrouterConfigured: boolean;
  geminiConfigured: boolean;
  model: string | null;
}

function getOpenRouterKey(): string | null {
  const raw = process.env.OPENROUTER_API_KEY?.trim();
  if (!raw || raw === 'MY_OPENROUTER_API_KEY') {
    return null;
  }
  return raw;
}

export function getOpenRouterModel(): string {
  const custom = process.env.OPENROUTER_MODEL?.trim();
  if (custom && /^[a-zA-Z0-9._:/-]{3,100}$/.test(custom)) {
    return custom;
  }
  return DEFAULT_OPENROUTER_MODEL;
}

export function isOpenRouterConfigured(): boolean {
  return getOpenRouterKey() !== null;
}

export function isGeminiConfigured(): boolean {
  const raw = process.env.GEMINI_API_KEY?.trim();
  return Boolean(raw && raw !== 'MY_GEMINI_API_KEY');
}

export function getAiProviderStatus(): AiProviderStatus {
  const openrouterConfigured = isOpenRouterConfigured();
  const geminiConfigured = isGeminiConfigured();

  if (openrouterConfigured) {
    return {
      provider: 'openrouter',
      openrouterConfigured: true,
      geminiConfigured,
      model: getOpenRouterModel(),
    };
  }
  if (geminiConfigured) {
    return {
      provider: 'gemini',
      openrouterConfigured: false,
      geminiConfigured: true,
      model: 'gemini-4-hydrogen',
    };
  }
  return {
    provider: 'none',
    openrouterConfigured: false,
    geminiConfigured: false,
    model: null,
  };
}

export async function callOpenRouterChat(params: {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  timeoutMs?: number;
  temperature?: number;
}): Promise<string | null> {
  const apiKey = getOpenRouterKey();
  if (!apiKey) return null;

  const model = getOpenRouterModel();
  const rawReferer = process.env.PUBLIC_APP_URL?.trim() || '';
  const referer =
    rawReferer && !/19cart\.shop/i.test(rawReferer) ? rawReferer : 'https://m01.in';

  try {
    const res = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': referer,
        'X-Title': 'SyncReveal',
      },
      body: JSON.stringify({
        model,
        temperature: params.temperature ?? 0.1,
        max_tokens: params.maxTokens ?? 120,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(params.timeoutMs ?? 3000),
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;
    return content.trim();
  } catch {
    return null;
  }
}

/**
 * Cleans hasty spectator typos or Hinglish phrases into a sharp real-world search query
 * before SyncReveal redirects the spectator's phone to Google Images, Amazon, or Wikipedia.
 * Never returns URLs — only a sanitized plain search string used inside allowlisted URL builders.
 */
export async function smartNormalizePredictionQuery(
  rawQuery: string,
  mode: SyncRevealTargetMode
): Promise<{ query: string; corrected: boolean }> {
  const clean = rawQuery.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
  if (!clean || !isOpenRouterConfigured()) {
    return { query: clean, corrected: false };
  }

  // Numbers / dates / short numeric codes should stay exact as typed
  if (mode === 'number' || /^[0-9\s.,:/+-]{1,24}$/.test(clean)) {
    return { query: clean, corrected: false };
  }

  const modeHintMap: Record<SyncRevealTargetMode, string> = {
    google: 'Google web search',
    google_images: 'Google Images search',
    imdb: 'IMDb movie, TV show, or actor search',
    amazon: 'Amazon shopping product search',
    amazon_product: 'Amazon shopping product search',
    youtube: 'YouTube video or song search',
    ebay: 'eBay marketplace item search',
    instagram: 'Instagram account or topic search',
    facebook: 'Facebook person or page search',
    twitter: 'Twitter/X topic or person search',
    wikipedia: 'Wikipedia article title',
    number: 'Google search',
  };
  const modeHint = modeHintMap[mode] || 'web search';

  const result = await callOpenRouterChat({
    systemPrompt:
      'You fix spelling mistakes and Hinglish words for a live search query. ' +
      'Return ONLY the corrected short search term (1 to 6 words), plain text, no quotes, no explanation, no URLs. ' +
      'If the input is already clean and spelled correctly, return it unchanged.',
    userPrompt: `Target: ${modeHint}\nInput: ${clean}`,
    maxTokens: 32,
    timeoutMs: 2200,
    temperature: 0,
  });

  if (!result) {
    return { query: clean, corrected: false };
  }

  // Strict sanitization: plain single-line text only, reject URLs or overly long output
  const candidate = result
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
    .slice(0, 100);

  if (!candidate || /https?:\/\//i.test(candidate) || candidate.length > clean.length + 35) {
    return { query: clean, corrected: false };
  }

  const corrected = candidate.toLowerCase() !== clean.toLowerCase();
  return { query: candidate, corrected };
}
