import type { VesperPeekEntry, VesperConfig } from '../server/vesperHub.ts';
import {
  VESPER_DEFAULT_CUSTOM_LISTS,
  type VesperCustomList,
} from './vesperData.ts';

const PEEK_CACHE_KEY = 'vesper_last_peek_v1';
const FEED_CACHE_KEY = 'vesper_feed_v1';
const LISTS_CACHE_KEY = 'vesper_custom_lists_v1';
const CONFIG_CACHE_KEY = 'vesper_config_v1';

export function saveCachedPeek(entry: VesperPeekEntry): void {
  try {
    window.localStorage.setItem(PEEK_CACHE_KEY, JSON.stringify(entry));
    const existing = loadCachedFeed();
    const filtered = existing.filter(
      (e) => !(e.slug === entry.slug && e.source === entry.source && e.category === entry.category)
    );
    filtered.unshift(entry);
    window.localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(filtered.slice(0, 20)));
  } catch {
    // ignore storage errors
  }
}

export function loadCachedPeek(): VesperPeekEntry | null {
  try {
    const raw = window.localStorage.getItem(PEEK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VesperPeekEntry;
    return parsed && typeof parsed.topItem === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function loadCachedFeed(): VesperPeekEntry[] {
  try {
    const raw = window.localStorage.getItem(FEED_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearCachedFeed(): void {
  try {
    window.localStorage.removeItem(PEEK_CACHE_KEY);
    window.localStorage.removeItem(FEED_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function saveCachedCustomLists(lists: VesperCustomList[]): void {
  try {
    window.localStorage.setItem(LISTS_CACHE_KEY, JSON.stringify(lists));
  } catch {
    // ignore
  }
}

export function loadCachedCustomLists(): VesperCustomList[] {
  try {
    const raw = window.localStorage.getItem(LISTS_CACHE_KEY);
    if (!raw) return VESPER_DEFAULT_CUSTOM_LISTS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : VESPER_DEFAULT_CUSTOM_LISTS;
  } catch {
    return VESPER_DEFAULT_CUSTOM_LISTS;
  }
}

export function saveCachedVesperConfig(config: Partial<VesperConfig>): void {
  try {
    const existing = loadCachedVesperConfig();
    window.localStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify({ ...existing, ...config }));
  } catch {
    // ignore
  }
}

export function loadCachedVesperConfig(): Partial<VesperConfig> {
  try {
    const raw = window.localStorage.getItem(CONFIG_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<VesperConfig>;
  } catch {
    return {};
  }
}
