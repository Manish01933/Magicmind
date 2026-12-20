import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Hash,
  Lock,
  Mic,
  MoreVertical,
  Power,
  QrCode,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AmazonRegion,
  BrowserTheme,
  NumberForceConfig,
  NumberForceTiming,
  ResolvedBrowserTheme,
  SpectatorLookMode,
  SyncHubPublicState,
  SyncRevealTargetMode,
} from '../server/syncRevealHub.ts';
import {
  FAVORITE_SITES,
  FavoriteSiteIcon,
  type FavoriteSiteConfig,
} from './FavoriteSiteIcons.tsx';
import {
  GoogleWordmark,
  detectDeviceBrowserThemeAsync,
  detectDeviceBrowserThemeSync,
  getBrowserVisualTokens,
} from './ChromeSharedUI.tsx';
import { SyncSpectatorReceiver } from './SyncSpectatorReceiver.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function saveBoolPref(key: string, val: boolean) {
  try {
    window.localStorage.setItem(key, val ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

interface FavoritesBrowserMagicianProps {
  onBackToLauncher?: () => void;
  onSwitchToCalc?: () => void;
}

export function FavoritesBrowserMagician({
  onBackToLauncher,
  onSwitchToCalc,
}: FavoritesBrowserMagicianProps = {}) {
  const [query, setQuery] = useState('');
  const [selectedSite, setSelectedSite] = useState<FavoriteSiteConfig['id']>('google');
  const [googleUsesImages, setGoogleUsesImages] = useState<boolean>(() =>
    loadBoolPref('fav_google_images', false)
  );
  const [openOnMyPhone, setOpenOnMyPhone] = useState<boolean>(() =>
    loadBoolPref('fav_open_local', true)
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showSimulator, setShowSimulator] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [justPushed, setJustPushed] = useState(false);
  const [framedResultUrl, setFramedResultUrl] = useState<string | null>(null);
  const isFramed =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });
  const [openrouterActive, setOpenrouterActive] = useState(false);
  const [aiModel, setAiModel] = useState<string | null>(null);

  const [hubState, setHubState] = useState<SyncHubPublicState>({
    armed: true,
    aiSmartFix: true,
    mode: 'google',
    amazonRegion: 'amazon.in',
    spectatorLook: 'favorites',
    browserTheme: 'auto',
    numberForce: {
      enabled: false,
      targetNumber: '1408',
      forceTiming: 'on_submit',
      autoDisarm: true,
      singlePhoneForce: false,
    },
    spectatorCount: 0,
    routineLocked: true,
    lastTrigger: null,
    history: [],
  });
  const [forceTargetDraft, setForceTargetDraft] = useState('1408');
  const [localBrowserTheme, setLocalBrowserTheme] = useState<ResolvedBrowserTheme>(() =>
    detectDeviceBrowserThemeSync()
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const targetSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Strict Bar + Nav + WakeLock (starts locked; unlocks ONLY after 3-tap or 5-second continuous hold)
  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const controlsUnlockedRef = useRef(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const unlockHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !controlsUnlocked && !showSimulator && !isFramed,
    historyKey: 'webLocked',
  });

  const syncRemoteLock = useCallback((locked: boolean) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'sync:set_lock', locked }));
    }
    fetch('/api/sync/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked }),
    }).catch(() => {});
  }, []);

  const clearUnlockHold = useCallback(() => {
    unlockStartRef.current = null;
    if (unlockHoldTimerRef.current) {
      clearTimeout(unlockHoldTimerRef.current);
      unlockHoldTimerRef.current = null;
    }
  }, []);

  const unlockRoutine = useCallback(() => {
    clearUnlockHold();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([22, 35, 22]);
    }
    setControlsUnlocked(true);
    exitEdgeFullscreen();
    syncRemoteLock(false);
  }, [clearUnlockHold, syncRemoteLock]);

  const relockRoutine = useCallback(() => {
    setControlsUnlocked(false);
    setMenuOpen(false);
    requestEdgeFullscreen();
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockRoutine);

  useEffect(() => {
    let active = true;
    void detectDeviceBrowserThemeAsync().then((refined) => {
      if (active) setLocalBrowserTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  const spectatorUrl = useMemo(() => {
    return `${publicOrigin.replace(/\/+$/, '')}/s`;
  }, [publicOrigin]);

  const shortDisplayUrl = useMemo(() => {
    return spectatorUrl.replace(/^https?:\/\//i, '');
  }, [spectatorUrl]);

  useEffect(() => {
    document.title = 'Google';
    syncRemoteLock(true);
    return () => {
      clearUnlockHold();
    };
  }, [clearUnlockHold, syncRemoteLock]);

  useEffect(() => {
    const onWinPointerMove = (ev: PointerEvent) => {
      const start = unlockStartRef.current;
      if (start && ev.pointerId === start.pointerId) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 16) {
          clearUnlockHold();
        }
      }
    };
    const onWinPointerEnd = (ev: PointerEvent) => {
      if (unlockStartRef.current?.pointerId === ev.pointerId) {
        clearUnlockHold();
      }
    };
    window.addEventListener('pointermove', onWinPointerMove);
    window.addEventListener('pointerup', onWinPointerEnd);
    window.addEventListener('pointercancel', onWinPointerEnd);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerEnd);
      window.removeEventListener('pointercancel', onWinPointerEnd);
    };
  }, [clearUnlockHold]);

  // Resolve public domain (e.g. https://m01.in) and AI status
  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const currentHost = window.location.hostname;
        const isLocalOrPreview =
          currentHost === 'localhost' ||
          currentHost === '127.0.0.1' ||
          currentHost.endsWith('.run.app');
        if (data.publicUrl && isLocalOrPreview) {
          setPublicOrigin(data.publicUrl.replace(/\/+$/, ''));
        } else {
          setPublicOrigin(window.location.origin);
        }
      })
      .catch(() => {
        // fallback to window.location.origin
      });

    fetch('/api/ai/status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { openrouterConfigured?: boolean; model?: string | null } | null) => {
        if (!active || !data) return;
        setOpenrouterActive(Boolean(data.openrouterConfigured));
        setAiModel(data.model || null);
      })
      .catch(() => {
        // ignore
      });

    return () => {
      active = false;
    };
  }, []);

  // Real-time WebSocket connection to SyncRevealHub
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const fetchInitial = async () => {
      try {
        const res = await fetch('/api/sync/state', { cache: 'no-store' });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as SyncHubPublicState;
          if (data && Array.isArray(data.history)) {
            setHubState(data);
          }
        }
      } catch {
        // retry via WS
      }
    };
    void fetchInitial();

    const connect = () => {
      if (cancelled) return;
      const existing = wsRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'sync:join', role: 'magician' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: SyncHubPublicState;
          };
          if (msg.type === 'sync:state' && msg.state) {
            setHubState(msg.state);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const onPageShow = () => {
      if (cancelled) return;
      setSubmitting(false);
      void fetchInitial();
      connect();
    };
    const onVisibilityWake = () => {
      if (!cancelled && document.visibilityState === 'visible') {
        void fetchInitial();
        connect();
      }
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibilityWake);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibilityWake);
      wsRef.current?.close();
    };
  }, []);

  // Generate QR lazily when magician opens QR inside ⋮ menu
  useEffect(() => {
    if (!showQr || !menuOpen) return;
    let active = true;
    QRCode.toDataURL(spectatorUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [showQr, menuOpen, spectatorUrl]);

  // Keep local target draft synced when server broadcasts updates
  useEffect(() => {
    const serverTarget = hubState.numberForce?.targetNumber;
    if (typeof serverTarget === 'string') {
      setForceTargetDraft((prev) => (prev === serverTarget ? prev : serverTarget));
    }
  }, [hubState.numberForce?.targetNumber]);

  const updateConfig = useCallback(
    async (patch: {
      armed?: boolean;
      aiSmartFix?: boolean;
      mode?: SyncRevealTargetMode;
      amazonRegion?: AmazonRegion;
      spectatorLook?: SpectatorLookMode;
      browserTheme?: BrowserTheme;
      numberForce?: Partial<NumberForceConfig>;
    }) => {
      setHubState((prev) => ({
        ...prev,
        armed: patch.armed ?? prev.armed,
        aiSmartFix: patch.aiSmartFix ?? prev.aiSmartFix,
        mode: patch.mode ?? prev.mode,
        amazonRegion: patch.amazonRegion ?? prev.amazonRegion,
        spectatorLook: patch.spectatorLook ?? prev.spectatorLook,
        browserTheme: patch.browserTheme ?? prev.browserTheme,
        numberForce: patch.numberForce
          ? { ...prev.numberForce, ...patch.numberForce }
          : prev.numberForce,
      }));
      try {
        const res = await fetch('/api/sync/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = (await res.json()) as SyncHubPublicState | { state?: SyncHubPublicState };
          const next = 'state' in data && data.state ? data.state : (data as SyncHubPublicState);
          if (next && Array.isArray(next.history)) {
            setHubState(next);
          }
        }
      } catch {
        // ignore
      }
    },
    []
  );

  const handleForceTargetInputChange = (val: string) => {
    const cleaned = val.slice(0, 40);
    setForceTargetDraft(cleaned);
    if (targetSyncTimerRef.current) clearTimeout(targetSyncTimerRef.current);
    targetSyncTimerRef.current = setTimeout(() => {
      void updateConfig({ numberForce: { targetNumber: cleaned.trim() || '1408' } });
    }, 280);
  };

  const applyPresetTarget = (val: string) => {
    if (targetSyncTimerRef.current) clearTimeout(targetSyncTimerRef.current);
    setForceTargetDraft(val);
    void updateConfig({ numberForce: { targetNumber: val, enabled: true } });
  };

  const resolveModeForSite = (siteId: FavoriteSiteConfig['id']): SyncRevealTargetMode => {
    if (siteId === 'google' && googleUsesImages) {
      return 'google_images';
    }
    return siteId;
  };

  const executeRemoteSearch = async (siteId: FavoriteSiteConfig['id'], rawText: string) => {
    const clean = rawText.trim();
    if (!clean || submitting) return;

    const targetMode = resolveModeForSite(siteId);
    setSubmitting(true);
    setFramedResultUrl(null);

    try {
      const res = await fetch('/api/sync/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: targetMode,
          query: clean,
          amazonRegion: hubState.amazonRegion,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          trigger?: { targetUrl?: string };
          localTargetUrl?: string | null;
          state?: SyncHubPublicState;
        };
        if (data.state && Array.isArray(data.state.history)) {
          setHubState(data.state);
        }

        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([35]);
        }

        const localUrl = data.localTargetUrl || data.trigger?.targetUrl;
        if (openOnMyPhone && localUrl && /^https:\/\//i.test(localUrl)) {
          if (isFramed) {
            // Never navigate inside an iframe (Google/Amazon/YouTube block framing with X-Frame-Options)
            setFramedResultUrl(localUrl);
            setQuery('');
            setJustPushed(true);
            setTimeout(() => setJustPushed(false), 2200);
            inputRef.current?.blur();
            return;
          }
          // Exit fullscreen cleanly, then open real Google/Amazon/YouTube result so Back returns cleanly
          exitEdgeFullscreen();
          window.location.href = localUrl;
          return;
        }

        // Silent mode: stay on Google screen, clear search box cleanly
        setQuery('');
        setJustPushed(true);
        setTimeout(() => setJustPushed(false), 1800);
        inputRef.current?.blur();
      } else if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(
          JSON.stringify({
            type: 'sync:trigger',
            mode: targetMode,
            query: clean,
            amazonRegion: hubState.amazonRegion,
          })
        );
        setQuery('');
        setJustPushed(true);
        setTimeout(() => setJustPushed(false), 1800);
      }
    } catch {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(
          JSON.stringify({
            type: 'sync:trigger',
            mode: targetMode,
            query: clean,
            amazonRegion: hubState.amazonRegion,
          })
        );
        setQuery('');
        setJustPushed(true);
        setTimeout(() => setJustPushed(false), 1800);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQueryChange = (nextVal: string) => {
    const nf = hubState.numberForce;
    const target = (nf?.targetNumber || '').trim();
    if (nf?.enabled && nf.forceTiming === 'keystroke_mask' && target.length > 0) {
      if (nextVal.length === 0) {
        setQuery('');
      } else if (nextVal.length < query.length) {
        setQuery(target.slice(0, nextVal.length));
      } else {
        setQuery(target.slice(0, Math.min(nextVal.length, target.length)));
      }
      return;
    }
    setQuery(nextVal);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    void executeRemoteSearch(selectedSite, query);
  };

  const handleSiteTap = (site: FavoriteSiteConfig) => {
    setSelectedSite(site.id);
    if (query.trim().length > 0) {
      // Spectator typed a thought and tapped this platform icon -> instant remote sync!
      void executeRemoteSearch(site.id, query);
    } else {
      // Spectator tapped a platform first -> focus search box so they type their thought
      inputRef.current?.focus();
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spectatorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await fetch('/api/sync/clear', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as SyncHubPublicState;
        if (data && Array.isArray(data.history)) {
          setHubState(data);
        }
      }
    } catch {
      // ignore
    }
  };

  const activeSiteObj = FAVORITE_SITES.find((s) => s.id === selectedSite) || FAVORITE_SITES[0];
  const effectiveBrowserTheme: ResolvedBrowserTheme =
    hubState.browserTheme === 'auto' ? localBrowserTheme : hubState.browserTheme;
  const browserTokens = getBrowserVisualTokens(effectiveBrowserTheme);

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-web-unlocked-bar="true"]')) return;

    if (!controlsUnlockedRef.current) {
      enforceLockGesture(target);
    }

    if (
      !controlsUnlockedRef.current &&
      e.isPrimary &&
      (!target?.closest('input, textarea, select, button, a, form') ||
        Boolean(target?.closest('[data-unlock-hold-target="true"]')) ||
        e.clientY < (window.innerHeight || 1) * 0.25)
    ) {
      if (registerUnlockTripleTap(e.clientX, e.clientY)) {
        return;
      }
      clearUnlockHold();
      unlockStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      unlockHoldTimerRef.current = setTimeout(() => {
        unlockRoutine();
      }, 5000);
    }
  };

  return (
    <div
      onPointerDown={handleSurfacePointerDown}
      onContextMenu={(e) => e.preventDefault()}
      className={`min-h-[100dvh] bg-white text-[#202124] flex flex-col select-none ${browserTokens.rootFontClass}`}
    >
      {/* Unlocked Discreet Navigation Bar (ONLY visible after 3-tap or 5-second continuous hold) */}
      {controlsUnlocked && (
        <div
          data-web-unlocked-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={() => {
              exitEdgeFullscreen();
              syncRemoteLock(false);
              onBackToLauncher?.();
            }}
            className="min-h-[40px] px-3 rounded-full bg-slate-100 active:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={relockRoutine}
              className="min-h-[40px] px-3 rounded-full bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Hide Bar</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Remote settings"
              className="min-w-[40px] min-h-[40px] rounded-full bg-slate-100 active:bg-slate-200 flex items-center justify-center text-slate-700 relative"
            >
              <MoreVertical className="w-4 h-4" />
              {(hubState.spectatorCount > 0 || justPushed) && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 absolute bottom-2 right-2" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Authentic Mobile Browser "Google" Top Area */}
      <div className="w-full max-w-2xl mx-auto pt-5 sm:pt-8 flex-1">
        <header className="text-center pb-4 flex items-center justify-center">
          <GoogleWordmark />
        </header>

        {/* Search Pill + Locked 3-Dots Icon */}
        <div className="px-4 pb-4 border-b border-[#EBEBEB] flex items-center gap-1.5">
          <form
            onSubmit={handleSearchSubmit}
            className={`flex-1 px-4 flex items-center gap-3 transition-colors ${browserTokens.searchBarClass}`}
          >
            <button
              type="submit"
              aria-label="Search"
              className="text-[#9AA0A6] hover:text-[#5F6368] flex items-center justify-center shrink-0"
            >
              <Search className="w-5 h-5" />
            </button>

            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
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

            {query.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="w-7 h-7 rounded-full text-[#9AA0A6] hover:text-[#5F6368] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <Mic className={`w-4 h-4 ${browserTokens.micColorClass} shrink-0`} />
            )}
          </form>

          {/* Discreet 3-Vertical-Dots Browser Menu — Strictly Locked until 5s Hold unlocks controls */}
          <button
            type="button"
            data-unlock-hold-target="true"
            onClick={(e) => {
              e.stopPropagation();
              if (!controlsUnlocked) return;
              setMenuOpen(true);
            }}
            aria-label="Browser menu"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#5F6368] hover:text-[#202124] rounded-full active:bg-slate-100 relative shrink-0"
          >
            <MoreVertical className="w-5 h-5" />
            {controlsUnlocked && (hubState.spectatorCount > 0 || justPushed) && (
              <span
                className={`w-1.5 h-1.5 rounded-full absolute bottom-2 right-2.5 ${
                  justPushed ? 'bg-emerald-500' : 'bg-emerald-500/80'
                }`}
              />
            )}
          </button>
        </div>

        {isFramed && framedResultUrl && (
          <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-700">
            <span className="truncate">Sent to spectator (/s). Preview blocked inside frame:</span>
            <a
              href={framedResultUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>Open</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* 4-Column Favorites Brand Grid */}
        <main className="px-3 sm:px-6 pt-7 pb-12">
          <div className="grid grid-cols-4 gap-y-7 gap-x-2 sm:gap-x-6">
            {FAVORITE_SITES.map((site) => {
              const isSelected = selectedSite === site.id;
              return (
                <button
                  key={site.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSiteTap(site)}
                  className="flex flex-col items-center gap-2.5 py-1 rounded-2xl active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4]/40"
                >
                  <div
                    className={`p-0.5 transition-shadow ${
                      isSelected && query.length === 0
                        ? browserTokens.activeIconRingClass
                        : ''
                    }`}
                  >
                    <FavoriteSiteIcon id={site.id} frameClass={browserTokens.iconFrameClass} />
                  </div>
                  <span className="text-[13px] font-normal text-[#7A7E83] leading-tight truncate max-w-[78px]">
                    {site.label}
                  </span>
                </button>
              );
            })}
          </div>
        </main>
      </div>

      {/* Hidden Magician Control Drawer (Only opens after 5s hold unlocks bar) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-end sm:items-center justify-center"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Remote Sync Settings</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator ${
                        hubState.spectatorCount === 1 ? 'Phone' : 'Phones'
                      } Connected Live`
                    : 'Waiting for spectator phone to open link'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Trick Switcher + Re-lock */}
            <div className="grid grid-cols-3 gap-2">
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    exitEdgeFullscreen();
                    syncRemoteLock(false);
                    onBackToLauncher();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Tricks</span>
                </button>
              )}
              {onSwitchToCalc && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    requestEdgeFullscreen();
                    onSwitchToCalc();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span>Calculator</span>
                </button>
              )}
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Spectator Remote Clone Link */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Phone Link (Chrome Clone)
                </span>
                <span
                  className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                    hubState.spectatorCount > 0 ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      hubState.spectatorCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                  {hubState.spectatorCount > 0 ? 'Connected' : 'Offline'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-mono-tabular text-sm font-semibold text-slate-900 truncate">
                    {shortDisplayUrl}
                  </span>
                  <a
                    href="/s"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  aria-label="Show QR code"
                  className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shrink-0 ${
                    showQr
                      ? 'bg-blue-50 border-blue-300 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Open <span className="font-mono-tabular text-slate-700">{shortDisplayUrl}</span> on
                the spectator’s phone (Incognito leaves zero Chrome History). Double-tap empty space
                or the Google logo on either phone to toggle fullscreen{' '}
                <span className="font-mono-tabular text-slate-700">google.com</span> bar (single tap
                on search/icons stays normal). When redirected, pressing Back skips{' '}
                <span className="font-mono-tabular">{shortDisplayUrl}</span>.
              </p>

              {showQr && qrDataUrl && (
                <div className="pt-2 flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator phone"
                    className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}
            </div>

            {/* Settings Controls */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              {/* Spectator Browser Type (Auto-matched to Spectator's Phone) */}
              <div className="space-y-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Browser Style</p>
                  <p className="text-[11px] text-slate-500">
                    {hubState.browserTheme === 'auto'
                      ? 'Auto matches each phone’s own browser (Safari, Samsung, Mi, OnePlus, Chrome)'
                      : 'Forces this browser style on both Magician & Spectator phones'}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  {(
                    [
                      { id: 'auto', label: 'Auto (Phone)' },
                      { id: 'safari', label: 'iPhone Safari' },
                      { id: 'samsung', label: 'Samsung' },
                      { id: 'xiaomi', label: 'Xiaomi' },
                      { id: 'oneplus', label: 'OnePlus' },
                      { id: 'android', label: 'Chrome Android' },
                    ] as { id: BrowserTheme; label: string }[]
                  ).map((bt) => (
                    <button
                      key={bt.id}
                      type="button"
                      onClick={() => void updateConfig({ browserTheme: bt.id })}
                      className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors truncate ${
                        hubState.browserTheme === bt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {bt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spectator Chrome Clone Look */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Spectator Screen (/s)</p>
                  <p className="text-[11px] text-slate-500">Choose Google layout on spectator phone</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => void updateConfig({ spectatorLook: 'favorites' })}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      hubState.spectatorLook === 'favorites'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Google + Icons
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateConfig({ spectatorLook: 'chrome_google' })}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      hubState.spectatorLook === 'chrome_google'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Minimal Google
                  </button>
                </div>
              </div>

              {/* Google Search vs Google Images */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Google Icon Opens</p>
                  <p className="text-[11px] text-slate-500">Choose web search or Google Images</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setGoogleUsesImages(false);
                      saveBoolPref('fav_google_images', false);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      !googleUsesImages ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Search
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGoogleUsesImages(true);
                      saveBoolPref('fav_google_images', true);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      googleUsesImages ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Images
                  </button>
                </div>
              </div>

              {/* Magician phone behavior after search */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">After Search on My Phone</p>
                  <p className="text-[11px] text-slate-500">Open real page here too, or reset silently</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenOnMyPhone(true);
                      saveBoolPref('fav_open_local', true);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      openOnMyPhone ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Open Site
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenOnMyPhone(false);
                      saveBoolPref('fav_open_local', false);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      !openOnMyPhone ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Stay Here
                  </button>
                </div>
              </div>

              {/* Amazon Store */}
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-800">Amazon Store</p>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['amazon.in', 'amazon.com', 'amazon.co.uk'] as AmazonRegion[]).map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => void updateConfig({ amazonRegion: reg })}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors ${
                        hubState.amazonRegion === reg
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {reg.replace('amazon.', '')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Armed + OpenRouter Auto-Fix toggles */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void updateConfig({ armed: !hubState.armed })}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    hubState.armed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{hubState.armed ? 'Link Armed' : 'Disarmed'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void updateConfig({ aiSmartFix: !hubState.aiSmartFix })}
                  title={
                    openrouterActive
                      ? `OpenRouter active (${aiModel || 'auto'})`
                      : 'Set OPENROUTER_API_KEY in Railway Variables to enable typo fix'
                  }
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    openrouterActive && hubState.aiSmartFix
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {openrouterActive
                      ? hubState.aiSmartFix
                        ? 'AI Fix On'
                        : 'AI Fix Off'
                      : 'OpenRouter Ready'}
                  </span>
                </button>
              </div>
            </div>

            {/* Covert PIN, Birthday & Number Mind-Reading Force */}
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                    <p className="text-xs font-semibold text-slate-900">
                      Number Force (PIN / Birthday)
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {hubState.numberForce.enabled
                      ? `Active · Target: ${forceTargetDraft || hubState.numberForce.targetNumber}`
                      : 'Off · Normal Google search active'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void updateConfig({
                      numberForce: {
                        enabled: !hubState.numberForce.enabled,
                        targetNumber: forceTargetDraft.trim() || '1408',
                      },
                    })
                  }
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold shrink-0 transition-colors ${
                    hubState.numberForce.enabled
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {hubState.numberForce.enabled ? 'Force ON' : 'Force OFF'}
                </button>
              </div>

              <div className="space-y-2.5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80">
                <div className="space-y-1.5">
                  <label
                    htmlFor="number-force-target"
                    className="block text-[11px] font-medium text-slate-600"
                  >
                    Secret Target PIN, Birthday, or Number
                  </label>
                  <input
                    id="number-force-target"
                    type="text"
                    value={forceTargetDraft}
                    onChange={(e) => handleForceTargetInputChange(e.target.value)}
                    onBlur={() =>
                      void updateConfig({
                        numberForce: { targetNumber: forceTargetDraft.trim() || '1408' },
                      })
                    }
                    placeholder="e.g. 1408 or 14/08/1998"
                    autoComplete="off"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const pin = String(Math.floor(1000 + Math.random() * 9000));
                      applyPresetTarget(pin);
                    }}
                    className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Random PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetTarget('14/08/1998')}
                    className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Birthday
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setForceTargetDraft('');
                      void updateConfig({ numberForce: { enabled: false, targetNumber: '' } });
                    }}
                    className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Clear
                  </button>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">Force Mode</span>
                    <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                      {(
                        [
                          { id: 'on_submit', label: 'Force on Submit' },
                          { id: 'keystroke_mask', label: 'Keystroke Mask' },
                        ] as { id: NumberForceTiming; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            void updateConfig({ numberForce: { forceTiming: opt.id } })
                          }
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                            hubState.numberForce.forceTiming === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {hubState.numberForce.forceTiming === 'keystroke_mask'
                      ? 'Every tap in Google search silently types the next digit of your target number (best for 1-phone blind typing).'
                      : 'Spectator sees whatever they type normally; when searched, /s (or your phone if enabled) opens your secret target.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      void updateConfig({
                        numberForce: { autoDisarm: !hubState.numberForce.autoDisarm },
                      })
                    }
                    className={`min-h-[44px] px-2.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      hubState.numberForce.autoDisarm
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {hubState.numberForce.autoDisarm ? 'Auto-Off: ON' : 'Auto-Off: OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void updateConfig({
                        numberForce: {
                          singlePhoneForce: !hubState.numberForce.singlePhoneForce,
                        },
                      })
                    }
                    className={`min-h-[44px] px-2.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      hubState.numberForce.singlePhoneForce
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {hubState.numberForce.singlePhoneForce
                      ? '1-Phone Force: ON'
                      : '1-Phone Force: OFF'}
                  </button>
                </div>
              </div>
            </div>

            {/* Recent Synced Searches */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Recent Synced Searches</span>
                {hubState.history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearHistory()}
                    className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {hubState.history.length === 0 ? (
                <p className="text-xs text-slate-400">No searches synced yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {hubState.history.slice(0, 5).map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          {item.query}
                          {item.originalQuery && (
                            <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                              (from &ldquo;{item.originalQuery}&rdquo;)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.mode} ·{' '}
                          {item.deliveredCount > 0
                            ? `Sent to ${item.deliveredCount} phone`
                            : 'Queued'}
                        </p>
                      </div>
                      <a
                        href={item.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-600 hover:underline shrink-0"
                      >
                        Open
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Rehearsal Simulator Toggle */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <button
                type="button"
                onClick={() => setShowSimulator((v) => !v)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>{showSimulator ? 'Hide Spectator Phone Preview' : 'Test Spectator Phone Here'}</span>
              </button>

              {showSimulator && (
                <div className="pt-1">
                  <SyncSpectatorReceiver simulated />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
