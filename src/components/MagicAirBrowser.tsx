import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { MagicAirEventKind } from '../server/magicAirHub.ts';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';
import {
  MobileGoogleHomeUI,
  MobileGoogleResultsHeader,
} from './MobileGoogleHomeUI.tsx';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export function MagicAirBrowser() {
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);

  const [exiting, setExiting] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitingRef = useRef(false);
  const peakTextRef = useRef<string>('');
  const initialFinishSeqRef = useRef<number | null>(null);

  useRoutineScreenLock({
    locked: !exiting,
    historyKey: 'airWebLocked',
  });

  const exitToGoogle = useCallback((delayMs = 0) => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(() => {
      exitEdgeFullscreen();
      window.location.replace('https://www.google.com');
    }, delayMs);
  }, []);

  const { registerTap: registerExitTap } = useTripleTapDetector(() => {
    exitToGoogle(0);
  });

  useEffect(() => {
    document.title = 'Google';
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevMeta = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.body.style.backgroundColor = '#202124';
    themeMeta?.setAttribute('content', '#202124');
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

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
        ws?.send(JSON.stringify({ type: 'air:join', role: 'spectator' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            finishSeq?: number;
            state?: { finishSeq?: number };
          };
          if (msg.type === 'air:finish') {
            exitToGoogle(0);
            return;
          }
          if (msg.type === 'air:state' && typeof msg.state?.finishSeq === 'number') {
            if (initialFinishSeqRef.current === null) {
              initialFinishSeqRef.current = msg.state.finishSeq;
            } else if (msg.state.finishSeq > initialFinishSeqRef.current) {
              exitToGoogle(0);
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2200);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    // Resilient fallback poll so magician's remote finish works even if WS drops
    const finishPoll = setInterval(() => {
      if (cancelled || exitingRef.current) return;
      fetch('/api/air/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { finishSeq?: number } | null) => {
          if (!d || typeof d.finishSeq !== 'number') return;
          if (initialFinishSeqRef.current === null) {
            initialFinishSeqRef.current = d.finishSeq;
          } else if (d.finishSeq > initialFinishSeqRef.current) {
            exitToGoogle(0);
          }
        })
        .catch(() => {});
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(finishPoll);
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevMeta);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      ws?.close();
    };
  }, [exitToGoogle]);

  const sendEvent = useCallback((kind: MagicAirEventKind, value: string, forceHttpBackup = false) => {
    const clean = value.trim();
    if (!clean) return;
    const clientId = `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const wsOpen = Boolean(wsRef.current && wsRef.current.readyState === 1);
    if (wsOpen) {
      wsRef.current!.send(JSON.stringify({ type: 'air:event', kind, value: clean, clientId }));
    }
    if (!wsOpen || forceHttpBackup) {
      fetch('/api/air/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({ kind, value: clean, clientId }),
      }).catch(() => {});
    }
  }, []);

  const emitEraseReveal = useCallback(
    (fallback?: string) => {
      const candidate = (peakTextRef.current || fallback || '').trim();
      peakTextRef.current = '';
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      if (candidate.length >= 1) {
        sendEvent('erase_reveal', candidate, true);
      }
    },
    [sendEvent]
  );

  const handleChange = (val: string) => {
    setQuery(val);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

    const trimmed = val.trim();
    if (!trimmed) {
      emitEraseReveal();
      return;
    }

    // Preserve the full word even while backspacing letter-by-letter to empty
    if (
      trimmed.length >= peakTextRef.current.length ||
      !peakTextRef.current.toLowerCase().startsWith(trimmed.toLowerCase())
    ) {
      peakTextRef.current = trimmed;
    }

    if (trimmed.length >= 1) {
      typingTimerRef.current = setTimeout(() => {
        sendEvent('search_typing', trimmed);
      }, 350);
    }
  };

  const handleClear = () => {
    const current = query.trim();
    setQuery('');
    emitEraseReveal(current);
  };

  const handleSearch = async (raw?: string) => {
    const q = (raw ?? query).trim();
    if (!q) return;
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    peakTextRef.current = q;
    setQuery(q);
    setActiveQuery(q);
    setSubmitted(true);
    setLoading(true);
    sendEvent('search_submit', q);

    const cap = q.charAt(0).toUpperCase() + q.slice(1);
    const fallback: SearchResultItem[] = [
      {
        title: `${cap} - Wikipedia`,
        url: `en.wikipedia.org › wiki › ${q.replace(/\s+/g, '_')}`,
        snippet: `Read an overview, history, key facts, and related information about ${q}.`,
      },
      {
        title: `${cap} — Latest News, Info & Trends`,
        url: `www.google.com › search › ${q.toLowerCase().replace(/\s+/g, '-')}`,
        snippet: `Explore images, videos, definitions, and popular searches related to ${q}.`,
      },
    ];

    try {
      const res = await fetch(`/api/search?type=web&q=${encodeURIComponent(q)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ title?: string; url?: string; snippet?: string }>;
        };
        if (Array.isArray(data.results) && data.results.length > 0) {
          setResults(
            data.results.slice(0, 6).map((r) => ({
              title: r.title || cap,
              url: (r.url || 'www.google.com').replace(/^https?:\/\//i, ''),
              snippet: r.snippet || `Information about ${q}.`,
            }))
          );
          setLoading(false);
          return;
        }
      }
    } catch {
      // fall through to clean realistic fallback
    }
    setResults(fallback);
    setLoading(false);
  };

  return (
    <div
      className="h-[100dvh] overflow-y-auto bg-[#202124] text-[#E8EAED] flex flex-col"
      onPointerDown={(e) => {
        const el = e.target as HTMLElement | null;
        if (!el?.closest('input, button, a')) {
          registerExitTap(e.clientX, e.clientY);
        }
      }}
    >
      {!submitted ? (
        <MobileGoogleHomeUI
          query={query}
          onChangeQuery={handleChange}
          onClearQuery={handleClear}
          onSubmitSearch={(raw) => void handleSearch(raw)}
          onFeelingLucky={() => void handleSearch(query || 'World')}
        />
      ) : (
        <div className="flex-1 flex flex-col">
          <MobileGoogleResultsHeader
            query={query}
            onChangeQuery={handleChange}
            onClearQuery={handleClear}
            onSubmitSearch={() => void handleSearch()}
            onLogoClick={() => {
              if (query.trim()) emitEraseReveal(query.trim());
              setSubmitted(false);
              setQuery('');
            }}
          />

          <main className="w-full max-w-2xl px-4 sm:px-6 py-5 space-y-6">
            <p className="text-xs text-[#9AA0A6]">
              {loading
                ? `Searching for "${activeQuery}"…`
                : `Showing results for "${activeQuery}"`}
            </p>
            {results.map((r, i) => (
              <article key={i} className="space-y-1">
                <p className="text-[12px] text-[#BDC1C6] truncate">{r.url}</p>
                <h2 className="text-[18px] leading-snug text-[#8AB4F8] font-normal">
                  {r.title}
                </h2>
                <p className="text-[13.5px] leading-relaxed text-[#BDC1C6]">{r.snippet}</p>
              </article>
            ))}
          </main>
        </div>
      )}
    </div>
  );
}
