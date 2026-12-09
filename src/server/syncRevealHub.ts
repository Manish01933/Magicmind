import crypto from 'crypto';
import type { WebSocket } from 'ws';

export type SyncRevealTargetMode = 'google_images' | 'amazon_product' | 'wikipedia' | 'number';
export type AmazonRegion = 'amazon.in' | 'amazon.com' | 'amazon.co.uk';

export interface SyncTriggerRecord {
  id: string;
  mode: SyncRevealTargetMode;
  query: string;
  targetUrl: string;
  resolvedTitle?: string;
  triggeredAt: number;
  deliveredCount: number;
}

export interface SyncHubPublicState {
  armed: boolean;
  mode: SyncRevealTargetMode;
  amazonRegion: AmazonRegion;
  spectatorCount: number;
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
      headers: { 'User-Agent': 'SyncReveal/1.0' },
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

  if (mode === 'google_images') {
    return {
      targetUrl: `https://www.google.com/search?tbm=isch&udm=2&q=${encodeURIComponent(query)}`,
      resolvedTitle: `${query} — Google Images`,
    };
  }

  if (mode === 'amazon_product') {
    const host =
      amazonRegion === 'amazon.com' || amazonRegion === 'amazon.co.uk' ? amazonRegion : 'amazon.in';
    return {
      targetUrl: `https://www.${host}/s?k=${encodeURIComponent(query)}`,
      resolvedTitle: `${query} — ${host}`,
    };
  }

  if (mode === 'wikipedia') {
    const wiki = await resolveWikipediaUrl(query);
    return {
      targetUrl: wiki.url,
      resolvedTitle: wiki.title ? `${wiki.title} — Wikipedia` : `${query} — Wikipedia`,
    };
  }

  // Number prediction -> Real Google Search result
  return {
    targetUrl: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
    resolvedTitle: `${query} — Google Search`,
  };
}

export class SyncRevealHub {
  private armed = true;
  private mode: SyncRevealTargetMode = 'google_images';
  private amazonRegion: AmazonRegion = 'amazon.in';
  private magicianSockets = new Set<WebSocket>();
  private spectators = new Map<WebSocket, SpectatorEntry>();
  private lastTrigger: SyncTriggerRecord | null = null;
  private history: SyncTriggerRecord[] = [];

  getPublicState(): SyncHubPublicState {
    return {
      armed: this.armed,
      mode: this.mode,
      amazonRegion: this.amazonRegion,
      spectatorCount: this.spectators.size,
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
    mode?: SyncRevealTargetMode;
    amazonRegion?: AmazonRegion;
  }): SyncHubPublicState {
    if (typeof params.armed === 'boolean') {
      this.armed = params.armed;
    }
    if (
      params.mode === 'google_images' ||
      params.mode === 'amazon_product' ||
      params.mode === 'wikipedia' ||
      params.mode === 'number'
    ) {
      this.mode = params.mode;
    }
    if (
      params.amazonRegion === 'amazon.in' ||
      params.amazonRegion === 'amazon.com' ||
      params.amazonRegion === 'amazon.co.uk'
    ) {
      this.amazonRegion = params.amazonRegion;
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  clearHistory(): SyncHubPublicState {
    this.lastTrigger = null;
    this.history = [];
    this.broadcastMagicians();
    return this.getPublicState();
  }

  /**
   * Poll fallback for spectator phones whose WebSocket briefly slept while face-down.
   * Returns a redirect if a trigger occurred AFTER the spectator joined (within last 2 minutes).
   */
  pollForSpectator(sinceTs: number): {
    armed: boolean;
    redirect?: SyncTriggerRecord;
  } {
    if (!this.armed) {
      return { armed: false };
    }
    const now = Date.now();
    if (
      this.lastTrigger &&
      this.lastTrigger.triggeredAt >= sinceTs &&
      now - this.lastTrigger.triggeredAt <= 120_000
    ) {
      return { armed: true, redirect: this.lastTrigger };
    }
    return { armed: true };
  }

  async triggerPrediction(params: {
    mode?: SyncRevealTargetMode;
    query: string;
    amazonRegion?: AmazonRegion;
  }): Promise<SyncTriggerRecord | null> {
    const cleanQuery = (params.query || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
    if (!cleanQuery) return null;

    const targetMode: SyncRevealTargetMode =
      params.mode === 'google_images' ||
      params.mode === 'amazon_product' ||
      params.mode === 'wikipedia' ||
      params.mode === 'number'
        ? params.mode
        : this.mode;

    const region = params.amazonRegion || this.amazonRegion;
    this.mode = targetMode;
    this.armed = true;

    const { targetUrl, resolvedTitle } = await buildRealDestinationUrl(targetMode, cleanQuery, region);

    const record: SyncTriggerRecord = {
      id: `tr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      mode: targetMode,
      query: cleanQuery,
      targetUrl,
      resolvedTitle,
      triggeredAt: Date.now(),
      deliveredCount: 0,
    };

    // Push real redirect command instantaneously to every connected spectator phone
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
    return record;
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
