import React, { useEffect, useRef, useState } from 'react';
import { Mic, MoreVertical, Search, X } from 'lucide-react';
import {
  isValidBrowserTheme,
  type BrowserTheme,
  type ResolvedBrowserTheme,
  type SpectatorLookMode,
} from '../server/syncRevealHub.ts';
import {
  FAVORITE_SITES,
  FavoriteSiteIcon,
  type FavoriteSiteConfig,
} from './FavoriteSiteIcons.tsx';
import {
  BrowserMaskedBottomBar,
  ChromeMaskedTopBar,
  GoogleWordmark,
  detectDeviceBrowserThemeAsync,
  detectDeviceBrowserThemeSync,
  getBrowserVisualTokens,
} from './ChromeSharedUI.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';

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
  const [browserThemeMode, setBrowserThemeMode] = useState<BrowserTheme>('auto');
  const [detectedBrowserTheme, setDetectedBrowserTheme] = useState<ResolvedBrowserTheme>(() =>
    detectDeviceBrowserThemeSync()
  );
  const effectiveBrowserTheme: ResolvedBrowserTheme =
    browserThemeMode === 'auto' ? detectedBrowserTheme : browserThemeMode;
  const isFramed =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const [simulatedTrigger, setSimulatedTrigger] = useState<SyncTriggerPayload | null>(null);
  const [routineLocked, setRoutineLocked] = useState(true);
  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && !isFramed && routineLocked,
    historyKey: 'webSpectatorLocked',
  });
  const joinedAtRef = useRef<number | null>(null);
  const redirectedRef = useRef<boolean>(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onSimulatedRef = useRef(onSimulatedRedirect);
  onSimulatedRef.current = onSimulatedRedirect;

  useEffect(() => {
    let active = true;
    void detectDeviceBrowserThemeAsync().then((refined) => {
      if (active) setDetectedBrowserTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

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

  // Neutral Google tab title
  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prev = document.title;
    document.title = 'Google';
    return () => {
      document.title = prev;
    };
  }, [simulated]);

  // Screen WakeLock + edge-to-edge fullscreen + hardware back guard managed by useRoutineScreenLock above

  // Live WebSocket + resilient HTTP poll listener for instant REAL redirect
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const executeRedirect = (trigger: SyncTriggerPayload) => {
      if (!trigger?.targetUrl || !/^https:\/\//i.test(trigger.targetUrl)) return;
      if (simulated || isFramed) {
        setSimulatedTrigger(trigger);
        onSimulatedRef.current?.(trigger);
        return;
      }
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      exitEdgeFullscreen();
      window.location.replace(trigger.targetUrl);
    };

    const pollNow = async () => {
      if (cancelled || redirectedRef.current) return;
      try {
        const sinceParam =
          typeof joinedAtRef.current === 'number' ? `?since=${joinedAtRef.current}` : '';
        const res = await fetch(`/api/sync/poll${sinceParam}`, { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          armed?: boolean;
          routineLocked?: boolean;
          spectatorLook?: SpectatorLookMode;
          browserTheme?: BrowserTheme;
          serverNow?: number;
          redirect?: SyncTriggerPayload;
        };
        if (joinedAtRef.current === null) {
          joinedAtRef.current = typeof data.serverNow === 'number' ? data.serverNow : Date.now();
        }
        if (typeof data.routineLocked === 'boolean') {
          setRoutineLocked(data.routineLocked);
          if (!data.routineLocked && !simulated && !isFramed) exitEdgeFullscreen();
        }
        if (data.spectatorLook === 'favorites' || data.spectatorLook === 'chrome_google') {
          setLookMode(data.spectatorLook);
        }
        if (isValidBrowserTheme(data.browserTheme)) {
          setBrowserThemeMode(data.browserTheme);
        }
        if (data.armed === false && !simulated && !isFramed) {
          exitEdgeFullscreen();
          window.location.replace('https://www.google.com');
          return;
        }
        if (data.redirect) {
          executeRedirect(data.redirect);
        }
      } catch {
        // retry next tick
      }
    };

    const connectWs = () => {
      if (cancelled) return;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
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
            routineLocked?: boolean;
            spectatorLook?: SpectatorLookMode;
            browserTheme?: BrowserTheme;
            joinedAt?: number;
            trigger?: SyncTriggerPayload;
          };
          if (msg.type === 'sync:ready') {
            // Preserve the earliest server baseline so reconnects never skip missed triggers
            if (joinedAtRef.current === null && typeof msg.joinedAt === 'number') {
              joinedAtRef.current = msg.joinedAt;
            } else if (joinedAtRef.current !== null) {
              void pollNow();
            }
            if (typeof msg.routineLocked === 'boolean') {
              setRoutineLocked(msg.routineLocked);
              if (!msg.routineLocked && !simulated && !isFramed) exitEdgeFullscreen();
            }
            if (msg.spectatorLook === 'favorites' || msg.spectatorLook === 'chrome_google') {
              setLookMode(msg.spectatorLook);
            }
            if (isValidBrowserTheme(msg.browserTheme)) {
              setBrowserThemeMode(msg.browserTheme);
            }
            if (msg.armed === false && !simulated && !isFramed) {
              exitEdgeFullscreen();
              window.location.replace('https://www.google.com');
            }
          } else if (msg.type === 'sync:lock_state' && typeof msg.routineLocked === 'boolean') {
            setRoutineLocked(msg.routineLocked);
            if (!msg.routineLocked && !simulated && !isFramed) exitEdgeFullscreen();
          } else if (msg.type === 'sync:look') {
            if (msg.spectatorLook === 'favorites' || msg.spectatorLook === 'chrome_google') {
              setLookMode(msg.spectatorLook);
            }
            if (isValidBrowserTheme(msg.browserTheme)) {
              setBrowserThemeMode(msg.browserTheme);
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
    void pollNow();

    // Backup poll for phones that briefly sleep while face-down
    pollTimer = setInterval(() => {
      void pollNow();
    }, 1500);

    const onWake = () => {
      if (cancelled) return;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void pollNow();
        connectWs();
      }
    };

    const onPageShow = (ev: PageTransitionEvent) => {
      if (cancelled) return;
      if (ev.persisted) {
        redirectedRef.current = false;
      }
      void pollNow();
      connectWs();
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener('pageshow', onPageShow);
      ws?.close();
    };
  }, [simulated, isFramed]);

  const navigateCleanly = (url: string) => {
    if (simulated || isFramed) {
      setSimulatedTrigger({
        id: `local_${Date.now()}`,
        mode: selectedSite,
        query: searchInput.trim() || 'Google',
        targetUrl: url,
        resolvedTitle: searchInput.trim() || 'Google',
        triggeredAt: Date.now(),
      });
      return;
    }
    exitEdgeFullscreen();
    window.location.replace(url);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q || simulated) return;
    navigateCleanly(buildLocalFallbackUrl(selectedSite, q));
  };

  const handleIconTap = (site: FavoriteSiteConfig) => {
    setSelectedSite(site.id);
    if (simulated) return;
    const q = searchInput.trim();
    if (q) {
      navigateCleanly(buildLocalFallbackUrl(site.id, q));
    } else {
      inputRef.current?.focus();
    }
  };

  if ((simulated || isFramed) && simulatedTrigger) {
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

  const browserTokens = getBrowserVisualTokens(effectiveBrowserTheme);
  // Head bar & nav bar remain strictly hidden on Spectator's live phone until Magician ends trick
  const showMaskedChrome = simulated;

  const maskedTopBar = showMaskedChrome ? (
    <ChromeMaskedTopBar
      browserTheme={effectiveBrowserTheme}
      onHomeClick={() => navigateCleanly('https://www.google.com')}
      onAddressBarClick={() => inputRef.current?.focus()}
      onMenuClick={() => navigateCleanly('https://www.google.com')}
    />
  ) : null;

  const maskedBottomBar = showMaskedChrome ? (
    <BrowserMaskedBottomBar
      browserTheme={effectiveBrowserTheme}
      onHomeClick={() => navigateCleanly('https://www.google.com')}
      onMenuClick={() => navigateCleanly('https://www.google.com')}
    />
  ) : null;

  // Option B: Minimal Google New Tab Look (4 shortcuts)
  if (lookMode === 'chrome_google') {
    const quickShortcuts = FAVORITE_SITES.slice(0, 4);
    return (
      <div
        onPointerDown={(e) => {
          if (!simulated && !isFramed && routineLocked) enforceLockGesture(e.target);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`${
          simulated ? 'min-h-[420px] rounded-2xl border border-slate-200 overflow-hidden' : 'min-h-[100dvh]'
        } bg-white text-[#202124] flex flex-col select-none ${browserTokens.rootFontClass}`}
      >
        {maskedTopBar}

        <header className="px-4 py-3 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-4">
            <span className="font-medium text-[#1A73E8] border-b-2 border-[#1A73E8] pb-1">All</span>
            <span>Images</span>
          </div>
          <button
            type="button"
            onClick={() => navigateCleanly('https://www.google.com')}
            aria-label="Google"
            className="w-8 h-8 rounded-full bg-[#1A73E8] text-white flex items-center justify-center text-xs font-medium"
          >
            G
          </button>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center px-5 pb-16">
          <div className="mb-6">
            <GoogleWordmark size="lg" />
          </div>

          <form onSubmit={handleManualSubmit} className="w-full max-w-lg space-y-6">
            <div className={`flex items-center gap-3 px-4 ${browserTokens.searchBarClass}`}>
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
                className="flex-1 text-base text-[#202124] bg-transparent focus:outline-none min-w-0 select-text"
              />
              <Mic className={`w-4 h-4 ${browserTokens.micColorClass} shrink-0`} />
            </div>

            <div className="grid grid-cols-4 gap-3 pt-1">
              {quickShortcuts.map((site) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => handleIconTap(site)}
                  className="flex flex-col items-center gap-2 py-1 active:scale-95 transition-transform"
                >
                  <FavoriteSiteIcon id={site.id} frameClass={browserTokens.iconFrameClass} />
                  <span className="text-[12px] text-[#5F6368] truncate max-w-[70px]">
                    {site.label}
                  </span>
                </button>
              ))}
            </div>
          </form>
        </main>

        {maskedBottomBar}
      </div>
    );
  }

  const activeSiteObj = FAVORITE_SITES.find((s) => s.id === selectedSite) || FAVORITE_SITES[0];

  // Default: Google + Search Google or type a URL + 9 Shortcuts (Device-matched browser UI)
  return (
    <div
      onPointerDown={(e) => {
        if (!simulated && !isFramed && routineLocked) enforceLockGesture(e.target);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`${
        simulated ? 'rounded-2xl border border-slate-200 overflow-hidden' : 'min-h-[100dvh]'
      } bg-white text-[#202124] flex flex-col select-none ${browserTokens.rootFontClass}`}
    >
      {maskedTopBar}

      <div className="w-full max-w-2xl mx-auto pt-5 sm:pt-8 flex-1">
        <header className="text-center pb-4 flex items-center justify-center">
          <GoogleWordmark />
        </header>

        <div className="px-4 pb-4 border-b border-[#EBEBEB] flex items-center gap-1.5">
          <form
            onSubmit={handleManualSubmit}
            className={`flex-1 px-4 flex items-center gap-3 transition-colors ${browserTokens.searchBarClass}`}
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
              placeholder={
                selectedSite === 'google'
                  ? 'Search Google or type a URL'
                  : `Search ${activeSiteObj.label}`
              }
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 bg-transparent text-[16px] text-[#202124] placeholder:text-[#9AA0A6] focus:outline-none min-w-0 select-text"
            />
            {searchInput.length > 0 ? (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear"
                className="w-7 h-7 rounded-full text-[#9AA0A6] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <Mic className={`w-4 h-4 ${browserTokens.micColorClass} shrink-0`} />
            )}
          </form>

          <button
            type="button"
            onClick={() => navigateCleanly('https://www.google.com')}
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
                <FavoriteSiteIcon id={site.id} frameClass={browserTokens.iconFrameClass} />
                <span className="text-[13px] font-normal text-[#7A7E83] leading-tight truncate max-w-[78px]">
                  {site.label}
                </span>
              </button>
            ))}
          </div>
        </main>
      </div>

      {maskedBottomBar}
    </div>
  );
}
