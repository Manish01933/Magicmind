import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { isOpenRouterConfigured, smartNormalizePredictionQuery } from './openRouterService.ts';

export type SyncRevealTargetMode =
  | 'google'
  | 'google_images'
  | 'imdb'
  | 'amazon'
  | 'amazon_product'
  | 'youtube'
  | 'ebay'
  | 'instagram'
  | 'facebook'
  | 'twitter'
  | 'wikipedia'
  | 'number';

export type AmazonRegion = 'amazon.in' | 'amazon.com' | 'amazon.co.uk';
export type SpectatorLookMode = 'favorites' | 'chrome_google';
export type ResolvedBrowserTheme = 'safari' | 'android' | 'samsung' | 'xiaomi' | 'oneplus';
export type BrowserTheme = 'auto' | ResolvedBrowserTheme;
export const BROWSER_THEMES: readonly BrowserTheme[] = [
  'auto',
  'safari',
  'samsung',
  'xiaomi',
  'oneplus',
  'android',
] as const;

export function isValidBrowserTheme(val: unknown): val is BrowserTheme {
  return typeof val === 'string' && (BROWSER_THEMES as readonly string[]).includes(val);
}

export type NumberForceTiming = 'on_submit' | 'keystroke_mask';

export interface NumberForceConfig {
  enabled: boolean;
  targetNumber: string;
  forceTiming: NumberForceTiming;
  autoDisarm: boolean;
  singlePhoneForce: boolean;
}

export const VALID_SYNC_MODES: ReadonlySet<SyncRevealTargetMode> = new Set([
  'google',
  'google_images',
  'imdb',
  'amazon',
  'amazon_product',
  'youtube',
  'ebay',
  'instagram',
  'facebook',
  'twitter',
  'wikipedia',
  'number',
]);

export function isValidSyncMode(val: unknown): val is SyncRevealTargetMode {
  return typeof val === 'string' && VALID_SYNC_MODES.has(val as SyncRevealTargetMode);
}

export interface SyncTriggerRecord {
  id: string;
  mode: SyncRevealTargetMode;
  query: string;
  originalQuery?: string;
  targetUrl: string;
  resolvedTitle?: string;
  triggeredAt: number;
  deliveredCount: number;
}

export interface SyncHubPublicState {
  armed: boolean;
  aiSmartFix: boolean;
  mode: SyncRevealTargetMode;
  amazonRegion: AmazonRegion;
  spectatorLook: SpectatorLookMode;
  browserTheme: BrowserTheme;
  numberForce: NumberForceConfig;
  spectatorCount: number;
  routineLocked: boolean;
  lastTrigger: SyncTriggerRecord | null;
  history: SyncTriggerRecord[];
}

interface SpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
}

async function resolveWikipediaUrl(query: string): Promise<{ url: string; title?: string }> {
  const clean = query.trim();
  const fallback = `https://en.m.wikipedia.org/w/index.php?search=${encodeURIComponent(clean)}`;
  if (!clean) return { url: 'https://en.m.wikipedia.org' };

  try {
    const apiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
      clean
    )}&limit=1&namespace=0&format=json`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'FavoritesBrowserSync/1.0' },
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = (await res.json()) as [string, string[], string[], string[]];
      const title = data?.[1]?.[0];
      const desktopUrl = data?.[3]?.[0];
      if (title) {
        const mobileUrl = `https://en.m.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
        return { url: mobileUrl, title };
      }
      if (desktopUrl && desktopUrl.startsWith('https://')) {
        return { url: desktopUrl.replace('en.wikipedia.org', 'en.m.wikipedia.org'), title };
      }
    }
  } catch {
    // Fast fallback if Wikipedia API is slow
  }
  return { url: fallback, title: clean };
}

export async function buildRealDestinationUrl(
  mode: SyncRevealTargetMode,
  rawQuery: string,
  amazonRegion: AmazonRegion = 'amazon.in'
): Promise<{ targetUrl: string; resolvedTitle?: string }> {
  const query = rawQuery.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
  const enc = encodeURIComponent(query);

  switch (mode) {
    case 'google_images':
      return {
        targetUrl: `https://www.google.com/search?tbm=isch&udm=2&q=${enc}`,
        resolvedTitle: `${query} — Google Images`,
      };

    case 'imdb':
      return {
        targetUrl: `https://m.imdb.com/find/?q=${enc}`,
        resolvedTitle: `${query} — IMDb`,
      };

    case 'amazon':
    case 'amazon_product': {
      const host =
        amazonRegion === 'amazon.com' || amazonRegion === 'amazon.co.uk' ? amazonRegion : 'amazon.in';
      return {
        targetUrl: `https://www.${host}/s?k=${enc}`,
        resolvedTitle: `${query} — ${host}`,
      };
    }

    case 'youtube':
      return {
        targetUrl: `https://m.youtube.com/results?search_query=${enc}`,
        resolvedTitle: `${query} — YouTube`,
      };

    case 'ebay':
      return {
        targetUrl: `https://www.ebay.com/sch/i.html?_nkw=${enc}`,
        resolvedTitle: `${query} — eBay`,
      };

    case 'instagram': {
      const cleanHandle = query.replace(/^@/, '').trim();
      if (query.startsWith('@') && /^[a-zA-Z0-9._]{1,30}$/.test(cleanHandle)) {
        return {
          targetUrl: `https://www.instagram.com/${encodeURIComponent(cleanHandle)}/`,
          resolvedTitle: `@${cleanHandle} — Instagram`,
        };
      }
      return {
        targetUrl: `https://www.instagram.com/explore/search/keyword/?q=${enc}`,
        resolvedTitle: `${query} — Instagram`,
      };
    }

    case 'facebook':
      return {
        targetUrl: `https://m.facebook.com/search/top/?q=${enc}`,
        resolvedTitle: `${query} — Facebook`,
      };

    case 'twitter':
      return {
        targetUrl: `https://x.com/search?q=${enc}`,
        resolvedTitle: `${query} — X (Twitter)`,
      };

    case 'wikipedia': {
      const wiki = await resolveWikipediaUrl(query);
      return {
        targetUrl: wiki.url,
        resolvedTitle: wiki.title ? `${wiki.title} — Wikipedia` : `${query} — Wikipedia`,
      };
    }

    case 'google':
    case 'number':
    default:
      return {
        targetUrl: `https://www.google.com/search?q=${enc}`,
        resolvedTitle: `${query} — Google`,
      };
  }
}

export class SyncRevealHub {
  private armed = true;
  private aiSmartFix = true;
  private mode: SyncRevealTargetMode = 'google';
  private amazonRegion: AmazonRegion = 'amazon.in';
  private spectatorLook: SpectatorLookMode = 'favorites';
  private browserTheme: BrowserTheme = 'auto';
  private numberForce: NumberForceConfig = {
    enabled: false,
    targetNumber: '1408',
    forceTiming: 'on_submit',
    autoDisarm: true,
    singlePhoneForce: false,
  };
  private magicianSockets = new Set<WebSocket>();
  private spectators = new Map<WebSocket, SpectatorEntry>();
  private routineLocked = true;
  private lastTrigger: SyncTriggerRecord | null = null;
  private history: SyncTriggerRecord[] = [];

  getPublicState(): SyncHubPublicState {
    return {
      armed: this.armed,
      aiSmartFix: this.aiSmartFix,
      mode: this.mode,
      amazonRegion: this.amazonRegion,
      spectatorLook: this.spectatorLook,
      browserTheme: this.browserTheme,
      numberForce: { ...this.numberForce },
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      lastTrigger: this.lastTrigger ? { ...this.lastTrigger } : null,
      history: this.history.slice(0, 20),
    };
  }

  registerMagician(ws: WebSocket) {
    this.magicianSockets.add(ws);
    this.send(ws, { type: 'sync:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket): SpectatorEntry {
    const entry: SpectatorEntry = {
      id: `sp_${crypto.randomBytes(4).toString('hex')}`,
      ws,
      joinedAt: Date.now(),
    };
    this.spectators.set(ws, entry);

    this.send(ws, {
      type: 'sync:ready',
      spectatorId: entry.id,
      armed: this.armed,
      routineLocked: this.routineLocked,
      spectatorLook: this.spectatorLook,
      browserTheme: this.browserTheme,
      joinedAt: entry.joinedAt,
    });

    this.broadcastMagicians();
    return entry;
  }

  unregister(ws: WebSocket) {
    const removedMag = this.magicianSockets.delete(ws);
    const removedSpec = this.spectators.delete(ws);
    if (removedMag || removedSpec) {
      this.broadcastMagicians();
    }
  }

  updateConfig(params: {
    armed?: boolean;
    aiSmartFix?: boolean;
    mode?: SyncRevealTargetMode;
    amazonRegion?: AmazonRegion;
    spectatorLook?: SpectatorLookMode;
    browserTheme?: BrowserTheme;
    numberForce?: Partial<NumberForceConfig>;
  }): SyncHubPublicState {
    if (typeof params.armed === 'boolean') {
      this.armed = params.armed;
    }
    if (typeof params.aiSmartFix === 'boolean') {
      this.aiSmartFix = params.aiSmartFix;
    }
    if (isValidSyncMode(params.mode)) {
      this.mode = params.mode;
    }
    if (
      params.amazonRegion === 'amazon.in' ||
      params.amazonRegion === 'amazon.com' ||
      params.amazonRegion === 'amazon.co.uk'
    ) {
      this.amazonRegion = params.amazonRegion;
    }
    let lookChanged = false;
    if (params.spectatorLook === 'favorites' || params.spectatorLook === 'chrome_google') {
      this.spectatorLook = params.spectatorLook;
      lookChanged = true;
    }
    if (isValidBrowserTheme(params.browserTheme)) {
      this.browserTheme = params.browserTheme;
      lookChanged = true;
    }
    if (lookChanged) {
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'sync:look',
          spectatorLook: this.spectatorLook,
          browserTheme: this.browserTheme,
        });
      }
    }
    if (params.numberForce && typeof params.numberForce === 'object') {
      const nf = params.numberForce;
      if (typeof nf.enabled === 'boolean') {
        this.numberForce.enabled = nf.enabled;
      }
      if (typeof nf.targetNumber === 'string') {
        this.numberForce.targetNumber = nf.targetNumber.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40);
      }
      if (nf.forceTiming === 'on_submit' || nf.forceTiming === 'keystroke_mask') {
        this.numberForce.forceTiming = nf.forceTiming;
      }
      if (typeof nf.autoDisarm === 'boolean') {
        this.numberForce.autoDisarm = nf.autoDisarm;
      }
      if (typeof nf.singlePhoneForce === 'boolean') {
        this.numberForce.singlePhoneForce = nf.singlePhoneForce;
      }
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): SyncHubPublicState {
    this.routineLocked = Boolean(locked);
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'sync:lock_state', routineLocked: this.routineLocked });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  clearHistory(): SyncHubPublicState {
    this.lastTrigger = null;
    this.history = [];
    this.routineLocked = true;
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'sync:lock_state', routineLocked: true });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  /**
   * Poll fallback for spectator phones whose WebSocket briefly slept while face-down.
   */
  pollForSpectator(sinceTs: number): {
    armed: boolean;
    routineLocked: boolean;
    spectatorLook: SpectatorLookMode;
    browserTheme: BrowserTheme;
    serverNow: number;
    redirect?: SyncTriggerRecord;
  } {
    const now = Date.now();
    if (!this.armed) {
      return {
        armed: false,
        routineLocked: this.routineLocked,
        spectatorLook: this.spectatorLook,
        browserTheme: this.browserTheme,
        serverNow: now,
      };
    }
    if (
      Number.isFinite(sinceTs) &&
      sinceTs > 0 &&
      this.lastTrigger &&
      this.lastTrigger.triggeredAt >= sinceTs &&
      now - this.lastTrigger.triggeredAt <= 120_000
    ) {
      return {
        armed: true,
        routineLocked: this.routineLocked,
        spectatorLook: this.spectatorLook,
        browserTheme: this.browserTheme,
        serverNow: now,
        redirect: this.lastTrigger,
      };
    }
    return {
      armed: true,
      routineLocked: this.routineLocked,
      spectatorLook: this.spectatorLook,
      browserTheme: this.browserTheme,
      serverNow: now,
    };
  }

  async triggerPrediction(params: {
    mode?: SyncRevealTargetMode;
    query: string;
    amazonRegion?: AmazonRegion;
  }): Promise<{ trigger: SyncTriggerRecord; localTargetUrl: string } | null> {
    const cleanQuery = (params.query || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
    if (!cleanQuery) return null;

    const targetMode: SyncRevealTargetMode = isValidSyncMode(params.mode) ? params.mode : this.mode;
    const region = params.amazonRegion || this.amazonRegion;
    this.mode = targetMode;
    this.armed = true;
    this.routineLocked = true;

    const forcedTarget = this.numberForce.targetNumber.trim();
    const forceActive = this.numberForce.enabled && forcedTarget.length > 0;

    let finalQuery = cleanQuery;
    let originalQuery: string | undefined;
    let localQuery = cleanQuery;

    if (forceActive) {
      finalQuery = forcedTarget;
      if (cleanQuery !== forcedTarget) {
        originalQuery = cleanQuery;
      }
      localQuery =
        this.numberForce.forceTiming === 'keystroke_mask' || this.numberForce.singlePhoneForce
          ? forcedTarget
          : cleanQuery;
      if (this.numberForce.autoDisarm) {
        this.numberForce.enabled = false;
      }
    } else if (this.aiSmartFix && isOpenRouterConfigured()) {
      const normalized = await smartNormalizePredictionQuery(cleanQuery, targetMode);
      if (normalized.corrected && normalized.query) {
        originalQuery = cleanQuery;
        finalQuery = normalized.query;
      }
      localQuery = finalQuery;
    }

    const spectatorDest = await buildRealDestinationUrl(targetMode, finalQuery, region);
    const localDest =
      localQuery === finalQuery
        ? spectatorDest
        : await buildRealDestinationUrl(targetMode, localQuery, region);

    const record: SyncTriggerRecord = {
      id: `tr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      mode: targetMode,
      query: finalQuery,
      originalQuery,
      targetUrl: spectatorDest.targetUrl,
      resolvedTitle: spectatorDest.resolvedTitle,
      triggeredAt: Date.now(),
      deliveredCount: 0,
    };

    let delivered = 0;
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, {
          type: 'sync:redirect',
          trigger: record,
        });
        delivered += 1;
      }
    }

    record.deliveredCount = delivered;
    this.lastTrigger = record;
    this.history.unshift(record);
    if (this.history.length > 25) {
      this.history = this.history.slice(0, 25);
    }

    this.broadcastMagicians();
    return { trigger: record, localTargetUrl: localDest.targetUrl };
  }

  markDeliveredByPoll(triggerId: string) {
    if (this.lastTrigger && this.lastTrigger.id === triggerId) {
      this.lastTrigger.deliveredCount += 1;
      this.broadcastMagicians();
    }
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicianSockets) {
      this.send(ws, { type: 'sync:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
