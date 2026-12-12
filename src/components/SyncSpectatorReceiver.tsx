import React, { useEffect, useRef, useState } from 'react';
import {
  Home,
  Mic,
  MoreVertical,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { SpectatorLookMode } from '../server/syncRevealHub.ts';
import {
  FAVORITE_SITES,
  FavoriteSiteIcon,
  type FavoriteSiteConfig,
} from './FavoriteSiteIcons.tsx';

interface SyncTriggerPayload {
  id: string;
  mode: string;
  query: string;
  targetUrl: string;
  resolvedTitle?: string;
  triggeredAt: number;
}

interface SyncSpectatorReceiverProps {
  /** When true (inside rehearsal preview), displays destination URL instead of navigating away */
  simulated?: boolean;
  onSimulatedRedirect?: (trigger: SyncTriggerPayload) => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function buildLocalFallbackUrl(siteId: FavoriteSiteConfig['id'], query: string): string {
  const enc = encodeURIComponent(query);
  switch (siteId) {
    case 'imdb':
      return `https://m.imdb.com/find/?q=${enc}`;
    case 'amazon':
      return `https://www.amazon.in/s?k=${enc}`;
    case 'youtube':
      return `https://m.youtube.com/results?search_query=${enc}`;
    case 'ebay':
      return `https://www.ebay.com/sch/i.html?_nkw=${enc}`;
    case 'instagram':
      return `https://www.instagram.com/explore/search/keyword/?q=${enc}`;
    case 'facebook':
      return `https://m.facebook.com/search/top/?q=${enc}`;
    case 'twitter':
      return `https://x.com/search?q=${enc}`;
    case 'wikipedia':
      return `https://en.m.wikipedia.org/w/index.php?search=${enc}`;
    case 'google':
    default:
      return `https://www.google.com/search?q=${enc}`;
  }
}

export function SyncSpectatorReceiver({
  simulated = false,
  onSimulatedRedirect,
}: SyncSpectatorReceiverProps) {
  const [searchInput, setSearchInput] = useState('');
  const [selectedSite, setSelectedSite] = useState<FavoriteSiteConfig['id']>('google');
  const [lookMode, setLookMode] = useState<SpectatorLookMode>('favorites');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [simulatedTrigger, setSimulatedTrigger] = useState<SyncTriggerPayload | null>(null);
  const joinedAtRef = useRef<number>(Date.now());
  const redirectedRef = useRef<boolean>(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onSimulatedRef = useRef(onSimulatedRedirect);
  onSimulatedRef.current = onSimulatedRedirect;

  // Zero-save ephemeral browser mode: unregister any SW & clear caches on spectator phone
  useEffect(() => {
    if (simulated || typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {
          // ignore
        });
    }
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {
          // ignore
        });
    }
  }, [simulated]);

  // Track browser fullscreen state so Chrome domain mask bar only renders when real bar is hidden
  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [simulated]);

  // Neutral browser tab title matching active Chrome clone look
  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prev = document.title;
    document.title = lookMode === 'chrome_google' ? 'Google' : 'Favorites';
    return () => {
      document.title = prev;
    };
  }, [simulated, lookMode]);

  // Keep face-down phone awake & connected while on the table
  useEffect(() => {
    if (simulated || typeof navigator === 'undefined') return;
    let wakeLock: { release?: () => Promise<void> } | null = null;
    const navWithWake = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
    };

    const requestLock = async () => {
      try {
        if (navWithWake.wakeLock) {
          wakeLock = await navWithWake.wakeLock.request('screen');
        }
      } catch {
        // ignore if unsupported
      }
    };

    void requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void wakeLock?.release?.();
    };
  }, [simulated]);

  // Live WebSocket + resilient HTTP poll listener for instant REAL redirect
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const executeRedirect = (trigger: SyncTriggerPayload) => {
      if (!trigger?.targetUrl || !/^https:\/\//i.test(trigger.targetUrl)) return;
      if (simulated) {
        setSimulatedTrigger(trigger);
        onSimulatedRef.current?.(trigger);
        return;
      }
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      // Exit fullscreen cleanly if active, then overwrite /s in tab history with real destination
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
      window.location.replace(trigger.targetUrl);
    };

    const connectWs = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'sync:join', role: 'spectator' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            armed?: boolean;
            spectatorLook?: SpectatorLookMode;
            joinedAt?: number;
            trigger?: SyncTriggerPayload;
          };
          if (msg.type === 'sync:ready') {
            if (typeof msg.joinedAt === 'number') {
              joinedAtRef.current = msg.joinedAt;
            }
            if (msg.spectatorLook === 'favorites' || msg.spectatorLook === 'chrome_google') {
              setLookMode(msg.spectatorLook);
            }
            if (msg.armed === false && !simulated) {
              window.location.replace('https://www.google.com');
            }
          } else if (msg.type === 'sync:look') {
            if (msg.spectatorLook === 'favorites' || msg.spectatorLook === 'chrome_google') {
              setLookMode(msg.spectatorLook);
            }
          } else if (msg.type === 'sync:redirect' && msg.trigger) {
            executeRedirect(msg.trigger);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled || redirectedRef.current) return;
        reconnectTimer = setTimeout(connectWs, 1200);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();

    // Backup poll for phones that briefly sleep while face-down
    pollTimer = setInterval(async () => {
      if (cancelled || redirectedRef.current) return;
      try {
        const res = await fetch(`/api/sync/poll?since=${joinedAtRef.current}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          armed?: boolean;
          spectatorLook?: SpectatorLookMode;
          redirect?: SyncTriggerPayload;
        };
        if (data.spectatorLook === 'favorites' || data.spectatorLook === 'chrome_google') {
          setLookMode(data.spectatorLook);
        }
        if (data.armed === false && !simulated) {
          window.location.replace('https://www.google.com');
          return;
        }
        if (data.redirect) {
          executeRedirect(data.redirect);
        }
      } catch {
        // retry next tick
      }
    }, 1800);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      ws?.close();
    };
  }, [simulated]);

  // First tap anywhere on Android Chrome hides the real 19cart.shop/s bar in fullscreen
  const enterFullscreenIfSupported = () => {
    if (simulated || typeof document === 'undefined') return;
    if (document.fullscreenElement) return;
    const el = document.documentElement;
    if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {
        // Browsers like iOS Safari ignore fullscreen quietly
      });
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q || simulated) return;
    window.location.replace(buildLocalFallbackUrl(selectedSite, q));
  };

  const handleIconTap = (site: FavoriteSiteConfig) => {
    setSelectedSite(site.id);
    if (simulated) return;
    const q = searchInput.trim();
    if (q) {
      window.location.replace(buildLocalFallbackUrl(site.id, q));
    } else {
      inputRef.current?.focus();
    }
  };

  if (simulated && simulatedTrigger) {
    return (
      <div className="min-h-[260px] bg-white text-slate-900 rounded-2xl border border-slate-200 p-4 flex flex-col justify-between space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-emerald-700">
            Spectator Phone Redirected to Real Site
          </p>
          <p className="text-sm font-semibold text-slate-900">
            {simulatedTrigger.resolvedTitle || simulatedTrigger.query}
          </p>
          <p className="text-[11px] font-mono-tabular text-slate-600 break-all bg-slate-100 p-2.5 rounded-lg">
            {simulatedTrigger.targetUrl}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={simulatedTrigger.targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-10 px-3 bg-[#1A73E8] text-white text-xs font-semibold rounded-lg flex items-center justify-center"
          >
            Open Real Site
          </a>
          <button
            type="button"
            onClick={() => setSimulatedTrigger(null)}
            className="h-10 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-lg"
          >
            Reset
          </button>
        </div>
      </div>
    );
  }

  // Shown ONLY when real browser bar is hidden via fullscreen on Android Chrome
  const ChromeMaskedTopBar = isFullscreen ? (
    <div className="w-full bg-[#202124] text-[#E8EAED] px-3 h-14 flex items-center justify-between gap-2.5 select-none">
      <button
        type="button"
        onClick={() => window.location.replace('https://www.google.com')}
        aria-label="Home"
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#E8EAED]"
      >
        <Home className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => inputRef.current?.focus()}
        className="flex-1 h-10 rounded-full bg-[#303134] px-3.5 flex items-center gap-2.5 text-left min-w-0"
      >
        <SlidersHorizontal className="w-4 h-4 text-[#BDC1C6] shrink-0" />
        <span className="text-[15px] text-[#E8EAED] truncate">google.com</span>
      </button>

      <div className="flex items-center gap-2 shrink-0">
        <span className="w-8 h-8 rounded-full flex items-center justify-center text-[#E8EAED]">
          <Plus className="w-5 h-5" />
        </span>
        <span className="w-6 h-6 rounded-md border-[1.75px] border-[#E8EAED] flex items-center justify-center text-[11px] font-semibold">
          1
        </span>
        <span className="w-8 h-8 rounded-full flex items-center justify-center text-[#E8EAED]">
          <MoreVertical className="w-5 h-5" />
        </span>
      </div>
    </div>
  ) : null;

  // Option B: Chrome Google New Tab Look
  if (lookMode === 'chrome_google') {
    const quickShortcuts = FAVORITE_SITES.slice(0, 4);
    return (
      <div
        onClick={enterFullscreenIfSupported}
        className={`${
          simulated ? 'min-h-[380px] rounded-2xl border border-slate-200 overflow-hidden' : 'min-h-screen'
        } bg-white text-[#202124] flex flex-col`}
      >
        {ChromeMaskedTopBar}

        <header className="px-4 py-3 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-4">
            <span className="font-medium text-[#1A73E8] border-b-2 border-[#1A73E8] pb-1">All</span>
            <span>Images</span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!simulated) window.location.replace('https://www.google.com');
            }}
            aria-label="Google"
            className="w-8 h-8 rounded-full bg-[#1A73E8] text-white flex items-center justify-center text-xs font-medium"
          >
            G
          </button>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center px-5 pb-16">
          <div className="mb-6 select-none" aria-label="Google">
            <span className="text-4xl sm:text-5xl font-semibold tracking-tight">
              <span className="text-[#4285F4]">G</span>
              <span className="text-[#EA4335]">o</span>
              <span className="text-[#FBBC05]">o</span>
              <span className="text-[#4285F4]">g</span>
              <span className="text-[#34A853]">l</span>
              <span className="text-[#EA4335]">e</span>
            </span>
          </div>

          <form onSubmit={handleManualSubmit} className="w-full max-w-lg space-y-6">
            <div className="flex items-center gap-3 px-4 h-12 rounded-full border border-[#DFE1E5] shadow-xs bg-white">
              <Search className="w-4 h-4 text-[#9AA0A6] shrink-0" />
              <input
                ref={inputRef}
                type="search"
                enterKeyHint="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search Google or type a URL"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 text-base text-[#202124] bg-transparent focus:outline-none min-w-0"
              />
              <Mic className="w-4 h-4 text-[#4285F4] shrink-0" />
            </div>

            <div className="grid grid-cols-4 gap-3 pt-1">
              {quickShortcuts.map((site) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => handleIconTap(site)}
                  className="flex flex-col items-center gap-2 py-1 active:scale-95 transition-transform"
                >
                  <FavoriteSiteIcon id={site.id} />
                  <span className="text-[12px] text-[#5F6368] truncate max-w-[70px]">
                    {site.label}
                  </span>
                </button>
              ))}
            </div>
          </form>
        </main>
      </div>
    );
  }

  // Default: Exact Favorites Chrome Clone
  return (
    <div
      onClick={enterFullscreenIfSupported}
      className={`${
        simulated ? 'rounded-2xl border border-slate-200 overflow-hidden' : 'min-h-screen'
      } bg-white text-[#202124] flex flex-col`}
    >
      {ChromeMaskedTopBar}

      <div className="w-full max-w-2xl mx-auto pt-4 sm:pt-8">
        <header className="text-center pb-3.5">
          <h1 className="text-[20px] sm:text-[22px] font-normal tracking-normal text-[#3C4043] select-none">
            Favorites
          </h1>
        </header>

        <div className="px-4 pb-4 border-b border-[#EBEBEB] flex items-center gap-1.5">
          <form
            onSubmit={handleManualSubmit}
            className="flex-1 h-12 rounded-full border border-[#E2E4E8] bg-white px-4 flex items-center gap-3"
          >
            <button
              type="submit"
              aria-label="Search"
              className="text-[#9AA0A6] flex items-center justify-center shrink-0"
            >
              <Search className="w-5 h-5" />
            </button>
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search or type web address"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 bg-transparent text-[17px] text-[#202124] placeholder:text-[#9AA0A6] focus:outline-none min-w-0"
            />
            {searchInput.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear"
                className="w-7 h-7 rounded-full text-[#9AA0A6] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={() => {
              if (!simulated) window.location.replace('https://www.google.com');
            }}
            aria-label="Browser options"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#5F6368] rounded-full shrink-0"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>

        <main className="px-3 sm:px-6 pt-7 pb-10">
          <div className="grid grid-cols-4 gap-y-7 gap-x-2 sm:gap-x-6">
            {FAVORITE_SITES.map((site) => (
              <button
                key={site.id}
                type="button"
                onClick={() => handleIconTap(site)}
                className="flex flex-col items-center gap-2.5 py-1 rounded-2xl active:scale-95 transition-transform"
              >
                <FavoriteSiteIcon id={site.id} />
                <span className="text-[13px] font-normal text-[#7A7E83] leading-tight truncate max-w-[78px]">
                  {site.label}
                </span>
              </button>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
