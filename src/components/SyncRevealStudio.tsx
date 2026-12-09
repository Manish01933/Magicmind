import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Hash,
  Image as ImageIcon,
  Power,
  QrCode,
  Send,
  ShoppingBag,
  Smartphone,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type {
  AmazonRegion,
  SyncHubPublicState,
  SyncRevealTargetMode,
} from '../server/syncRevealHub.ts';
import { SyncRevealNotesApp } from './SyncRevealNotesApp.tsx';
import { SyncSpectatorReceiver } from './SyncSpectatorReceiver.tsx';

interface SyncRevealStudioProps {
  onOpenClassicTools?: () => void;
}

const MODE_CARDS: Array<{
  id: SyncRevealTargetMode;
  title: string;
  subtitle: string;
  destination: string;
  placeholder: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'google_images',
    title: 'Google Images',
    subtitle: 'Any object, celebrity, animal, or place',
    destination: 'google.com',
    placeholder: 'e.g. Red Ferrari, Taj Mahal, Virat Kohli',
    icon: ImageIcon,
  },
  {
    id: 'amazon_product',
    title: 'Amazon Product',
    subtitle: 'Any product search on real Amazon',
    destination: 'amazon.in',
    placeholder: 'e.g. Sony Headphones, Rolex Watch, iPhone 16',
    icon: ShoppingBag,
  },
  {
    id: 'wikipedia',
    title: 'Wikipedia',
    subtitle: 'Opens exact Wikipedia article page',
    destination: 'en.m.wikipedia.org',
    placeholder: 'e.g. Albert Einstein, Eiffel Tower, Cricket',
    icon: BookOpen,
  },
  {
    id: 'number',
    title: 'Number Prediction',
    subtitle: 'Any number, date, year, or PIN sequence',
    destination: 'google.com',
    placeholder: 'e.g. 7482, 1947, 15 August',
    icon: Hash,
  },
];

const AMAZON_REGIONS: Array<{ id: AmazonRegion; label: string }> = [
  { id: 'amazon.in', label: 'amazon.in' },
  { id: 'amazon.com', label: 'amazon.com' },
  { id: 'amazon.co.uk', label: 'amazon.co.uk' },
];

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function modeShortLabel(mode: SyncRevealTargetMode): string {
  if (mode === 'google_images') return 'Google Images';
  if (mode === 'amazon_product') return 'Amazon';
  if (mode === 'wikipedia') return 'Wikipedia';
  return 'Number';
}

export function SyncRevealStudio({ onOpenClassicTools }: SyncRevealStudioProps) {
  const [hubState, setHubState] = useState<SyncHubPublicState>({
    armed: true,
    mode: 'google_images',
    amazonRegion: 'amazon.in',
    spectatorCount: 0,
    lastTrigger: null,
    history: [],
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() => window.location.origin);
  const [notesOpen, setNotesOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [pushing, setPushing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [showSimulator, setShowSimulator] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const spectatorUrl = useMemo(() => {
    const cleanOrigin = publicOrigin.replace(/\/+$/, '');
    return `${cleanOrigin}/s`;
  }, [publicOrigin]);

  const shortDisplayUrl = useMemo(() => {
    return spectatorUrl.replace(/^https?:\/\//i, '');
  }, [spectatorUrl]);

  useEffect(() => {
    document.title = 'SyncReveal — Live Search Prediction';
  }, []);

  // Resolve preferred public domain (e.g. https://www.19cart.shop on Railway)
  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const currentHost = window.location.hostname;
        // If opened directly on a real custom domain (not localhost or preview), trust window.location.origin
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
    return () => {
      active = false;
    };
  }, []);

  // Live WebSocket connection to SyncRevealHub + initial HTTP state fetch
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const loadInitialState = async () => {
      try {
        const res = await fetch('/api/sync/state', { cache: 'no-store' });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as SyncHubPublicState;
          setHubState(data);
        }
      } catch {
        // WS will populate once connected
      }
    };

    void loadInitialState();

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsConnected(true);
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
          // ignore malformed payload
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Generate QR lazily when opened
  useEffect(() => {
    if (!showQr) return;
    let active = true;
    QRCode.toDataURL(spectatorUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0B0F19', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // ignore QR error
      });
    return () => {
      active = false;
    };
  }, [showQr, spectatorUrl]);

  const updateConfig = useCallback(
    async (patch: {
      armed?: boolean;
      mode?: SyncRevealTargetMode;
      amazonRegion?: AmazonRegion;
    }) => {
      // Optimistic local update for snappy mobile touch feedback
      setHubState((prev) => ({
        ...prev,
        armed: patch.armed ?? prev.armed,
        mode: patch.mode ?? prev.mode,
        amazonRegion: patch.amazonRegion ?? prev.amazonRegion,
      }));

      try {
        const res = await fetch('/api/sync/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const next = (await res.json()) as SyncHubPublicState;
          setHubState(next);
        }
      } catch {
        // ignore transient error
      }
    },
    []
  );

  const handleQuickPush = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickQuery.trim();
    if (!clean || pushing) return;

    setPushing(true);
    try {
      const res = await fetch('/api/sync/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: hubState.mode,
          query: clean,
          amazonRegion: hubState.amazonRegion,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { state?: SyncHubPublicState };
        if (data.state) setHubState(data.state);
        setQuickQuery('');
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([35]);
        }
      }
    } finally {
      setPushing(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spectatorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // fallback not required
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await fetch('/api/sync/clear', { method: 'POST' });
      if (res.ok) {
        const next = (await res.json()) as SyncHubPublicState;
        setHubState(next);
      }
    } catch {
      // ignore
    }
  };

  const activeModeMeta = MODE_CARDS.find((m) => m.id === hubState.mode) || MODE_CARDS[0];

  if (notesOpen) {
    return (
      <SyncRevealNotesApp
        initialMode={hubState.mode}
        amazonRegion={hubState.amazonRegion}
        connectedSpectators={hubState.spectatorCount}
        onExit={() => setNotesOpen(false)}
        onPushed={(pushedMode) => {
          setHubState((prev) => ({ ...prev, mode: pushedMode }));
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#07090F] text-slate-100 flex flex-col">
      {/* Clean 3-Zone Top Header */}
      <header className="sticky top-0 z-30 bg-[#07090F]/95 backdrop-blur border-b border-slate-800/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-8 h-8 rounded-lg bg-[#E5A93C] text-[#0B0E14] font-bold text-sm flex items-center justify-center">
              SR
            </span>
            <span className="font-semibold tracking-tight text-base text-slate-100 whitespace-nowrap">
              SyncReveal
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-400">
            {MODE_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => void updateConfig({ mode: card.id })}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  hubState.mode === card.id
                    ? 'text-[#E5A93C] font-medium'
                    : 'hover:text-slate-100'
                }`}
              >
                {card.title}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full ${
                  hubState.spectatorCount > 0
                    ? 'bg-emerald-400'
                    : wsConnected
                    ? 'bg-slate-500'
                    : 'bg-amber-500'
                }`}
              />
              <span>
                {hubState.spectatorCount > 0
                  ? `${hubState.spectatorCount} Phone Live`
                  : 'Waiting'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              className="h-10 px-4 bg-[#E5A93C] hover:bg-[#EEB955] text-[#090C12] text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <StickyNote className="w-4 h-4" />
              <span>Open Notes App</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Step 1: Spectator Phone Connection & Short Link */}
        <section className="bg-[#0E121C] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 text-sm font-medium">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    hubState.spectatorCount > 0 ? 'bg-emerald-400' : 'bg-slate-600'
                  }`}
                />
                <span className={hubState.spectatorCount > 0 ? 'text-emerald-300' : 'text-slate-200'}>
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator ${
                        hubState.spectatorCount === 1 ? 'Phone' : 'Phones'
                      } Connected — Ready`
                    : 'Open this link on Spectator’s Chrome / Safari'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Shows a real Google screen. Place spectator’s phone face-down—once they type &amp; delete
                in your Notes App, their browser redirects to the real website.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void updateConfig({ armed: !hubState.armed })}
              className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0 ${
                hubState.armed
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <Power className="w-4 h-4" />
              <span>{hubState.armed ? 'Link Armed' : 'Disarmed (Google)'}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#07090F] border border-slate-800 flex items-center justify-between gap-3">
              <span className="font-mono-tabular text-base sm:text-lg font-semibold text-amber-200 truncate">
                {shortDisplayUrl}
              </span>
              <a
                href="/s"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 shrink-0"
              >
                <span>Open</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex-1 sm:flex-none min-h-[48px] px-4 rounded-xl bg-slate-100 hover:bg-white text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowQr((v) => !v)}
                aria-label="Toggle QR code"
                className={`min-h-[48px] min-w-[48px] px-3.5 rounded-xl border inline-flex items-center justify-center gap-1.5 text-sm font-medium transition-colors ${
                  showQr
                    ? 'bg-[#E5A93C]/15 border-[#E5A93C]/40 text-[#E5A93C]'
                    : 'bg-[#07090F] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span className="sm:hidden">QR</span>
              </button>
            </div>
          </div>

          {showQr && qrDataUrl && (
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-5 border-t border-slate-800/80">
              <img
                src={qrDataUrl}
                alt="QR code for spectator link"
                className="w-40 h-40 rounded-xl bg-white p-2"
              />
              <div className="space-y-1.5 text-center sm:text-left">
                <p className="text-sm font-medium text-slate-200">Scan on Spectator’s Camera</p>
                <p className="text-xs text-slate-400 max-w-sm">
                  Opens <span className="font-mono-tabular text-slate-300">{shortDisplayUrl}</span>{' '}
                  directly in Chrome or Safari. When redirected, browser Back will not return here.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Step 2: 4 Prediction Modes + Primary Notes App Trigger */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-sm font-semibold text-slate-200 tracking-wide">
                Choose Prediction Effect
              </h1>
              {hubState.mode === 'amazon_product' && (
                <div className="flex items-center gap-1.5">
                  {AMAZON_REGIONS.map((reg) => (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => void updateConfig({ amazonRegion: reg.id })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        hubState.amazonRegion === reg.id
                          ? 'bg-[#E5A93C] text-[#090C12]'
                          : 'bg-[#0E121C] text-slate-400 border border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {reg.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MODE_CARDS.map((card) => {
                const Icon = card.icon;
                const selected = hubState.mode === card.id;
                const dest =
                  card.id === 'amazon_product' ? hubState.amazonRegion : card.destination;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => void updateConfig({ mode: card.id })}
                    className={`text-left p-4 rounded-2xl border transition-colors min-h-[104px] flex flex-col justify-between ${
                      selected
                        ? 'bg-[#141A29] border-[#E5A93C] ring-1 ring-[#E5A93C]/30'
                        : 'bg-[#0E121C] border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                            selected
                              ? 'bg-[#E5A93C] text-[#090C12]'
                              : 'bg-slate-800/80 text-slate-300'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-slate-100">{card.title}</p>
                          <p className="text-[11px] font-mono-tabular text-slate-400">{dest}</p>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 text-[#E5A93C] shrink-0 mt-1" />}
                    </div>
                    <p className="text-xs text-slate-400 mt-3">{card.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 3: Disguised Notes App CTA + Quick Secret Push */}
          <section className="lg:col-span-5 bg-[#0E121C] border border-slate-800/90 rounded-2xl p-5 space-y-5">
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-200">Perform on Your Phone</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Hand your phone open on the Disguised Notes App. Spectator types any thought, shows
                everyone, and deletes it—their face-down phone immediately opens real{' '}
                <span className="text-slate-200 font-medium">
                  {hubState.mode === 'amazon_product'
                    ? hubState.amazonRegion
                    : activeModeMeta.destination}
                </span>
                .
              </p>

              <button
                type="button"
                onClick={() => setNotesOpen(true)}
                className="w-full min-h-[54px] px-5 bg-[#E5A93C] hover:bg-[#EEB955] text-[#090C12] text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2.5 transition-colors"
              >
                <StickyNote className="w-5 h-5" />
                <span>Open Disguised Notes App</span>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
              <label
                htmlFor="quick-secret-push"
                className="block text-xs font-medium text-slate-300"
              >
                Quick Secret Push ({activeModeMeta.title})
              </label>
              <form onSubmit={handleQuickPush} className="flex gap-2">
                <input
                  id="quick-secret-push"
                  type="text"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder={activeModeMeta.placeholder}
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#07090F] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#E5A93C]"
                />
                <button
                  type="submit"
                  disabled={!quickQuery.trim() || pushing}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-white disabled:opacity-40 text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Push</span>
                </button>
              </form>
            </div>
          </section>
        </div>

        {/* Recent Redirects + Optional Live Test Simulator */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-[#0E121C] border border-slate-800/90 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">Live Redirect Log</h2>
              {hubState.history.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {hubState.history.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No predictions pushed yet. Type and delete a thought in Notes App, or use Quick
                Secret Push above.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {hubState.history.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-100 truncate">{item.query}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                        <span>{modeShortLabel(item.mode)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={item.deliveredCount > 0 ? 'text-emerald-400' : ''}>
                          {item.deliveredCount > 0
                            ? `Delivered (${item.deliveredCount})`
                            : 'Queued for phone'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{formatTime(item.triggeredAt)}</span>
                      </div>
                    </div>
                    <a
                      href={item.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-lg bg-[#07090F] border border-slate-800 hover:border-slate-600 text-xs text-slate-300 inline-flex items-center gap-1.5 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-5 bg-[#0E121C] border border-slate-800/90 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-200">Test Spectator Phone</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSimulator((v) => !v)}
                className="text-xs font-medium text-[#E5A93C] hover:underline"
              >
                {showSimulator ? 'Hide Preview' : 'Open Preview'}
              </button>
            </div>

            {showSimulator ? (
              <SyncSpectatorReceiver simulated />
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Want to rehearse on one screen? Open the preview to connect a simulated spectator
                phone right here and verify the exact Google, Amazon, or Wikipedia redirect live.
              </p>
            )}
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-900 px-4 sm:px-6 py-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            1. Open {shortDisplayUrl} on spectator phone · 2. Place phone face-down · 3. Type &amp;
            delete in Notes App
          </p>
          {onOpenClassicTools && (
            <button
              type="button"
              onClick={onOpenClassicTools}
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              Classic Tools
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
