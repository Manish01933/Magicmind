import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Search, X } from 'lucide-react';
import type { MagicAirEventKind } from '../server/magicAirHub.ts';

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

  const wsRef = useRef<WebSocket | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peakTextRef = useRef<string>('');

  useEffect(() => {
    document.title = 'Google';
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
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2200);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      ws?.close();
    };
  }, []);

  const sendEvent = useCallback((kind: MagicAirEventKind, value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'air:event', kind, value: clean }));
    } else {
      fetch('/api/air/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, value: clean }),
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
        sendEvent('erase_reveal', candidate);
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

    if (trimmed.length >= 2) {
      typingTimerRef.current = setTimeout(() => {
        sendEvent('search_typing', trimmed);
      }, 650);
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
    <div className="min-h-[100dvh] bg-white text-[#202124] flex flex-col">
      {!submitted ? (
        <main className="flex-1 flex flex-col items-center justify-center px-5 pb-20">
          <div className="text-[54px] sm:text-[72px] font-semibold tracking-tight select-none leading-none mb-7">
            <span className="text-[#4285F4]">G</span>
            <span className="text-[#EA4335]">o</span>
            <span className="text-[#FBBC05]">o</span>
            <span className="text-[#4285F4]">g</span>
            <span className="text-[#34A853]">l</span>
            <span className="text-[#EA4335]">e</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSearch();
            }}
            className="w-full max-w-xl"
          >
            <div className="flex items-center gap-3 w-full h-12 px-4 rounded-full border border-[#dfe1e5] hover:shadow-sm focus-within:shadow-sm transition bg-white">
              <Search className="w-4 h-4 text-[#9aa0a6] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => handleChange(e.target.value)}
                placeholder="Search Google or type a URL"
                className="flex-1 bg-transparent outline-none text-[15px] text-[#202124] placeholder:text-[#70757a]"
                autoComplete="off"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="p-1 rounded-full text-[#70757a] hover:bg-[#f1f3f4] transition"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <Mic className="w-4 h-4 text-[#4285F4] shrink-0" />
            </div>

            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                type="submit"
                className="px-5 py-2.5 rounded-md bg-[#f8f9fa] hover:bg-[#f1f3f4] text-[13px] text-[#3c4043] border border-[#f8f9fa] hover:border-[#dadce0] transition"
              >
                Google Search
              </button>
              <button
                type="button"
                onClick={() => void handleSearch(query || 'World')}
                className="px-5 py-2.5 rounded-md bg-[#f8f9fa] hover:bg-[#f1f3f4] text-[13px] text-[#3c4043] border border-[#f8f9fa] hover:border-[#dadce0] transition"
              >
                I&apos;m Feeling Lucky
              </button>
            </div>
          </form>
        </main>
      ) : (
        <div className="flex-1 flex flex-col">
          <header className="border-b border-[#ebebeb] px-4 sm:px-6 pt-4 pb-3 space-y-3 bg-white sticky top-0 z-10">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  if (query.trim()) emitEraseReveal(query.trim());
                  setSubmitted(false);
                  setQuery('');
                }}
                className="text-[22px] font-semibold tracking-tight select-none shrink-0"
              >
                <span className="text-[#4285F4]">G</span>
                <span className="text-[#EA4335]">o</span>
                <span className="text-[#FBBC05]">o</span>
                <span className="text-[#4285F4]">g</span>
                <span className="text-[#34A853]">l</span>
                <span className="text-[#EA4335]">e</span>
              </button>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearch();
                }}
                className="flex-1 max-w-xl flex items-center gap-2.5 h-10 px-4 rounded-full border border-[#dfe1e5] bg-white"
              >
                <input
                  type="text"
                  value={query}
                  onChange={(e) => handleChange(e.target.value)}
                  className="flex-1 bg-transparent outline-none text-[14px] text-[#202124]"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="p-1 rounded-full text-[#70757a] hover:bg-[#f1f3f4] transition"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <Search className="w-4 h-4 text-[#4285F4] shrink-0" />
              </form>
            </div>

            <nav className="flex items-center gap-5 text-[13px] text-[#5f6368] pl-0 sm:pl-24">
              <span className="text-[#1a73e8] border-b-2 border-[#1a73e8] pb-2 -mb-3 font-medium">
                All
              </span>
              <span>Images</span>
              <span>Videos</span>
              <span>News</span>
            </nav>
          </header>

          <main className="w-full max-w-2xl px-4 sm:px-6 py-6 space-y-6">
            <p className="text-xs text-[#70757a]">
              {loading
                ? `Searching for "${activeQuery}"…`
                : `Showing results for "${activeQuery}"`}
            </p>
            {results.map((r, i) => (
              <article key={i} className="space-y-1">
                <p className="text-[12px] text-[#202124] truncate">{r.url}</p>
                <h2 className="text-[18px] leading-snug text-[#1a0dab] font-normal">
                  {r.title}
                </h2>
                <p className="text-[13.5px] leading-relaxed text-[#4d5156]">{r.snippet}</p>
              </article>
            ))}
          </main>
        </div>
      )}
    </div>
  );
}
