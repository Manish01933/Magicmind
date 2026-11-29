import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen,
  Check,
  Compass,
  Delete,
  Eraser,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  MapPin,
  Palette,
  PenTool,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  User,
  Video,
} from 'lucide-react';
import {
  CARD_RANKS,
  CARD_SUITS,
  CELEBRITY_DIRECTORY,
  COLOR_SWATCHES,
  getEffectById,
  PLANET_DIRECTORY,
  SCHOLAR_WORDS,
} from '../data/effects.ts';
import { useSpectatorRealtime } from '../hooks/useRealtimeSession.ts';
import type {
  BackExitMode,
  DictionaryResult,
  DrawingPoint,
  DrawingStroke,
  SearchImageResult,
  SearchLocationResult,
  SearchVideoResult,
  SearchWebResult,
} from '../types/magic.ts';
import { SyncRevealSpectatorView } from './SyncRevealSpectatorView.tsx';

interface SpectatorReceiverProps {
  sessionCode: string;
  initialLabel?: string;
  embedded?: boolean;
}

const CARD_BACK_IMAGE = '/src/assets/images/card_back_royal_1795751613306.jpg';

function findNearestColorName(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  let best = COLOR_SWATCHES[0].name;
  let minDist = Infinity;
  for (const sw of COLOR_SWATCHES) {
    const sh = sw.hex.replace('#', '');
    const sr = parseInt(sh.slice(0, 2), 16);
    const sg = parseInt(sh.slice(2, 4), 16);
    const sb = parseInt(sh.slice(4, 6), 16);
    const dist = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2;
    if (dist < minDist) {
      minDist = dist;
      best = sw.name;
    }
  }
  return `${best} (${hex.toUpperCase()})`;
}

export function SpectatorReceiver({ sessionCode, initialLabel, embedded = false }: SpectatorReceiverProps) {
  const { view, connectionStatus, errorMessage, sendAction } = useSpectatorRealtime({
    sessionCode,
    spectatorLabel: initialLabel,
  });

  // Search states
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [webResults, setWebResults] = useState<SearchWebResult[]>([]);
  const [webSummary, setWebSummary] = useState<string | undefined>();
  const [imageResults, setImageResults] = useState<SearchImageResult[]>([]);
  const [videoResults, setVideoResults] = useState<SearchVideoResult[]>([]);
  const [locationResults, setLocationResults] = useState<SearchLocationResult[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<SearchLocationResult | null>(null);
  const [dictionaryResult, setDictionaryResult] = useState<DictionaryResult | null>(null);

  // Interactive effect states
  const [wordInput, setWordInput] = useState('');
  const [wordLocked, setWordLocked] = useState(false);
  const [numberInput, setNumberInput] = useState('');
  const [numberLocked, setNumberLocked] = useState(false);
  const [selectedSuit, setSelectedSuit] = useState(CARD_SUITS[0]);
  const [selectedCardLabel, setSelectedCardLabel] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [customHex, setCustomHex] = useState('#1D4ED8');
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [oneAheadInput, setOneAheadInput] = useState('');
  const [celebFilter, setCelebFilter] = useState('');
  const [selectedPlanet, setSelectedPlanet] = useState<string | null>(null);
  const [selectedItemBanner, setSelectedItemBanner] = useState<string | null>(null);
  const [typewriterText, setTypewriterText] = useState('');

  // Drawing canvas states
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const currentPointsRef = useRef<DrawingPoint[]>([]);
  const [strokes, setStrokes] = useState<DrawingStroke[]>([]);
  const [inkColor, setInkColor] = useState('#111827');
  const [drawingSealed, setDrawingSealed] = useState(false);

  const effectId = view?.activeEffectId || 'web-search';
  const effectDef = getEffectById(effectId);

  // Clean Back-Button Auto-Exit (real spectator phones only; disabled in magician embedded preview)
  const cleanGuardPushedRef = useRef(false);
  const exitingRef = useRef(false);
  const backExitModeRef = useRef<BackExitMode>('google_replace');

  useEffect(() => {
    if (view?.backExitMode) {
      backExitModeRef.current = view.backExitMode;
    }
  }, [view?.backExitMode]);

  useEffect(() => {
    if (embedded) return;

    if (!cleanGuardPushedRef.current) {
      try {
        window.history.pushState({ mmCleanGuard: true }, '', window.location.href);
        cleanGuardPushedRef.current = true;
      } catch {
        // ignore restricted history environments
      }
    }

    const handlePopState = () => {
      const mode = backExitModeRef.current;
      if (mode === 'stay' || exitingRef.current) return;
      exitingRef.current = true;

      // Notify magician immediately and burn one-time short slug if configured
      sendAction('clean_exit', {});

      window.setTimeout(() => {
        if (mode === 'google_replace') {
          window.location.replace('https://www.google.com');
        } else {
          window.history.back();
        }
      }, 60);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [embedded, sendAction]);

  // Keep browser tab title clean and neutral on spectator devices (no "Magic Mind" title)
  useEffect(() => {
    if (embedded || typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = effectId === 'web-search' ? 'Web Search' : 'Search';
    return () => {
      document.title = prevTitle;
    };
  }, [embedded, effectId]);

  // Clear local interaction visuals when magician switches effect or resets
  useEffect(() => {
    setQueryText('');
    setSearchError(null);
    setWebResults([]);
    setWebSummary(undefined);
    setImageResults([]);
    setVideoResults([]);
    setLocationResults([]);
    setSelectedLocation(null);
    setDictionaryResult(null);
    setWordInput('');
    setWordLocked(false);
    setNumberInput('');
    setNumberLocked(false);
    setSelectedCardLabel(null);
    setSelectedColor(null);
    setSelectedChoice(null);
    setOneAheadInput('');
    setCelebFilter('');
    setSelectedPlanet(null);
    setSelectedItemBanner(null);
    setStrokes([]);
    setDrawingSealed(false);
  }, [effectId, view?.confirmed === false && view?.revealActive === false && view?.oneAheadStep === 0]);

  // Typewriter reveal animation effect
  useEffect(() => {
    if (!view?.revealActive || !view.revealPayload) {
      setTypewriterText('');
      return;
    }
    if (view.revealStyle !== 'typewriter') {
      setTypewriterText(view.revealPayload);
      return;
    }
    let idx = 0;
    setTypewriterText('');
    const interval = setInterval(() => {
      idx += 1;
      setTypewriterText(view.revealPayload.slice(0, idx));
      if (idx >= view.revealPayload.length) clearInterval(interval);
    }, 45);
    return () => clearInterval(interval);
  }, [view?.revealActive, view?.revealPayload, view?.revealStyle]);

  // Repaint local drawing canvas
  useEffect(() => {
    if (effectId !== 'drawing-prediction') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 300;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    for (const s of strokes) {
      if (!s.points.length) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      s.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
        else ctx.lineTo(pt.x * w, pt.y * h);
      });
      ctx.stroke();
    }
  }, [strokes, effectId]);

  const executeSearch = async (searchType: 'web' | 'images' | 'videos' | 'locations' | 'dictionary', qOverride?: string) => {
    const q = (qOverride ?? queryText).trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    sendAction('search_query', { query: q, searchType });

    try {
      const res = await fetch(
        `/api/search?type=${encodeURIComponent(searchType)}&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Search temporarily unavailable');
      }
      const data = await res.json();
      if (searchType === 'web') {
        setWebResults(data.results || []);
        setWebSummary(data.summary);
      } else if (searchType === 'images') {
        setImageResults(data.results || []);
      } else if (searchType === 'videos') {
        setVideoResults(data.results || []);
      } else if (searchType === 'locations') {
        const locs = (data.results || []) as SearchLocationResult[];
        setLocationResults(locs);
        if (locs[0]) setSelectedLocation(locs[0]);
      } else if (searchType === 'dictionary') {
        const entry = data.result as DictionaryResult | null;
        setDictionaryResult(entry);
        if (entry) {
          sendAction('item_selected', {
            value: entry.word,
            label: `${entry.word} (${entry.partOfSpeech}) — ${entry.definition}`,
            extra: {
              phonetic: entry.phonetic,
              pageEstimate: entry.pageEstimate,
              definition: entry.definition,
            },
          });
        } else {
          setSearchError(`No dictionary entry found for "${q}". Try another English word.`);
        }
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to complete search.');
    } finally {
      setSearching(false);
    }
  };

  // Drawing pointer handlers
  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): DrawingPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingSealed) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getNormalizedPoint(e);
    currentPointsRef.current = [pt];
    const strokeId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newStroke: DrawingStroke = { id: strokeId, color: inkColor, width: 3.5, points: [pt] };
    setStrokes((prev) => [...prev, newStroke]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || drawingSealed) return;
    const pt = getNormalizedPoint(e);
    currentPointsRef.current.push(pt);
    setStrokes((prev) => {
      if (!prev.length) return prev;
      const updated = [...prev];
      const last = updated[updated.length - 1];
      updated[updated.length - 1] = { ...last, points: [...last.points, pt] };
      return updated;
    });
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    setStrokes((prev) => {
      const last = prev[prev.length - 1];
      if (last) {
        sendAction('drawing_stroke', { stroke: last });
      }
      return prev;
    });
  };

  const clearDrawing = () => {
    setStrokes([]);
    setDrawingSealed(false);
    sendAction('drawing_clear', {});
  };

  const sealDrawing = () => {
    setDrawingSealed(true);
    sendAction('drawing_seal', {});
  };

  // Error / Expired / Ended screens (explicitly reject invalid or expired sessions)
  if (errorMessage) {
    return (
      <div className={`${embedded ? 'min-h-[540px] rounded-2xl' : 'min-h-screen'} bg-slate-50 text-slate-900 flex items-center justify-center p-6`}>
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm">
          <Compass className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-1">Session Unavailable</h2>
          <p className="text-sm text-slate-600 mb-4">{errorMessage}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (view && (view.status === 'expired' || view.status === 'ended')) {
    return (
      <div className={`${embedded ? 'min-h-[540px] rounded-2xl' : 'min-h-screen'} bg-slate-50 text-slate-900 flex items-center justify-center p-6`}>
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm">
          <Lock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-1">
            {view.status === 'expired' ? 'Session Expired' : 'Session Closed'}
          </h2>
          <p className="text-sm text-slate-600">
            This interactive page is no longer active. Thank you for participating.
          </p>
        </div>
      </div>
    );
  }

  if (effectId === 'sync-reveal' || Boolean(view?.syncReveal)) {
    return <SyncRevealSpectatorView syncReveal={view?.syncReveal} embedded={embedded} />;
  }

  const heading = view?.customEffectData?.title || effectDef.spectatorHeading;
  const subheading = view?.customEffectData?.category
    ? `Interactive ${view.customEffectData.category} selection`
    : effectDef.spectatorSubheading;

  const activeChoices =
    effectId === 'custom-creator' && view?.customEffectData?.choices?.length
      ? view.customEffectData.choices
      : view?.forceChoices?.length
      ? view.forceChoices
      : effectDef.defaultChoices || [];

  return (
    <div
      className={`${
        embedded ? 'min-h-[580px] rounded-2xl border border-slate-200/80 overflow-hidden' : 'min-h-screen'
      } bg-[#F8FAFC] text-slate-900 flex flex-col relative`}
    >
      {/* Clean, natural everyday consumer header (zero magician giveaways) */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{heading}</p>
            <p className="text-xs text-slate-500 truncate">{subheading}</p>
          </div>
        </div>
        {embedded && (
          <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
            {connectionStatus === 'reconnecting' && (
              <span className="inline-flex items-center gap-1 text-amber-600">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Syncing
              </span>
            )}
            <span className="font-mono-tabular text-[11px] text-slate-400">
              {view?.seatLabel || 'Guest'}
            </span>
          </div>
        )}
      </header>

      {/* Main spectator interaction body */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-5 pb-12">
        {selectedItemBanner && effectId !== 'web-search' && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-blue-900 font-medium min-w-0">
              <Check className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="truncate">Selected: {selectedItemBanner}</span>
            </div>
          </div>
        )}

        {/* 1. WEB SEARCH REVEAL */}
        {effectId === 'web-search' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearch('web');
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search anything on the web..."
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="h-12 px-5 bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {searchError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                {searchError}
              </div>
            )}

            {webSummary && (
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs font-medium text-slate-500 mb-1.5">Overview</p>
                <p className="text-sm text-slate-800 leading-relaxed">{webSummary}</p>
              </div>
            )}

            {webResults.length > 0 ? (
              <div className="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200 overflow-hidden">
                {webResults.map((item, idx) => (
                  <div
                    key={`${item.url}-${idx}`}
                    onClick={() => {
                      setSelectedItemBanner(item.title);
                      sendAction('item_selected', {
                        value: item.title,
                        label: item.title,
                        extra: { url: item.url, source: item.source },
                      });
                    }}
                    className="p-4 hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs text-slate-500 truncate">{item.source}</span>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        Open <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <h3 className="text-base font-semibold text-blue-800 mb-1">{item.title}</h3>
                    <p className="text-sm text-slate-600 line-clamp-2">{item.snippet}</p>
                  </div>
                ))}
              </div>
            ) : (
              !searching && (
                <div className="py-10 text-center">
                  <p className="text-sm text-slate-500 mb-3">
                    Enter any topic, idea, place, or question to browse live references.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {['Northern Lights', 'Ancient Egypt', 'Jazz Music', 'Mount Everest'].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setQueryText(sample);
                          void executeSearch('web', sample);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* 2. IMAGE SEARCH PREDICTION */}
        {effectId === 'image-search' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearch('images');
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <ImageIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search photographs (e.g. Tiger, Tokyo, Ocean)..."
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="h-12 px-5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                {searching ? 'Loading...' : 'Find Images'}
              </button>
            </form>

            {searchError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                {searchError}
              </div>
            )}

            {imageResults.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {imageResults.map((img, idx) => (
                  <button
                    key={`${img.thumbUrl}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedItemBanner(img.title);
                      sendAction('item_selected', {
                        value: img.title,
                        label: img.title,
                        imageUrl: img.thumbUrl,
                        extra: { sourceUrl: img.sourceUrl, author: img.author },
                      });
                    }}
                    className="group text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-blue-500 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                      <img
                        src={img.thumbUrl}
                        alt={img.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-medium text-slate-800 truncate">{img.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">{img.author}</p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              !searching && (
                <div className="py-10 text-center">
                  <p className="text-sm text-slate-500 mb-3">Search any subject and tap the photograph you visualize.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {['Lion', 'Venice', 'Sunset Mountain', 'Vintage Watch'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setQueryText(q);
                          void executeSearch('images', q);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* 3. YOUTUBE VIDEO PREDICTION */}
        {effectId === 'video-search' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearch('videos');
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Video className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search a song, trailer, or video..."
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="h-12 px-5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {searchError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{searchError}</div>
            )}

            {videoResults.length > 0 ? (
              <div className="space-y-3">
                {videoResults.map((vid, idx) => (
                  <div
                    key={`${vid.url}-${idx}`}
                    onClick={() => {
                      setSelectedItemBanner(vid.title);
                      sendAction('item_selected', {
                        value: vid.title,
                        label: `${vid.title} (${vid.channel})`,
                        imageUrl: vid.thumbnailUrl,
                        extra: { url: vid.url, channel: vid.channel },
                      });
                    }}
                    className="flex gap-3 p-3 bg-white border border-slate-200 rounded-xl hover:border-blue-500 cursor-pointer transition-colors"
                  >
                    <div className="w-32 aspect-video rounded-lg bg-slate-900 overflow-hidden shrink-0 relative flex items-center justify-center">
                      {vid.thumbnailUrl ? (
                        <img
                          src={vid.thumbnailUrl}
                          alt={vid.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Play className="w-6 h-6 text-white/80" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-slate-900 line-clamp-2">{vid.title}</h3>
                      <p className="text-xs text-slate-500 mt-1">{vid.channel}</p>
                      <a
                        href={vid.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 mt-2 hover:underline"
                      >
                        Watch Link <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              !searching && (
                <div className="py-10 text-center">
                  <p className="text-sm text-slate-500 mb-3">Search for any music video, film scene, or creator.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {['Bohemian Rhapsody Queen', 'Interstellar Soundtrack', 'Coldplay Live'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setQueryText(q);
                          void executeSearch('videos', q);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* 4. GOOGLE MAPS LOCATION PREDICTION */}
        {effectId === 'location-search' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearch('locations');
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search any city, island, or landmark..."
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="h-12 px-5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
              >
                {searching ? 'Locating...' : 'Locate'}
              </button>
            </form>

            {selectedLocation && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <iframe
                  title={`Map of ${selectedLocation.name}`}
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${selectedLocation.lon - 0.08}%2C${
                    selectedLocation.lat - 0.06
                  }%2C${selectedLocation.lon + 0.08}%2C${selectedLocation.lat + 0.06}&layer=mapnik&marker=${
                    selectedLocation.lat
                  }%2C${selectedLocation.lon}`}
                  className="w-full h-56 border-0"
                />
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{selectedLocation.name}</p>
                    <p className="text-xs font-mono-tabular text-slate-500">
                      {selectedLocation.lat.toFixed(4)}, {selectedLocation.lon.toFixed(4)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const label = `${selectedLocation.name}${selectedLocation.country ? `, ${selectedLocation.country}` : ''}`;
                      setSelectedItemBanner(label);
                      sendAction('item_selected', {
                        value: label,
                        label,
                        coords: { lat: selectedLocation.lat, lon: selectedLocation.lon },
                        extra: { displayName: selectedLocation.displayName, mapUrl: selectedLocation.mapUrl },
                      });
                    }}
                    className="px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-blue-800 shrink-0"
                  >
                    Lock Destination
                  </button>
                </div>
              </div>
            )}

            {locationResults.length > 0 && (
              <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
                {locationResults.map((loc, idx) => (
                  <button
                    key={`${loc.lat}-${loc.lon}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedLocation(loc);
                      const label = `${loc.name}${loc.country ? `, ${loc.country}` : ''}`;
                      setSelectedItemBanner(label);
                      sendAction('item_selected', {
                        value: label,
                        label,
                        coords: { lat: loc.lat, lon: loc.lon },
                        extra: { displayName: loc.displayName },
                      });
                    }}
                    className="w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors"
                  >
                    <p className="text-sm font-medium text-slate-900">{loc.name}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{loc.displayName}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. WORD REVELATION */}
        {effectId === 'word-revelation' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Record Your Thought</h2>
              <p className="text-sm text-slate-500 mt-1">
                Enter any single word privately below, then press Lock Thought so nobody can see your screen.
              </p>
            </div>
            {!wordLocked ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = wordInput.trim();
                  if (!clean) return;
                  setWordLocked(true);
                  setSelectedItemBanner('Word locked privately');
                  sendAction('item_selected', {
                    value: clean,
                    label: clean,
                    extra: { length: clean.length, firstLetter: clean[0]?.toUpperCase() },
                  });
                }}
                className="space-y-4"
              >
                <input
                  type="text"
                  value={wordInput}
                  onChange={(e) => setWordInput(e.target.value)}
                  placeholder="Type your secret word..."
                  autoComplete="off"
                  className="w-full h-14 px-4 bg-slate-50 border border-slate-300 rounded-xl text-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  className="w-full h-12 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-semibold rounded-xl transition-colors"
                >
                  Lock Thought
                </button>
              </form>
            ) : (
              <div className="py-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5" />
                </div>
                <p className="text-base font-semibold text-slate-900">Thought Sealed</p>
                <p className="text-sm text-slate-500">Place your phone face down and focus on the letters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setWordLocked(false);
                    setWordInput('');
                    setSelectedItemBanner(null);
                  }}
                  className="text-xs text-slate-500 underline"
                >
                  Enter a different word
                </button>
              </div>
            )}
          </div>
        )}

        {/* 6. DICTIONARY MEMORY EFFECT */}
        {effectId === 'dictionary-memory' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearch('dictionary');
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <BookOpen className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Look up any English word..."
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="h-12 px-5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
              >
                {searching ? 'Looking up...' : 'Define'}
              </button>
            </form>

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Or flip to a random dictionary page:</span>
              <button
                type="button"
                onClick={() => {
                  const pick = SCHOLAR_WORDS[Math.floor(Math.random() * SCHOLAR_WORDS.length)];
                  setQueryText(pick);
                  void executeSearch('dictionary', pick);
                }}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-100"
              >
                Random Scholar Word
              </button>
            </div>

            {searchError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{searchError}</div>
            )}

            {dictionaryResult && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900 capitalize">{dictionaryResult.word}</h2>
                    <p className="text-sm text-slate-500">
                      {dictionaryResult.phonetic || ''} · {dictionaryResult.partOfSpeech}
                    </p>
                  </div>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    p. {dictionaryResult.pageEstimate}
                  </span>
                </div>
                <p className="text-base text-slate-800 leading-relaxed">{dictionaryResult.definition}</p>
                {dictionaryResult.example && (
                  <p className="text-sm text-slate-500 italic">“{dictionaryResult.example}”</p>
                )}
                {dictionaryResult.synonyms.length > 0 && (
                  <p className="text-xs text-slate-500 pt-1">
                    Related: {dictionaryResult.synonyms.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* 7. CELEBRITY PREDICTION */}
        {effectId === 'celebrity-prediction' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={celebFilter}
                  onChange={(e) => setCelebFilter(e.target.value)}
                  placeholder="Filter directory or type any celebrity..."
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {celebFilter.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const name = celebFilter.trim();
                    setSelectedItemBanner(name);
                    sendAction('item_selected', { value: name, label: name, extra: { customEntry: true } });
                  }}
                  className="h-12 px-4 bg-[#1D4ED8] text-white text-xs font-medium rounded-xl whitespace-nowrap shrink-0"
                >
                  Lock Name
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {CELEBRITY_DIRECTORY.filter((c) =>
                c.name.toLowerCase().includes(celebFilter.trim().toLowerCase()) ||
                c.field.toLowerCase().includes(celebFilter.trim().toLowerCase())
              ).map((celeb) => (
                <button
                  key={celeb.name}
                  type="button"
                  onClick={() => {
                    setSelectedItemBanner(celeb.name);
                    sendAction('item_selected', {
                      value: celeb.name,
                      label: celeb.name,
                      extra: { field: celeb.field, clue: celeb.clue },
                    });
                  }}
                  className={`p-3.5 text-left rounded-xl border transition-colors ${
                    selectedItemBanner === celeb.name
                      ? 'bg-blue-50 border-blue-600'
                      : 'bg-white border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{celeb.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{celeb.field}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 8. PLANET PREDICTION */}
        {effectId === 'planet-prediction' && (
          <div className="grid grid-cols-2 gap-3">
            {PLANET_DIRECTORY.map((planet) => (
              <button
                key={planet.name}
                type="button"
                onClick={() => {
                  setSelectedPlanet(planet.name);
                  setSelectedItemBanner(planet.name);
                  sendAction('item_selected', {
                    value: planet.name,
                    label: planet.name,
                    extra: { type: planet.type, distance: planet.distance, clue: planet.clue },
                  });
                }}
                className={`p-4 text-left rounded-xl border transition-all flex items-center gap-3.5 ${
                  selectedPlanet === planet.name
                    ? 'bg-blue-50 border-blue-600'
                    : 'bg-white border-slate-200 hover:border-slate-400'
                }`}
              >
                <span
                  style={{ backgroundColor: planet.color }}
                  className="w-10 h-10 rounded-full shrink-0 border border-black/10"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{planet.name}</p>
                  <p className="text-xs text-slate-500 truncate">{planet.type}</p>
                  <p className="text-[11px] font-mono-tabular text-slate-400">{planet.distance}</p>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* 9. NUMBER PREDICTION */}
        {effectId === 'number-prediction' && (
          <div className="max-w-xs mx-auto bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="text-center">
              <p className="text-xs text-slate-500 mb-2">Enter any secret number or PIN</p>
              <div className="h-14 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-mono-tabular text-2xl tracking-[0.25em] text-slate-900">
                {numberLocked
                  ? '•'.repeat(Math.max(4, numberInput.length))
                  : numberInput || <span className="text-slate-400 tracking-normal text-sm">Tap digits</span>}
              </div>
            </div>

            {!numberLocked ? (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Del'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (key === 'Clear') {
                          setNumberInput('');
                        } else if (key === 'Del') {
                          setNumberInput((p) => p.slice(0, -1));
                        } else if (numberInput.length < 10) {
                          setNumberInput((p) => p + key);
                        }
                      }}
                      className="h-14 rounded-xl bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 text-lg font-semibold text-slate-900 flex items-center justify-center transition-colors"
                    >
                      {key === 'Del' ? <Delete className="w-5 h-5" /> : key}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!numberInput}
                  onClick={() => {
                    setNumberLocked(true);
                    setSelectedItemBanner('Number sealed');
                    sendAction('item_selected', {
                      value: numberInput,
                      label: numberInput,
                      extra: { digits: numberInput.length },
                    });
                  }}
                  className="w-full h-12 bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-semibold rounded-xl transition-colors"
                >
                  Lock Number
                </button>
              </>
            ) : (
              <div className="text-center space-y-3 py-2">
                <p className="text-sm font-medium text-slate-800">Number Sealed Privately</p>
                <button
                  type="button"
                  onClick={() => {
                    setNumberLocked(false);
                    setNumberInput('');
                    setSelectedItemBanner(null);
                  }}
                  className="text-xs text-slate-500 underline"
                >
                  Enter another number
                </button>
              </div>
            )}
          </div>
        )}

        {/* 10. PLAYING CARD PREDICTION */}
        {effectId === 'card-prediction' && (
          <div className="space-y-5">
            <div className="grid grid-cols-4 gap-2">
              {CARD_SUITS.map((suit) => (
                <button
                  key={suit.id}
                  type="button"
                  onClick={() => setSelectedSuit(suit)}
                  className={`h-14 rounded-xl border text-center flex flex-col items-center justify-center transition-colors ${
                    selectedSuit.id === suit.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <span
                    className={`text-xl leading-none ${
                      selectedSuit.id === suit.id
                        ? suit.color === 'red'
                          ? 'text-rose-400'
                          : 'text-white'
                        : suit.color === 'red'
                        ? 'text-red-600'
                        : 'text-slate-900'
                    }`}
                  >
                    {suit.symbol}
                  </span>
                  <span className="text-[11px] mt-1">{suit.name}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
              {CARD_RANKS.map((rank) => {
                const fullName = `${rank === 'A' ? 'Ace' : rank === 'J' ? 'Jack' : rank === 'Q' ? 'Queen' : rank === 'K' ? 'King' : rank} of ${selectedSuit.name}`;
                const shortCode = `${rank}${selectedSuit.symbol}`;
                const active = selectedCardLabel === fullName;
                return (
                  <button
                    key={rank}
                    type="button"
                    onClick={() => {
                      setSelectedCardLabel(fullName);
                      setSelectedItemBanner(fullName);
                      sendAction('item_selected', {
                        value: fullName,
                        label: `${shortCode} — ${fullName}`,
                        extra: { rank, suit: selectedSuit.name, symbol: selectedSuit.symbol, color: selectedSuit.color },
                      });
                    }}
                    className={`h-16 rounded-xl border font-semibold flex flex-col items-center justify-center transition-all ${
                      active
                        ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                        : 'bg-white border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <span className={`text-lg ${selectedSuit.color === 'red' ? 'text-red-600' : 'text-slate-900'}`}>
                      {rank} {selectedSuit.symbol}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 11. DRAWING PREDICTION (LIVE CANVAS STREAMING) */}
        {effectId === 'drawing-prediction' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-slate-500" />
                  <span className="text-xs font-medium text-slate-700">
                    {drawingSealed ? 'Drawing Sealed' : 'Draw with finger or cursor'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {['#111827', '#1D4ED8', '#B91C1C', '#047857'].map((col) => (
                    <button
                      key={col}
                      type="button"
                      aria-label={`Ink ${col}`}
                      onClick={() => setInkColor(col)}
                      style={{ backgroundColor: col }}
                      className={`w-6 h-6 rounded-full border-2 ${
                        inkColor === col ? 'border-amber-500 scale-110' : 'border-white'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ height: 320, touchAction: 'none' }}
                className="w-full block cursor-crosshair bg-white"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={clearDrawing}
                className="h-12 px-4 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-xl inline-flex items-center gap-2 hover:bg-slate-50"
              >
                <Eraser className="w-4 h-4" />
                Clear
              </button>
              <button
                type="button"
                disabled={strokes.length === 0 || drawingSealed}
                onClick={sealDrawing}
                className="flex-1 h-12 bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {drawingSealed ? 'Drawing Sealed — Place Phone Down' : 'Seal Drawing'}
              </button>
            </div>
          </div>
        )}

        {/* 12. COLOR PREDICTION */}
        {effectId === 'color-prediction' && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => {
                    setSelectedColor(sw.hex);
                    setSelectedItemBanner(sw.name);
                    sendAction('item_selected', {
                      value: sw.name,
                      label: `${sw.name} (${sw.hex})`,
                      hex: sw.hex,
                      extra: { mood: sw.mood },
                    });
                  }}
                  className={`p-2.5 bg-white border rounded-xl text-left transition-all ${
                    selectedColor === sw.hex ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div
                    style={{ backgroundColor: sw.hex }}
                    className="w-full h-14 rounded-lg border border-black/10 mb-2"
                  />
                  <p className="text-xs font-semibold text-slate-900 truncate">{sw.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">{sw.mood}</p>
                </button>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Palette className="w-5 h-5 text-slate-500" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Custom Spectrum Color</p>
                  <p className="text-xs text-slate-500">Pick any shade on the wheel</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={customHex}
                  onChange={(e) => setCustomHex(e.target.value)}
                  className="w-11 h-11 rounded-lg border border-slate-300 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    const named = findNearestColorName(customHex);
                    setSelectedColor(customHex);
                    setSelectedItemBanner(named);
                    sendAction('item_selected', {
                      value: named,
                      label: named,
                      hex: customHex,
                    });
                  }}
                  className="px-4 py-2.5 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-blue-800"
                >
                  Lock Shade
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 13. CUSTOM FORCED CHOICE & 15. CUSTOM MAGIC CREATOR */}
        {(effectId === 'custom-forced-choice' || effectId === 'custom-creator') && (
          <div className="space-y-4">
            {activeChoices.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeChoices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => {
                      setSelectedChoice(choice);
                      setSelectedItemBanner(choice);
                      sendAction('item_selected', {
                        value: choice,
                        label: choice,
                      });
                    }}
                    className={`min-h-[60px] px-5 py-4 text-left rounded-xl border text-base font-medium transition-all ${
                      selectedChoice === choice
                        ? 'bg-blue-50 border-blue-600 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-900 hover:border-slate-400'
                    }`}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = wordInput.trim();
                  if (!clean) return;
                  setSelectedItemBanner(clean);
                  sendAction('item_selected', { value: clean, label: clean });
                  setWordInput('');
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <input
                  type="text"
                  value={wordInput}
                  onChange={(e) => setWordInput(e.target.value)}
                  placeholder="Enter your choice or thought..."
                  className="w-full h-12 px-4 bg-slate-50 border border-slate-300 rounded-xl text-base text-slate-900"
                />
                <button
                  type="submit"
                  className="w-full h-12 bg-[#1D4ED8] text-white text-sm font-semibold rounded-xl"
                >
                  Confirm Choice
                </button>
              </form>
            )}
          </div>
        )}

        {/* 14. ONE-AHEAD PREDICTION */}
        {effectId === 'one-ahead' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            {(() => {
              const prompts = view?.oneAheadPrompts || [
                '1. Think of a dream city',
                '2. Picture a wild animal',
                '3. Name an object for a time capsule',
              ];
              const step = view?.oneAheadStep || 0;
              if (step >= prompts.length) {
                return (
                  <div className="py-8 text-center space-y-2">
                    <Check className="w-10 h-10 text-blue-600 mx-auto" />
                    <h3 className="text-lg font-semibold text-slate-900">All Three Thoughts Locked</h3>
                    <p className="text-sm text-slate-500">
                      Keep your phone steady and await the final reveal.
                    </p>
                  </div>
                );
              }
              return (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Stage {step + 1} of {prompts.length}</span>
                    <span className="font-mono-tabular">{Math.round(((step) / prompts.length) * 100)}%</span>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900">{prompts[step]}</h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = oneAheadInput.trim();
                      if (!clean) return;
                      sendAction('one_ahead_submit', { step, answer: clean });
                      setOneAheadInput('');
                      setSelectedItemBanner(`Stage ${step + 1} submitted`);
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="text"
                      value={oneAheadInput}
                      onChange={(e) => setOneAheadInput(e.target.value)}
                      placeholder="Type your thought privately..."
                      className="w-full h-12 px-4 bg-slate-50 border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="submit"
                      className="w-full h-12 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-semibold rounded-xl"
                    >
                      Lock Stage {step + 1}
                    </button>
                  </form>
                </>
              );
            })()}
          </div>
        )}
      </main>

      {/* Dramatic Animated Reveal Overlay (Triggered exclusively by Magician/Accomplice) */}
      <AnimatePresence>
        {view?.revealActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="fixed inset-0 z-50 bg-[#05070B]/96 backdrop-blur-md flex items-center justify-center p-6 text-center"
          >
            <motion.div
              initial={
                view.revealStyle === 'vault'
                  ? { scale: 0.82, opacity: 0, rotateX: 25 }
                  : view.revealStyle === 'shutter'
                  ? { y: 40, opacity: 0 }
                  : { scale: 0.94, opacity: 0 }
              }
              animate={{ scale: 1, opacity: 1, rotateX: 0, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-md w-full bg-[#0C111E] border border-amber-400/35 rounded-3xl p-8 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-center gap-2 text-xs text-amber-300 tracking-widest uppercase">
                <Sparkles className="w-4 h-4" />
                <span>Sealed Prediction</span>
              </div>

              {effectId === 'card-prediction' && !view.revealImageUrl && (
                <div className="w-36 mx-auto rounded-xl overflow-hidden border border-amber-400/40 shadow-lg">
                  <img
                    src={CARD_BACK_IMAGE}
                    alt="Royal Prediction Card"
                    className="w-full aspect-[3/4] object-cover"
                  />
                </div>
              )}

              {view.revealImageUrl && (
                <div className="w-full max-h-56 rounded-2xl overflow-hidden border border-amber-400/30 bg-black/40">
                  <img
                    src={view.revealImageUrl}
                    alt="Revealed prediction"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain max-h-56"
                  />
                </div>
              )}

              <h2 className="font-display text-3xl sm:text-4xl text-amber-200 leading-tight text-balance">
                {typewriterText || view.revealPayload}
              </h2>

              <p className="text-xs text-slate-400">
                Committed before your selection · Verified Live
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
