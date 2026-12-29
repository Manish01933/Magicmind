import type { WebSocket } from 'ws';
import {
  VESPER_DEFAULT_CUSTOM_LISTS,
  type VesperCategoryId,
  type VesperCustomList,
} from '../lib/vesperData.ts';

export type VesperPeekMode = 'live_feed' | 'direct_peek';
export type VesperSourceKind = 'stats' | 'deck' | 'manual';

export interface VesperCandidate {
  title: string;
  subtitle?: string;
  score: number;
  dwellMs: number;
}

export interface VesperPeekEntry {
  id: string;
  source: VesperSourceKind;
  category: VesperCategoryId | 'cards';
  slug: string; // '' for main /stats or personal slug e.g. 'manish'
  label: string; // e.g. 'Stats · Music' or 'Deck · Direct'
  topItem: string;
  topSubtitle: string;
  candidates: VesperCandidate[];
  cardCode?: string;
  timestamp: number;
  distanceHint: string;
}

export interface VesperConfig {
  personalSlug: string;
  peekMode: VesperPeekMode;
  offlineMode: boolean;
  disguisePeekHomeScreen: boolean;
  fallbackMode: 'none' | 'page_split' | 'subtle_filter';
  defaultCategory: VesperCategoryId;
  activeRevealMode: 'inception' | 'focus' | 'cognito';
  focusContrast: number; // 0.15 - 1.0
  focusStripeWidth: number; // 3 - 10
  focusAngleDeg: number; // 0, 90, 45
  focusInvert: boolean;
  fakeGoogleDefaultQuery: string;
  inceptionAudioName: string;
  inceptionBaseSpeed: number; // 0.025 (40x slow) to 0.2
}

export interface VesperPublicState {
  config: VesperConfig;
  customLists: VesperCustomList[];
  activePeek: VesperPeekEntry | null;
  liveFeed: VesperPeekEntry[];
  spectatorCount: number;
  magicianCount: number;
}

export const DEFAULT_VESPER_CONFIG: VesperConfig = {
  personalSlug: 'live',
  peekMode: 'live_feed',
  offlineMode: false,
  disguisePeekHomeScreen: true,
  fallbackMode: 'page_split',
  defaultCategory: 'music',
  activeRevealMode: 'focus',
  focusContrast: 0.42,
  focusStripeWidth: 5,
  focusAngleDeg: 0,
  focusInvert: false,
  fakeGoogleDefaultQuery: 'live streaming stats',
  inceptionAudioName: '',
  inceptionBaseSpeed: 0.025,
};

function sanitizeSlug(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 24);
}

export class VesperHub {
  private config: VesperConfig = { ...DEFAULT_VESPER_CONFIG };
  private customLists: VesperCustomList[] = VESPER_DEFAULT_CUSTOM_LISTS.map((l) => ({
    ...l,
    items: [...l.items],
  }));
  private liveFeed: VesperPeekEntry[] = [];
  private activePeek: VesperPeekEntry | null = null;
  private magicians = new Set<WebSocket>();
  private spectators = new Set<WebSocket>();

  getPublicState(slugFilter?: string): VesperPublicState {
    const cleanFilter = sanitizeSlug(slugFilter);
    const feed =
      cleanFilter && this.config.peekMode === 'direct_peek'
        ? this.liveFeed.filter((e) => e.slug === cleanFilter)
        : this.liveFeed;

    const latest =
      cleanFilter && this.config.peekMode === 'direct_peek'
        ? feed[0] || this.activePeek
        : this.activePeek || feed[0] || null;

    return {
      config: { ...this.config },
      customLists: this.customLists.map((l) => ({ ...l, items: [...l.items] })),
      activePeek: latest,
      liveFeed: feed.slice(0, 30),
      spectatorCount: this.spectators.size,
      magicianCount: this.magicians.size,
    };
  }

  register(ws: WebSocket, role: 'magician' | 'spectator'): void {
    if (role === 'magician') {
      this.magicians.add(ws);
    } else {
      this.spectators.add(ws);
    }
    this.send(ws, { type: 'vesper:state', state: this.getPublicState() });
    this.broadcastCounts();
  }

  unregister(ws: WebSocket): void {
    const changed = this.magicians.delete(ws) || this.spectators.delete(ws);
    if (changed) this.broadcastCounts();
  }

  updateConfig(patch: Partial<VesperConfig>): VesperPublicState {
    if (patch.personalSlug !== undefined) {
      this.config.personalSlug = sanitizeSlug(patch.personalSlug) || 'live';
    }
    if (patch.peekMode === 'live_feed' || patch.peekMode === 'direct_peek') {
      this.config.peekMode = patch.peekMode;
    }
    if (typeof patch.offlineMode === 'boolean') {
      this.config.offlineMode = patch.offlineMode;
    }
    if (typeof patch.disguisePeekHomeScreen === 'boolean') {
      this.config.disguisePeekHomeScreen = patch.disguisePeekHomeScreen;
    }
    if (
      patch.fallbackMode === 'none' ||
      patch.fallbackMode === 'page_split' ||
      patch.fallbackMode === 'subtle_filter'
    ) {
      this.config.fallbackMode = patch.fallbackMode;
    }
    if (
      patch.defaultCategory === 'movies' ||
      patch.defaultCategory === 'music' ||
      patch.defaultCategory === 'books' ||
      patch.defaultCategory === 'tv' ||
      patch.defaultCategory === 'custom'
    ) {
      this.config.defaultCategory = patch.defaultCategory;
    }
    if (
      patch.activeRevealMode === 'inception' ||
      patch.activeRevealMode === 'focus' ||
      patch.activeRevealMode === 'cognito'
    ) {
      this.config.activeRevealMode = patch.activeRevealMode;
    }
    if (typeof patch.focusContrast === 'number' && Number.isFinite(patch.focusContrast)) {
      this.config.focusContrast = Math.max(0.12, Math.min(1, patch.focusContrast));
    }
    if (typeof patch.focusStripeWidth === 'number' && Number.isFinite(patch.focusStripeWidth)) {
      this.config.focusStripeWidth = Math.max(3, Math.min(12, Math.round(patch.focusStripeWidth)));
    }
    if (patch.focusAngleDeg === 0 || patch.focusAngleDeg === 45 || patch.focusAngleDeg === 90) {
      this.config.focusAngleDeg = patch.focusAngleDeg;
    }
    if (typeof patch.focusInvert === 'boolean') {
      this.config.focusInvert = patch.focusInvert;
    }
    if (typeof patch.fakeGoogleDefaultQuery === 'string') {
      this.config.fakeGoogleDefaultQuery = patch.fakeGoogleDefaultQuery.trim().slice(0, 80) || 'live streaming stats';
    }
    if (typeof patch.inceptionAudioName === 'string') {
      this.config.inceptionAudioName = patch.inceptionAudioName.slice(0, 100);
    }
    if (typeof patch.inceptionBaseSpeed === 'number' && Number.isFinite(patch.inceptionBaseSpeed)) {
      this.config.inceptionBaseSpeed = Math.max(0.025, Math.min(0.4, patch.inceptionBaseSpeed));
    }

    const state = this.getPublicState();
    this.broadcastAll({ type: 'vesper:state', state });
    return state;
  }

  upsertCustomList(input: {
    id?: string;
    name: string;
    subtitle?: string;
    items: string[];
  }): VesperPublicState {
    const cleanName = String(input.name ?? '').trim().slice(0, 40);
    const cleanItems = Array.isArray(input.items)
      ? input.items.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 80)
      : [];
    if (!cleanName || cleanItems.length === 0) return this.getPublicState();

    const id = input.id && String(input.id).trim()
      ? String(input.id).trim().slice(0, 40)
      : `cl-${Date.now().toString(36)}`;
    const next: VesperCustomList = {
      id,
      name: cleanName,
      subtitle: String(input.subtitle ?? 'Custom list').trim().slice(0, 60) || 'Custom list',
      items: cleanItems,
      updatedAt: Date.now(),
    };

    const idx = this.customLists.findIndex((l) => l.id === id);
    if (idx >= 0) {
      this.customLists[idx] = next;
    } else {
      this.customLists.unshift(next);
    }

    const state = this.getPublicState();
    this.broadcastAll({ type: 'vesper:state', state });
    return state;
  }

  deleteCustomList(id: string): VesperPublicState {
    this.customLists = this.customLists.filter((l) => l.id !== id);
    const state = this.getPublicState();
    this.broadcastAll({ type: 'vesper:state', state });
    return state;
  }

  recordPeek(input: {
    source?: VesperSourceKind;
    category?: VesperCategoryId | 'cards';
    slug?: string;
    label?: string;
    topItem: string;
    topSubtitle?: string;
    candidates?: VesperCandidate[];
    cardCode?: string;
  }): VesperPeekEntry {
    const topItem = String(input.topItem ?? '').trim().slice(0, 80);
    const source: VesperSourceKind =
      input.source === 'deck' || input.source === 'manual' ? input.source : 'stats';
    const category = input.category || (source === 'deck' ? 'cards' : 'music');
    const slug = sanitizeSlug(input.slug);
    const label =
      String(input.label ?? '').trim().slice(0, 50) ||
      (source === 'deck'
        ? `Deck${slug ? ` · ${slug}` : ''}`
        : source === 'manual'
        ? 'Manual Target'
        : `Stats · ${category}${slug ? ` · ${slug}` : ''}`);

    const candidates: VesperCandidate[] = Array.isArray(input.candidates)
      ? input.candidates
          .filter((c) => c && typeof c.title === 'string' && c.title.trim())
          .slice(0, 5)
          .map((c) => ({
            title: c.title.trim().slice(0, 80),
            subtitle: c.subtitle ? String(c.subtitle).trim().slice(0, 60) : '',
            score: Number.isFinite(c.score) ? Number(c.score) : 0,
            dwellMs: Number.isFinite(c.dwellMs) ? Math.max(0, Math.round(c.dwellMs)) : 0,
          }))
      : [];

    const entry: VesperPeekEntry = {
      id: `vp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      source,
      category,
      slug,
      label,
      topItem: topItem || candidates[0]?.title || '—',
      topSubtitle: String(input.topSubtitle ?? candidates[0]?.subtitle ?? '').trim().slice(0, 60),
      candidates:
        candidates.length > 0
          ? candidates
          : [{ title: topItem || '—', subtitle: '', score: 100, dwellMs: 0 }],
      cardCode: input.cardCode ? String(input.cardCode).trim().toUpperCase().slice(0, 4) : undefined,
      timestamp: Date.now(),
      distanceHint: slug ? 'Direct URL match' : 'Nearby session',
    };

    this.activePeek = entry;

    // Deduplicate latest entry from the same slug/source so feed stays clean and readable
    const existingIdx = this.liveFeed.findIndex(
      (e) => e.slug === entry.slug && e.source === entry.source && e.category === entry.category
    );
    if (existingIdx === 0) {
      this.liveFeed[0] = entry;
    } else {
      if (existingIdx > 0) this.liveFeed.splice(existingIdx, 1);
      this.liveFeed.unshift(entry);
    }
    if (this.liveFeed.length > 30) this.liveFeed.length = 30;

    this.broadcastMagicians({ type: 'vesper:peek', entry, state: this.getPublicState() });
    return entry;
  }

  clearFeed(): VesperPublicState {
    this.liveFeed = [];
    this.activePeek = null;
    const state = this.getPublicState();
    this.broadcastMagicians({ type: 'vesper:state', state });
    return state;
  }

  private broadcastCounts(): void {
    const payload = {
      type: 'vesper:counts',
      spectatorCount: this.spectators.size,
      magicianCount: this.magicians.size,
    };
    this.broadcastAll(payload);
  }

  private broadcastMagicians(payload: unknown): void {
    for (const ws of this.magicians) this.send(ws, payload);
  }

  private broadcastAll(payload: unknown): void {
    for (const ws of this.magicians) this.send(ws, payload);
    for (const ws of this.spectators) this.send(ws, payload);
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore broken socket
      }
    }
  }
}
