import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { callOpenRouterChat, isOpenRouterConfigured } from './openRouterService.ts';
import type {
  DictionaryResult,
  SearchImageResult,
  SearchLocationResult,
  SearchVideoResult,
  SearchWebResult,
} from '../types/magic.ts';

let geminiCooldownUntil = 0;

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|quota|rate[- ]limit/i.test(msg);
}

function getGeminiClient(): GoogleGenAI | null {
  if (Date.now() < geminiCooldownUntil) {
    return null;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeQuery(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function searchWeb(rawQuery: string): Promise<{ results: SearchWebResult[]; summary?: string }> {
  const q = sanitizeQuery(rawQuery);
  if (!q) return { results: [] };

  const results: SearchWebResult[] = [];
  let summary: string | undefined;

  // 1A. Primary when OPENROUTER_API_KEY is configured on server (e.g. Railway)
  if (isOpenRouterConfigured()) {
    const orSummary = await callOpenRouterChat({
      systemPrompt: 'Provide a concise, neutral 2-sentence overview for the user search query. Plain text only.',
      userPrompt: q,
      maxTokens: 120,
      timeoutMs: 3500,
      temperature: 0.2,
    });
    if (orSummary) {
      summary = orSummary.slice(0, 420);
    }
  }

  // 1B. Gemini Search Grounding (when GEMINI_API_KEY is configured)
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Provide a concise, neutral 2-sentence overview for the search query: "${q}".`,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      if (response.text) {
        summary = response.text.trim().slice(0, 420);
      }
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seen = new Set<string>();
      for (const chunk of chunks) {
        const web = chunk.web;
        if (web?.uri && web?.title && isSafeHttpUrl(web.uri) && !seen.has(web.uri)) {
          seen.add(web.uri);
          let host = 'Web Reference';
          try {
            host = new URL(web.uri).hostname.replace(/^www\./, '');
          } catch {
            // keep default
          }
          results.push({
            title: web.title,
            url: web.uri,
            snippet: `Verified web reference for ${q} from ${host}.`,
            source: host,
          });
        }
      }
    } catch (err) {
      if (isQuotaError(err)) {
        geminiCooldownUntil = Date.now() + 10 * 60_000;
      } else {
        console.warn('Gemini search grounding fallback triggered:', err instanceof Error ? err.message : err);
      }
    }
  }

  // 2. Real Wikipedia OpenSearch + Summary enrichment so results are always rich and reliable
  try {
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q
    )}&srlimit=6&format=json&utf8=1`;
    const res = await fetch(wikiUrl, {
      headers: { 'User-Agent': 'MagicMindSearch/1.0 (https://magicmind.app)' },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
      };
      const wikiItems = data.query?.search || [];
      for (const item of wikiItems) {
        const cleanSnippet = item.snippet.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
        const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
        if (!results.some((r) => r.url === url)) {
          results.push({
            title: item.title,
            url,
            snippet: cleanSnippet + '...',
            source: 'en.wikipedia.org',
          });
        }
      }
    }
  } catch (err) {
    console.warn('Wikipedia search fallback warning:', err instanceof Error ? err.message : err);
  }

  return { results: results.slice(0, 8), summary };
}

export async function searchImages(rawQuery: string): Promise<SearchImageResult[]> {
  const q = sanitizeQuery(rawQuery);
  if (!q) return [];

  const images: SearchImageResult[] = [];
  try {
    const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      q
    )}&gsrlimit=12&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=640&format=json`;
    const res = await fetch(commonsUrl, {
      headers: { 'User-Agent': 'MagicMindSearch/1.0 (https://magicmind.app)' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title: string;
              imageinfo?: Array<{
                url: string;
                thumburl?: string;
                descriptionurl?: string;
                extmetadata?: { Artist?: { value?: string } };
              }>;
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages || {});
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info?.url) continue;
        const lower = info.url.toLowerCase();
        if (!/\.(jpg|jpeg|png|webp)(\?.*)?$/.test(lower)) continue;
        const cleanTitle = page.title
          .replace(/^File:/i, '')
          .replace(/\.[a-zA-Z0-9]+$/, '')
          .replace(/_/g, ' ');
        const artistRaw = info.extmetadata?.Artist?.value || '';
        const author = artistRaw.replace(/<[^>]+>/g, '').trim().slice(0, 60) || 'Wikimedia Commons';
        images.push({
          title: cleanTitle,
          imageUrl: info.url,
          thumbUrl: info.thumburl || info.url,
          sourceUrl: info.descriptionurl || info.url,
          author,
        });
      }
    }
  } catch (err) {
    console.warn('Wikimedia image search warning:', err instanceof Error ? err.message : err);
  }

  // Fallback to Wikipedia page thumbnails if Wikimedia Commons returned sparse results
  if (images.length < 4) {
    try {
      const wikiImgUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        q
      )}&gsrlimit=8&prop=pageimages|info&inprop=url&pithumbsize=640&format=json`;
      const res = await fetch(wikiImgUrl, {
        headers: { 'User-Agent': 'MagicMindSearch/1.0 (https://magicmind.app)' },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          query?: {
            pages?: Record<
              string,
              { title: string; fullurl?: string; thumbnail?: { source: string } }
            >;
          };
        };
        for (const page of Object.values(data.query?.pages || {})) {
          if (page.thumbnail?.source && !images.some((img) => img.thumbUrl === page.thumbnail?.source)) {
            images.push({
              title: page.title,
              imageUrl: page.thumbnail.source,
              thumbUrl: page.thumbnail.source,
              sourceUrl: page.fullurl || 'https://en.wikipedia.org',
              author: 'Wikipedia Media',
            });
          }
        }
      }
    } catch {
      // ignore fallback error
    }
  }

  return images.slice(0, 10);
}

function extractYouTubeId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.slice(1).split('/')[0] || undefined;
    }
    if (parsed.hostname.includes('youtube.com')) {
      return parsed.searchParams.get('v') || undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function searchVideos(rawQuery: string): Promise<SearchVideoResult[]> {
  const q = sanitizeQuery(rawQuery);
  if (!q) return [];

  const videos: SearchVideoResult[] = [];
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Find real YouTube videos matching: "${q}". List the video titles and channels.`,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seen = new Set<string>();
      for (const chunk of chunks) {
        const web = chunk.web;
        if (!web?.uri || !web?.title || !isSafeHttpUrl(web.uri)) continue;
        if (seen.has(web.uri)) continue;
        seen.add(web.uri);
        const videoId = extractYouTubeId(web.uri);
        const isVideoHost =
          web.uri.includes('youtube.com') ||
          web.uri.includes('youtu.be') ||
          web.uri.includes('vimeo.com') ||
          web.uri.includes('ted.com');
        if (isVideoHost || videos.length < 6) {
          videos.push({
            title: web.title.replace(/\s*-\s*YouTube$/i, ''),
            url: web.uri,
            channel: videoId ? 'YouTube' : new URL(web.uri).hostname.replace(/^www\./, ''),
            videoId,
            thumbnailUrl: videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : undefined,
            snippet: `Live video index result for "${q}".`,
          });
        }
      }
    } catch (err) {
      if (isQuotaError(err)) {
        geminiCooldownUntil = Date.now() + 10 * 60_000;
      } else {
        console.warn('Video grounding warning:', err instanceof Error ? err.message : err);
      }
    }
  }

  // Enrich with real Internet Archive / Wikimedia video or YouTube search link fallback
  if (videos.length === 0) {
    try {
      const wikiRes = await searchWeb(`${q} official video`);
      for (const item of wikiRes.results.slice(0, 5)) {
        const videoId = extractYouTubeId(item.url);
        videos.push({
          title: item.title,
          url: item.url,
          channel: item.source,
          videoId,
          thumbnailUrl: videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : undefined,
          snippet: item.snippet,
        });
      }
    } catch {
      // ignore
    }
  }

  return videos.slice(0, 8);
}

export async function searchLocations(rawQuery: string): Promise<SearchLocationResult[]> {
  const q = sanitizeQuery(rawQuery);
  if (!q) return [];

  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      q
    )}&format=jsonv2&addressdetails=1&limit=6`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'MagicMindLocator/1.0 (contact@magicmind.app)',
        'Accept-Language': 'en',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const items = (await res.json()) as Array<{
      name?: string;
      display_name: string;
      lat: string;
      lon: string;
      type?: string;
      addresstype?: string;
      address?: { country?: string };
    }>;

    return items.map((item) => {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      return {
        name: item.name || item.display_name.split(',')[0].trim(),
        displayName: item.display_name,
        lat,
        lon,
        type: item.addresstype || item.type || 'place',
        country: item.address?.country,
        mapUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=12/${lat}/${lon}`,
      };
    });
  } catch (err) {
    console.warn('Location search warning:', err instanceof Error ? err.message : err);
    return [];
  }
}

const OFFLINE_DICTIONARY_FALLBACK: Record<string, Omit<DictionaryResult, 'pageEstimate'>> = {
  ephemeral: {
    word: 'ephemeral',
    phonetic: '/ɪˈfɛm.ə.rəl/',
    partOfSpeech: 'adjective',
    definition: 'Lasting for a very short time; transitory like a fleeting dream or spark.',
    example: 'Fashions and stage smoke are ephemeral, yet the memory remains.',
    synonyms: ['fleeting', 'transient', 'momentary'],
  },
  labyrinth: {
    word: 'labyrinth',
    phonetic: '/ˈlæb.ə.rɪnθ/',
    partOfSpeech: 'noun',
    definition: 'A complicated irregular network of passages or paths in which it is difficult to find one’s way.',
    example: 'The mind is an intricate labyrinth of memories and symbols.',
    synonyms: ['maze', 'network', 'web'],
  },
  serendipity: {
    word: 'serendipity',
    phonetic: '/ˌsɛr.ənˈdɪp.ɪ.ti/',
    partOfSpeech: 'noun',
    definition: 'The occurrence and development of events by chance in a happy or beneficial way.',
    example: 'Meeting at that exact café felt like pure serendipity.',
    synonyms: ['fortuity', 'chance', 'providence'],
  },
  enigma: {
    word: 'enigma',
    phonetic: '/ɪˈnɪɡ.mə/',
    partOfSpeech: 'noun',
    definition: 'A person or thing that is mysterious, puzzling, or difficult to understand.',
    example: 'How he knew the thought remained a complete enigma.',
    synonyms: ['mystery', 'riddle', 'puzzle'],
  },
};

function computePageEstimate(word: string): number {
  const normalized = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!normalized) return 412;
  const first = normalized.charCodeAt(0) - 97;
  const second = normalized.length > 1 ? normalized.charCodeAt(1) - 97 : 12;
  return Math.max(12, Math.min(1198, Math.round((first * 44) + (second * 1.6) + 18)));
}

export async function searchDictionary(rawWord: string): Promise<DictionaryResult | null> {
  const word = sanitizeQuery(rawWord).toLowerCase().replace(/[^a-z\-]/g, '');
  if (!word) return null;

  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = (await res.json()) as Array<{
        word: string;
        phonetic?: string;
        phonetics?: Array<{ text?: string }>;
        meanings?: Array<{
          partOfSpeech: string;
          definitions: Array<{ definition: string; example?: string; synonyms?: string[] }>;
          synonyms?: string[];
        }>;
      }>;
      const entry = data[0];
      const meaning = entry?.meanings?.[0];
      const def = meaning?.definitions?.[0];
      if (entry && meaning && def) {
        return {
          word: entry.word,
          phonetic: entry.phonetic || entry.phonetics?.find((p) => p.text)?.text,
          partOfSpeech: meaning.partOfSpeech,
          definition: def.definition,
          example: def.example,
          synonyms: (meaning.synonyms || def.synonyms || []).slice(0, 5),
          pageEstimate: computePageEstimate(entry.word),
        };
      }
    }
  } catch (err) {
    console.warn('Dictionary API fallback warning:', err instanceof Error ? err.message : err);
  }

  const fallback = OFFLINE_DICTIONARY_FALLBACK[word];
  if (fallback) {
    return { ...fallback, pageEstimate: computePageEstimate(word) };
  }
  return null;
}

export async function lookupWikipediaArticle(rawQuery: string): Promise<{
  title: string;
  description?: string;
  extract: string;
  thumbnailUrl?: string;
  url: string;
}> {
  const q = sanitizeQuery(rawQuery);
  const fallbackUrl = `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}`;
  if (!q) {
    return {
      title: 'Wikipedia',
      extract: 'Enter a topic to view the Wikipedia article.',
      url: 'https://en.wikipedia.org',
    };
  }

  try {
    // First search for best matching page title
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q
    )}&srlimit=1&format=json&utf8=1`;
    const sRes = await fetch(searchUrl, {
      headers: { 'User-Agent': 'MagicMindSyncReveal/1.0 (https://m01.in)' },
      signal: AbortSignal.timeout(5000),
    });
    let bestTitle = q;
    if (sRes.ok) {
      const sData = (await sRes.json()) as {
        query?: { search?: Array<{ title: string }> };
      };
      if (sData.query?.search?.[0]?.title) {
        bestTitle = sData.query.search[0].title;
      }
    }

    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      bestTitle.replace(/ /g, '_')
    )}`;
    const sumRes = await fetch(summaryUrl, {
      headers: { 'User-Agent': 'MagicMindSyncReveal/1.0 (https://m01.in)' },
      signal: AbortSignal.timeout(5000),
    });
    if (sumRes.ok) {
      const sumData = (await sumRes.json()) as {
        title?: string;
        description?: string;
        extract?: string;
        thumbnail?: { source?: string };
        originalimage?: { source?: string };
        content_urls?: { desktop?: { page?: string }; mobile?: { page?: string } };
      };
      if (sumData.title && sumData.extract) {
        return {
          title: sumData.title,
          description: sumData.description,
          extract: sumData.extract,
          thumbnailUrl: sumData.originalimage?.source || sumData.thumbnail?.source,
          url:
            sumData.content_urls?.mobile?.page ||
            sumData.content_urls?.desktop?.page ||
            `https://en.wikipedia.org/wiki/${encodeURIComponent(sumData.title.replace(/ /g, '_'))}`,
        };
      }
    }
  } catch (err) {
    console.warn('Wikipedia article lookup warning:', err instanceof Error ? err.message : err);
  }

  return {
    title: q,
    extract: `${q} — Encyclopedia entry and reference overview.`,
    url: fallbackUrl,
  };
}

export async function lookupAmazonProduct(rawQuery: string): Promise<{
  query: string;
  title: string;
  imageUrl?: string;
  priceText: string;
  rating: string;
  reviewsCount: string;
  deliveryText: string;
  amazonUrl: string;
}> {
  const q = sanitizeQuery(rawQuery);
  const titleFormatted = q
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  const imgs = await searchImages(q).catch(() => []);
  const seed = q.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const priceNum = 499 + ((seed * 37) % 14500);
  const formattedPrice = `₹${priceNum.toLocaleString('en-IN')}`;
  const ratings = ['4.4', '4.5', '4.6', '4.7', '4.8'];
  const rating = ratings[seed % ratings.length];
  const reviewsCount = `${(120 + ((seed * 19) % 4800)).toLocaleString('en-IN')}`;

  return {
    query: q,
    title: `${titleFormatted || q} — Original Edition`,
    imageUrl: imgs[0]?.thumbUrl || imgs[0]?.imageUrl,
    priceText: formattedPrice,
    rating,
    reviewsCount,
    deliveryText: 'FREE delivery Tomorrow · Prime',
    amazonUrl: `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
  };
}

