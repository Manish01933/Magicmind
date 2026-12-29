import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Film, Headphones, Layers, Tv } from 'lucide-react';
import {
  VESPER_DEFAULT_CUSTOM_LISTS,
  VESPER_DEFAULT_ITEMS,
  type VesperCategoryId,
  type VesperCustomList,
  type VesperItem,
} from '../lib/vesperData.ts';
import {
  loadCachedCustomLists,
  loadCachedVesperConfig,
  saveCachedCustomLists,
  saveCachedPeek,
} from '../lib/vesperStore.ts';
import type {
  VesperCandidate,
  VesperConfig,
  VesperPeekEntry,
} from '../server/vesperHub.ts';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface VesperStatsSpectatorProps {
  slug?: string;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const CATEGORIES: Array<{ id: VesperCategoryId; label: string; icon: React.ReactNode }> = [
  { id: 'music', label: 'Music', icon: <Headphones className="w-4 h-4" /> },
  { id: 'movies', label: 'Movies', icon: <Film className="w-4 h-4" /> },
  { id: 'tv', label: 'TV Shows', icon: <Tv className="w-4 h-4" /> },
  { id: 'books', label: 'Books', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'custom', label: 'Lists', icon: <Layers className="w-4 h-4" /> },
];

export function VesperStatsSpectator({ slug = '' }: VesperStatsSpectatorProps) {
  const [category, setCategory] = useState<VesperCategoryId>(() => {
    const cached = loadCachedVesperConfig();
    return cached.defaultCategory || 'music';
  });
  const [customLists, setCustomLists] = useState<VesperCustomList[]>(() =>
    loadCachedCustomLists()
  );
  const [activeCustomListId, setActiveCustomListId] = useState<string>(
    () => loadCachedCustomLists()[0]?.id || VESPER_DEFAULT_CUSTOM_LISTS[0].id
  );
  const [fallbackMode, setFallbackMode] = useState<'none' | 'page_split' | 'subtle_filter'>('page_split');
  const [pageIdx, setPageIdx] = useState(0);
  const [offlineMode, setOfflineMode] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dwellRef = useRef<Map<string, { ms: number; subtitle: string; title: string }>>(new Map());
  const lastSendRef = useRef<number>(0);
  const activePeekTitleRef = useRef<string>('');
  const categoryRef = useRef<VesperCategoryId>(category);
  categoryRef.current = category;
  const offlineRef = useRef<boolean>(offlineMode);
  offlineRef.current = offlineMode;

  // Neutral browser title matching a real stats website
  useEffect(() => {
    document.title = 'PulseStats — Live Streaming Trends';
  }, []);

  const { registerTap: registerExitTap } = useTripleTapDetector(() => {
    exitEdgeFullscreen();
    window.location.replace('https://www.google.com');
  });

  // Load config & custom lists + open WS
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/vesper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: { config?: Partial<VesperConfig>; customLists?: VesperCustomList[] } | null
        ) => {
          if (cancelled || !d) return;
          if (d.config?.defaultCategory) setCategory(d.config.defaultCategory);
          if (d.config?.fallbackMode) setFallbackMode(d.config.fallbackMode);
          if (typeof d.config?.offlineMode === 'boolean') setOfflineMode(d.config.offlineMode);
          if (Array.isArray(d.customLists) && d.customLists.length > 0) {
            setCustomLists(d.customLists);
            saveCachedCustomLists(d.customLists);
            setActiveCustomListId((prev) =>
              d.customLists!.some((l) => l.id === prev) ? prev : d.customLists![0].id
            );
          }
        }
      )
      .catch(() => {});

    const connect = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(buildWsUrl());
        wsRef.current = ws;
      } catch {
        return;
      }
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'vesper:join', role: 'spectator' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: { config?: Partial<VesperConfig>; customLists?: VesperCustomList[] };
          };
          if (msg.type === 'vesper:state' && msg.state) {
            if (msg.state.config?.fallbackMode) setFallbackMode(msg.state.config.fallbackMode);
            if (typeof msg.state.config?.offlineMode === 'boolean') {
              setOfflineMode(msg.state.config.offlineMode);
            }
            if (Array.isArray(msg.state.customLists) && msg.state.customLists.length > 0) {
              setCustomLists(msg.state.customLists);
              saveCachedCustomLists(msg.state.customLists);
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 2500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const activeCustomList = useMemo(
    () => customLists.find((l) => l.id === activeCustomListId) || customLists[0],
    [customLists, activeCustomListId]
  );

  const visibleItems: VesperItem[] = useMemo(() => {
    let base: VesperItem[];
    if (category === 'custom' && activeCustomList) {
      const palette = ['#1E3A5F', '#7F1D1D', '#14532D', '#4C1D95', '#9A3412', '#0E7490'];
      base = activeCustomList.items.map((name, i) => ({
        id: `${activeCustomList.id}-${i}`,
        category: 'custom',
        title: name,
        subtitle: activeCustomList.name,
        meta: `#${i + 1} Trending`,
        accent: palette[i % palette.length],
        metric: `${(42 - (i % 18)) * 2.1}`.slice(0, 4) + 'K searches',
      }));
    } else {
      base = VESPER_DEFAULT_ITEMS.filter((it) => it.category === category);
    }

    if (fallbackMode === 'page_split' && base.length > 12) {
      const half = Math.ceil(base.length / 2);
      return pageIdx === 0 ? base.slice(0, half) : base.slice(half);
    }
    return base;
  }, [category, activeCustomList, fallbackMode, pageIdx]);

  // Reset dwell when switching categories/pages
  useEffect(() => {
    dwellRef.current.clear();
    cardRefs.current.clear();
    setPageIdx(0);
  }, [category, activeCustomListId]);

  const emitPeek = useCallback(
    (force = false) => {
      const entries = Array.from(dwellRef.current.values()).sort((a, b) => b.ms - a.ms);
      if (entries.length === 0) return;

      const top = entries[0];
      if (!force && top.ms < 700) return;
      const now = Date.now();
      if (!force && now - lastSendRef.current < 1200 && top.title === activePeekTitleRef.current) {
        return;
      }

      lastSendRef.current = now;
      activePeekTitleRef.current = top.title;

      const totalMs = Math.max(1, entries.slice(0, 5).reduce((s, e) => s + e.ms, 0));
      const candidates: VesperCandidate[] = entries.slice(0, 4).map((e) => ({
        title: e.title,
        subtitle: e.subtitle,
        score: Math.min(99, Math.round((e.ms / totalMs) * 100)),
        dwellMs: Math.round(e.ms),
      }));

      const payload: Omit<VesperPeekEntry, 'id' | 'timestamp' | 'distanceHint'> = {
        source: 'stats',
        category: categoryRef.current,
        slug,
        label:
          categoryRef.current === 'custom' && activeCustomList
            ? `Stats · ${activeCustomList.name}${slug ? ` · ${slug}` : ''}`
            : `Stats · ${categoryRef.current}${slug ? ` · ${slug}` : ''}`,
        topItem: top.title,
        topSubtitle: top.subtitle,
        candidates,
      };

      // Always cache locally for zero-latency Offline Mode
      saveCachedPeek({
        ...payload,
        id: `local-${now}`,
        timestamp: now,
        distanceHint: offlineRef.current ? 'Offline local' : 'Nearby session',
      });

      if (offlineRef.current) return;

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'vesper:peek', ...payload }));
      } else {
        fetch('/api/vesper/peek', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }
    },
    [slug, activeCustomList]
  );

  // Zero-process dwell tracker: measures which card sits closest to vertical center while spectator simply looks
  useEffect(() => {
    const tickMs = 250;
    const itemById = new Map(visibleItems.map((it) => [it.id, it]));

    const timer = setInterval(() => {
      const vh = window.innerHeight || 700;
      const centerY = vh * 0.48;
      let bestId: string | null = null;
      let bestDist = Infinity;

      for (const [id, el] of cardRefs.current.entries()) {
        if (!el || !itemById.has(id)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 80 || rect.top > vh - 40) continue;
        const elCenter = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(elCenter - centerY);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = id;
        }
      }

      if (bestId) {
        const it = itemById.get(bestId)!;
        const prev = dwellRef.current.get(bestId) || {
          ms: 0,
          title: it.title,
          subtitle: it.subtitle,
        };
        prev.ms += tickMs;
        dwellRef.current.set(bestId, prev);
        emitPeek(false);
      }
    }, tickMs);

    return () => clearInterval(timer);
  }, [visibleItems, emitPeek]);

  // Notice: spectator NEVER needs to tap a card; if they happen to tap a card, it silently prioritizes it
  const registerCardRef = (id: string) => (el: HTMLDivElement | null) => {
    if (el) cardRefs.current.set(id, el);
    else cardRefs.current.delete(id);
  };

  return (
    <div
      className="min-h-[100dvh] bg-[#0B0F17] text-slate-100"
      onPointerDown={() => requestEdgeFullscreen()}
    >
      <header
        className="sticky top-0 z-20 bg-[#0B0F17]/95 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 py-3.5 space-y-3"
        onPointerDown={(e) => {
          const el = e.target as HTMLElement | null;
          if (!el?.closest('button, a')) registerExitTap(e.clientX, e.clientY);
        }}
      >
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h1 className="text-lg font-semibold tracking-tight text-white">
              PulseStats
            </h1>
            <p className="text-[11px] text-slate-400">
              Global live trends · Updated just now
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live
          </span>
        </div>

        <nav className="max-w-4xl mx-auto flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition shrink-0 ${
                  active
                    ? 'bg-white text-slate-950'
                    : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {c.icon}
                <span>{c.label}</span>
              </button>
            );
          })}
        </nav>

        {category === 'custom' && customLists.length > 0 && (
          <div className="max-w-4xl mx-auto flex items-center gap-2 overflow-x-auto pb-0.5">
            {customLists.map((list) => {
              const active = list.id === activeCustomList?.id;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setActiveCustomListId(list.id)}
                  className={`text-xs whitespace-nowrap pb-1 border-b-2 transition ${
                    active
                      ? 'text-white border-amber-400 font-medium'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  {list.name}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-20">
        <p className="text-xs text-slate-400">
          Browse freely and silently think of any one entry below.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleItems.map((it, idx) => (
            <div
              key={it.id}
              ref={registerCardRef(it.id)}
              onClick={() => {
                // If a spectator happens to touch one card, record strong dwell without visibly selecting it
                dwellRef.current.set(it.id, {
                  ms: 99999,
                  title: it.title,
                  subtitle: it.subtitle,
                });
                emitPeek(true);
              }}
              className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800/80 select-none"
            >
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-semibold text-sm shrink-0"
                style={{ backgroundColor: it.accent }}
              >
                {String(idx + 1 + pageIdx * 10).padStart(2, '0')}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <h2 className="text-[15px] font-semibold text-white truncate">
                  {it.title}
                </h2>
                <p className="text-xs text-slate-400 truncate">
                  {it.subtitle} · {it.meta}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400 shrink-0 hidden sm:inline">
                {it.metric}
              </span>
            </div>
          ))}
        </div>

        {fallbackMode === 'page_split' && (
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPageIdx(0)}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition ${
                pageIdx === 0
                  ? 'bg-white text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Top Trending
            </button>
            <button
              type="button"
              onClick={() => setPageIdx(1)}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition ${
                pageIdx === 1
                  ? 'bg-white text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              More Results
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
