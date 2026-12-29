import React, { useEffect, useRef, useState } from 'react';
import { Mic, Search } from 'lucide-react';
import { FULL_VESPER_DECK } from '../lib/vesperData.ts';
import { saveCachedPeek } from '../lib/vesperStore.ts';

interface VesperGoogleBridgeProps {
  slug?: string;
  onNavigate?: (path: string) => void;
}

const SUGGESTIONS = [
  'live streaming stats',
  'top songs right now',
  'trending movies today',
  'most read books live',
];

const BRIDGE_PHRASES = new Set(SUGGESTIONS.map((s) => s.toLowerCase()));

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function matchExplicitCardCode(query: string): string | undefined {
  const clean = query.trim().toUpperCase();
  const exact = FULL_VESPER_DECK.find(
    (c) => c.code === clean || `${c.rank}${c.symbol}` === clean
  );
  if (exact) return exact.code;

  const rankWords: Array<[RegExp, string]> = [
    [/\bACE\b/, 'A'],
    [/\bTWO\b|\b2\b/, '2'],
    [/\bTHREE\b|\b3\b/, '3'],
    [/\bFOUR\b|\b4\b/, '4'],
    [/\bFIVE\b|\b5\b/, '5'],
    [/\bSIX\b|\b6\b/, '6'],
    [/\bSEVEN\b|\b7\b/, '7'],
    [/\bEIGHT\b|\b8\b/, '8'],
    [/\bNINE\b|\b9\b/, '9'],
    [/\bTEN\b|\b10\b/, '10'],
    [/\bJACK\b/, 'J'],
    [/\bQUEEN\b/, 'Q'],
    [/\bKING\b/, 'K'],
  ];
  const suitWords: Array<[RegExp, string]> = [
    [/\bSPADES?\b|♠/, 'S'],
    [/\bHEARTS?\b|♥/, 'H'],
    [/\bDIAMONDS?\b|♦/, 'D'],
    [/\bCLUBS?\b|♣/, 'C'],
  ];
  const rank = rankWords.find(([re]) => re.test(clean))?.[1];
  const suit = suitWords.find(([re]) => re.test(clean))?.[1];
  if (rank && suit) {
    return `${rank}${suit}`;
  }
  return undefined;
}

export function VesperGoogleBridge({ slug = '', onNavigate }: VesperGoogleBridgeProps) {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [activeQuery, setActiveQuery] = useState('live streaming stats');
  const [offlineMode, setOfflineMode] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    document.title = 'Google';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/vesper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { config?: { fakeGoogleDefaultQuery?: string; offlineMode?: boolean } } | null) => {
        if (cancelled || !d) return;
        if (d.config?.fakeGoogleDefaultQuery) {
          setActiveQuery(d.config.fakeGoogleDefaultQuery);
        }
        if (typeof d.config?.offlineMode === 'boolean') {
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
        if (!cancelled) reconnectTimer = setTimeout(connect, 2500);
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

  const targetStatsPath = slug ? `/stats/${slug}` : '/stats';

  const openStats = () => {
    if (onNavigate) {
      onNavigate(targetStatsPath);
      return;
    }
    window.history.pushState({}, '', targetStatsPath);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const pushSearchPeek = (searchText: string) => {
    const clean = searchText.trim();
    if (!clean || BRIDGE_PHRASES.has(clean.toLowerCase())) return;

    const cardCode = matchExplicitCardCode(clean);
    const now = Date.now();
    const payload = {
      source: 'stats' as const,
      category: cardCode ? ('cards' as const) : ('custom' as const),
      slug,
      label: `Google Search${slug ? ` · ${slug}` : ''}`,
      topItem: clean,
      topSubtitle: cardCode ? `Card · ${cardCode}` : 'Searched on /g',
      cardCode,
      candidates: [
        {
          title: clean,
          subtitle: 'Google Search',
          score: 100,
          dwellMs: 0,
        },
      ],
    };

    saveCachedPeek({
      ...payload,
      id: `google-${now}`,
      timestamp: now,
      distanceHint: offlineMode ? 'Offline local' : 'Google Search',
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
  };

  const handleSearch = (q?: string) => {
    const finalQ = (q ?? query).trim() || activeQuery;
    setQuery(finalQ);
    setActiveQuery(finalQ);
    setSubmitted(true);
    pushSearchPeek(finalQ);
  };

  const isBridge = BRIDGE_PHRASES.has(activeQuery.trim().toLowerCase());
  const titleCap = activeQuery.trim()
    ? activeQuery.trim().charAt(0).toUpperCase() + activeQuery.trim().slice(1)
    : 'Live Stats';

  const results = isBridge
    ? [
        {
          domain: 'pulsestats.live',
          path: 'live › global › trending',
          title: 'PulseStats — Live Streaming Stats (Movies, Music & Books)',
          desc: 'Real-time global index of what people are watching, listening to, and reading right now. Updated continuously without sign-in.',
        },
        {
          domain: 'streamcharts.org',
          path: 'charts › now',
          title: 'Global Top Songs, Movies & TV Shows — Live Counter',
          desc: 'See the fastest rising tracks, films, books, and celebrity searches across countries in real time.',
        },
        {
          domain: 'cultureindex.io',
          path: 'trends › live-feed',
          title: `${titleCap} — Real-Time Rankings & Popular Picks`,
          desc: 'Browse hundreds of live movies, albums, books, and custom trending lists updated every minute.',
        },
      ]
    : [
        {
          domain: 'en.wikipedia.org',
          path: `wiki › ${activeQuery.trim().replace(/\s+/g, '_')}`,
          title: `${titleCap} - Wikipedia`,
          desc: `Overview, facts, and background information about ${activeQuery.trim()}. Explore related entries, global interest, and live trends.`,
        },
        {
          domain: 'pulsestats.live',
          path: `trends › ${activeQuery.trim().toLowerCase().replace(/\s+/g, '-')}`,
          title: `${titleCap} — Live Popularity & Global Search Trends`,
          desc: `See how people worldwide are searching, watching, and reading about ${activeQuery.trim()} right now.`,
        },
        {
          domain: 'cultureindex.io',
          path: 'explore › top-results',
          title: `${titleCap} — Images, Facts & Related Topics`,
          desc: `Curated live results and trending lists connected with ${activeQuery.trim()} updated every minute.`,
        },
      ];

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
              handleSearch();
            }}
            className="w-full max-w-xl"
          >
            <div className="flex items-center gap-3 w-full h-12 px-4 rounded-full border border-[#dfe1e5] hover:shadow-sm focus-within:shadow-sm transition bg-white">
              <Search className="w-4 h-4 text-[#9aa0a6] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Google or type a URL"
                className="flex-1 bg-transparent outline-none text-[15px] text-[#202124] placeholder:text-[#70757a]"
                autoComplete="off"
              />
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
                onClick={openStats}
                className="px-5 py-2.5 rounded-md bg-[#f8f9fa] hover:bg-[#f1f3f4] text-[13px] text-[#3c4043] border border-[#f8f9fa] hover:border-[#dadce0] transition"
              >
                I&apos;m Feeling Lucky
              </button>
            </div>
          </form>

          <div className="mt-8 w-full max-w-md space-y-1.5">
            <p className="text-[11px] text-[#70757a] text-center mb-2">Trending searches</p>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-[13px]">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleSearch(s)}
                  className="text-[#1a0dab] hover:underline"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </main>
      ) : (
        <div className="flex-1 flex flex-col">
          <header className="border-b border-[#ebebeb] px-4 sm:px-6 pt-4 pb-3 space-y-3 bg-white sticky top-0 z-10">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setSubmitted(false)}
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
                  handleSearch();
                }}
                className="flex-1 max-w-xl flex items-center gap-2.5 h-10 px-4 rounded-full border border-[#dfe1e5] bg-white"
              >
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="flex-1 bg-transparent outline-none text-[14px] text-[#202124]"
                />
                <Search className="w-4 h-4 text-[#4285F4] shrink-0" />
              </form>
            </div>

            <nav className="flex items-center gap-5 text-[13px] text-[#5f6368] pl-0 sm:pl-24">
              <span className="text-[#1a73e8] border-b-2 border-[#1a73e8] pb-2 -mb-3 font-medium">
                All
              </span>
              <span>News</span>
              <span>Images</span>
              <span>Videos</span>
            </nav>
          </header>

          <main className="w-full max-w-2xl px-4 sm:px-6 py-6 space-y-7">
            <p className="text-xs text-[#70757a]">
              About 14,800,000 results (0.31 seconds)
            </p>
            {results.map((r, i) => (
              <article key={i} className="space-y-1">
                <div className="text-[12px] text-[#202124] flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[#f1f3f4] inline-flex items-center justify-center text-[10px] font-semibold text-[#1a73e8]">
                    P
                  </span>
                  <span className="font-medium">{r.domain}</span>
                  <span className="text-[#5f6368]">· {r.path}</span>
                </div>
                <button
                  type="button"
                  onClick={openStats}
                  className="text-left text-[18px] leading-snug text-[#1a0dab] hover:underline font-normal block"
                >
                  {r.title}
                </button>
                <p className="text-[13.5px] leading-relaxed text-[#4d5156]">{r.desc}</p>
              </article>
            ))}
          </main>
        </div>
      )}
    </div>
  );
}
