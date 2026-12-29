import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { FULL_VESPER_DECK, type VesperCardInfo } from '../lib/vesperData.ts';
import { saveCachedPeek } from '../lib/vesperStore.ts';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface VesperDeckSpectatorProps {
  slug?: string;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function shuffledDeck(): VesperCardInfo[] {
  const arr = [...FULL_VESPER_DECK];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function VesperDeckSpectator({ slug = '' }: VesperDeckSpectatorProps) {
  const [cards, setCards] = useState<VesperCardInfo[]>(() => shuffledDeck());
  const [isShuffling, setIsShuffling] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dwellRef = useRef<Map<string, { ms: number; card: VesperCardInfo }>>(new Map());
  const lastSendRef = useRef<number>(0);

  const { registerTap: registerExitTap } = useTripleTapDetector(() => {
    exitEdgeFullscreen();
    window.location.replace('https://www.google.com');
  });

  useEffect(() => {
    document.title = 'Virtual Deck';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/vesper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { config?: { offlineMode?: boolean } } | null) => {
        if (!cancelled && typeof d?.config?.offlineMode === 'boolean') {
          setOfflineMode(d.config.offlineMode);
        }
      })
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

  const emitDeckPeek = useCallback(
    (force = false) => {
      const entries = Array.from(dwellRef.current.values()).sort((a, b) => b.ms - a.ms);
      if (entries.length === 0) return;
      const top = entries[0];
      if (!force && top.ms < 750) return;
      const now = Date.now();
      if (!force && now - lastSendRef.current < 1200) return;
      lastSendRef.current = now;

      const totalMs = Math.max(1, entries.slice(0, 5).reduce((s, e) => s + e.ms, 0));
      const payload = {
        source: 'deck' as const,
        category: 'cards' as const,
        slug,
        label: `Deck${slug ? ` · ${slug}` : ''}`,
        topItem: `${top.card.rank}${top.card.symbol} (${top.card.rank} of ${top.card.suitName})`,
        topSubtitle: 'Virtual Deck',
        cardCode: top.card.code,
        candidates: entries.slice(0, 4).map((e) => ({
          title: `${e.card.rank}${e.card.symbol}`,
          subtitle: `${e.card.rank} of ${e.card.suitName}`,
          score: Math.min(99, Math.round((e.ms / totalMs) * 100)),
          dwellMs: Math.round(e.ms),
        })),
      };

      saveCachedPeek({
        ...payload,
        id: `local-deck-${now}`,
        timestamp: now,
        distanceHint: offlineMode ? 'Offline local' : 'Nearby session',
      });

      if (offlineMode) return;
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
    [slug, offlineMode]
  );

  useEffect(() => {
    const tickMs = 250;
    const byCode = new Map(cards.map((c) => [c.code, c]));
    const timer = setInterval(() => {
      const vh = window.innerHeight || 700;
      const centerY = vh * 0.5;
      let bestCode: string | null = null;
      let bestDist = Infinity;

      for (const [code, el] of cardRefs.current.entries()) {
        if (!el || !byCode.has(code)) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom < 80 || r.top > vh - 40) continue;
        const dist = Math.abs((r.top + r.bottom) / 2 - centerY);
        if (dist < bestDist) {
          bestDist = dist;
          bestCode = code;
        }
      }

      if (bestCode) {
        const card = byCode.get(bestCode)!;
        const prev = dwellRef.current.get(bestCode) || { ms: 0, card };
        prev.ms += tickMs;
        dwellRef.current.set(bestCode, prev);
        emitDeckPeek(false);
      }
    }, tickMs);

    return () => clearInterval(timer);
  }, [cards, emitDeckPeek]);

  const handleShuffle = () => {
    setIsShuffling(true);
    dwellRef.current.clear();
    cardRefs.current.clear();
    setTimeout(() => {
      setCards(shuffledDeck());
      setIsShuffling(false);
    }, 280);
  };

  return (
    <div
      className="min-h-[100dvh] bg-[#0F2419] text-white"
      onPointerDown={() => requestEdgeFullscreen()}
    >
      <header
        className="sticky top-0 z-20 bg-[#0F2419]/95 backdrop-blur-md border-b border-emerald-900/60 px-4 sm:px-6 py-3.5"
        onPointerDown={(e) => {
          const el = e.target as HTMLElement | null;
          if (!el?.closest('button, a')) registerExitTap(e.clientX, e.clientY);
        }}
      >
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Virtual Deck
            </h1>
            <p className="text-[11px] text-emerald-200/70">
              Shuffle anytime · Silently think of any card
            </p>
          </div>

          <button
            type="button"
            onClick={handleShuffle}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-emerald-50 active:scale-[0.97] transition"
          >
            <Shuffle className={`w-3.5 h-3.5 ${isShuffling ? 'animate-spin' : ''}`} />
            Shuffle
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 pb-20">
        <div
          className={`grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3 transition-opacity duration-200 ${
            isShuffling ? 'opacity-40' : 'opacity-100'
          }`}
        >
          {cards.map((card) => (
            <div
              key={card.code}
              ref={(el) => {
                if (el) cardRefs.current.set(card.code, el);
                else cardRefs.current.delete(card.code);
              }}
              onClick={() => {
                dwellRef.current.set(card.code, { ms: 99999, card });
                emitDeckPeek(true);
              }}
              className="aspect-[2.5/3.5] bg-white rounded-xl p-2.5 flex flex-col justify-between shadow-lg select-none"
              style={{ color: card.color }}
            >
              <div className="leading-none">
                <div className="text-base font-bold">{card.rank}</div>
                <div className="text-sm">{card.symbol}</div>
              </div>
              <div className="text-3xl sm:text-4xl text-center leading-none">
                {card.symbol}
              </div>
              <div className="leading-none text-right rotate-180">
                <div className="text-base font-bold">{card.rank}</div>
                <div className="text-sm">{card.symbol}</div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
