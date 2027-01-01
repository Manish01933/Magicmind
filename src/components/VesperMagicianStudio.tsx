import React, { useCallback, useEffect, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  Headphones,
  Layers,
  Link2,
  Plus,
  Radio,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { VesperFmRadioReveal } from './VesperFmRadioReveal.tsx';
import {
  VESPER_DEFAULT_CUSTOM_LISTS,
  type VesperCategoryId,
  type VesperCustomList,
} from '../lib/vesperData.ts';
import {
  clearCachedFeed,
  loadCachedCustomLists,
  loadCachedFeed,
  saveCachedCustomLists,
  saveCachedPeek,
} from '../lib/vesperStore.ts';
import {
  DEFAULT_VESPER_CONFIG,
  type VesperConfig,
  type VesperPeekEntry,
  type VesperPublicState,
} from '../server/vesperHub.ts';

interface VesperMagicianStudioProps {
  onBackToLauncher?: () => void;
  onNavigate?: (path: string) => void;
}

type StudioTab = 'radio' | 'peek' | 'lists' | 'links' | 'settings';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function VesperMagicianStudio({
  onBackToLauncher,
  onNavigate,
}: VesperMagicianStudioProps) {
  const [tab, setTab] = useState<StudioTab>('radio');
  const [config, setConfig] = useState<VesperConfig>({ ...DEFAULT_VESPER_CONFIG });
  const [customLists, setCustomLists] = useState<VesperCustomList[]>(() =>
    loadCachedCustomLists()
  );
  const [liveFeed, setLiveFeed] = useState<VesperPeekEntry[]>(() => loadCachedFeed());
  const [activePeek, setActivePeek] = useState<VesperPeekEntry | null>(
    () => loadCachedFeed()[0] || null
  );
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [publicOrigin, setPublicOrigin] = useState(() => window.location.origin);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Manual override (Fallback #2)
  const [manualText, setManualText] = useState('');

  // Custom list creator
  const [newListName, setNewListName] = useState('');
  const [newListItems, setNewListItems] = useState('');

  const go = useCallback(
    (path: string) => {
      if (onNavigate) onNavigate(path);
      else {
        window.history.pushState({}, '', path);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    },
    [onNavigate]
  );

  useEffect(() => {
    document.title = 'Vesper Studio';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { publicUrl?: string } | null) => {
        if (!cancelled && d?.publicUrl) {
          const host = window.location.hostname;
          const isLocal =
            host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
          setPublicOrigin(isLocal ? d.publicUrl.replace(/\/+$/, '') : window.location.origin);
        }
      })
      .catch(() => {});

    const applyState = (s: VesperPublicState) => {
      if (s.config) setConfig(s.config);
      if (Array.isArray(s.customLists) && s.customLists.length > 0) {
        setCustomLists(s.customLists);
        saveCachedCustomLists(s.customLists);
      }
      if (Array.isArray(s.liveFeed)) setLiveFeed(s.liveFeed);
      if (s.activePeek !== undefined) {
        setActivePeek(s.activePeek);
        if (s.activePeek) saveCachedPeek(s.activePeek);
      }
      if (typeof s.spectatorCount === 'number') setSpectatorCount(s.spectatorCount);
    };

    const loadState = () => {
      fetch('/api/vesper/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: VesperPublicState | null) => {
          if (!cancelled && d) applyState(d);
        })
        .catch(() => {});
    };
    loadState();

    const connect = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(buildWsUrl());
      } catch {
        return;
      }
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'vesper:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: VesperPublicState;
            entry?: VesperPeekEntry;
            spectatorCount?: number;
          };
          if (msg.type === 'vesper:state' && msg.state) applyState(msg.state);
          else if (msg.type === 'vesper:peek' && msg.state) applyState(msg.state);
          else if (msg.type === 'vesper:counts' && typeof msg.spectatorCount === 'number') {
            setSpectatorCount(msg.spectatorCount);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    const poll = setInterval(loadState, 3000);
    return () => {
      cancelled = true;
      clearInterval(poll);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const updateConfig = useCallback((patch: Partial<VesperConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    fetch('/api/vesper/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: VesperPublicState | null) => {
        if (s?.config) setConfig(s.config);
      })
      .catch(() => {});
  }, []);

  const setManualTarget = (title: string, subtitle = 'Manual lock') => {
    const clean = title.trim();
    if (!clean) return;
    const localEntry: VesperPeekEntry = {
      id: `manual-${Date.now()}`,
      source: 'manual',
      category: 'custom',
      slug: '',
      label: 'Manual Target',
      topItem: clean,
      topSubtitle: subtitle,
      candidates: [{ title: clean, subtitle, score: 100, dwellMs: 0 }],
      timestamp: Date.now(),
      distanceHint: 'Manual lock',
    };
    setActivePeek(localEntry);
    saveCachedPeek(localEntry);
    setManualText('');

    fetch('/api/vesper/peek', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(localEntry),
    }).catch(() => {});
  };

  const clearFeed = () => {
    setLiveFeed([]);
    setActivePeek(null);
    clearCachedFeed();
    fetch('/api/vesper/clear', { method: 'POST' }).catch(() => {});
  };

  const addCustomList = () => {
    const name = newListName.trim();
    const items = newListItems
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!name || items.length === 0) return;

    fetch('/api/vesper/lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, items }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: VesperPublicState | null) => {
        if (s?.customLists) {
          setCustomLists(s.customLists);
          saveCachedCustomLists(s.customLists);
        }
      })
      .catch(() => {
        const fallback: VesperCustomList = {
          id: `cl-${Date.now()}`,
          name,
          subtitle: 'Custom list',
          items,
          updatedAt: Date.now(),
        };
        const next = [fallback, ...customLists];
        setCustomLists(next);
        saveCachedCustomLists(next);
      });

    setNewListName('');
    setNewListItems('');
  };

  const deleteList = (id: string) => {
    const next = customLists.filter((l) => l.id !== id);
    setCustomLists(next.length > 0 ? next : VESPER_DEFAULT_CUSTOM_LISTS);
    saveCachedCustomLists(next.length > 0 ? next : VESPER_DEFAULT_CUSTOM_LISTS);
    fetch(`/api/vesper/lists/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  };

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore
    }
  };

  const base = publicOrigin.replace(/\/+$/, '');
  const slug = config.personalSlug || 'live';
  const links = [
    { key: 'radio', title: 'FM Radio Reveal (Standalone)', desc: 'Full-screen FM logo + playlist — 30s signal-error word reveal', url: `${base}/vesper/radio`, path: '/vesper/radio' },
    { key: 'stats', title: 'Live Stats Website', desc: 'Movies, Music, Books, TV & Custom Lists', url: `${base}/stats`, path: '/stats' },
    { key: 'direct', title: 'Personal Direct URL', desc: 'Only your spectator hits your private feed', url: `${base}/stats/${slug}`, path: `/stats/${slug}` },
    { key: 'google', title: 'Fake Google Bridge', desc: 'Let them search "live streaming stats" first', url: `${base}/g`, path: '/g' },
    { key: 'deck', title: 'Virtual Card Deck', desc: 'Shuffle & think of any card (zero taps)', url: `${base}/vdeck`, path: '/vdeck' },
    { key: 'vp', title: 'Disguised Home-Screen Peek', desc: 'Looks like phone home screen — hold to peek', url: `${base}/vp`, path: '/vp' },
  ];

  return (
    <div className="min-h-[100dvh] bg-[#0B0F17] text-white">
      <header className="sticky top-0 z-20 bg-[#0B0F17]/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-4xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => (onBackToLauncher ? onBackToLauncher() : go('/'))}
                className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white"
                aria-label="Back to launcher"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h1 className="text-base sm:text-lg font-semibold tracking-tight">
                  Vesper Studio
                </h1>
                <p className="text-[11px] text-slate-400">
                  Zero-process peek · {spectatorCount > 0 ? `${spectatorCount} browsing live` : 'Ready'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => go('/vp')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white border border-slate-700"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Disguise Peek
            </button>
          </div>

          <nav className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'radio', label: 'FM Radio', icon: Radio },
                { id: 'peek', label: 'Live Peek', icon: Eye },
                { id: 'lists', label: 'Custom Lists', icon: Layers },
                { id: 'links', label: 'Links', icon: Link2 },
                { id: 'settings', label: 'Settings', icon: Settings },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                    tab === t.id
                      ? 'bg-white text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6 pb-20">
        {tab === 'radio' && (
          <VesperFmRadioReveal
            embedded
            livePeek={activePeek}
            onSetManualWord={(word) => setManualTarget(word, 'FM target lock')}
          />
        )}

        {tab === 'peek' && (
          <>
            {/* Active Peek Hero */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-amber-300 font-medium">
                    {activePeek?.label || 'Waiting for spectator on /stats or /vdeck'}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                    {activePeek?.topItem || '—'}
                  </h2>
                  {activePeek?.topSubtitle && (
                    <p className="text-sm text-slate-400">{activePeek.topSubtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={clearFeed}
                  className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg bg-slate-800"
                >
                  Clear
                </button>
              </div>

              {activePeek?.candidates && activePeek.candidates.length > 1 && (
                <div className="pt-3 border-t border-slate-800 flex flex-wrap gap-2">
                  {activePeek.candidates.map((c, idx) => (
                    <button
                      key={`${c.title}-${idx}`}
                      type="button"
                      onClick={() => setManualTarget(c.title, c.subtitle || 'Candidate lock')}
                      className={`px-3 py-1.5 rounded-xl text-xs border transition ${
                        idx === 0
                          ? 'bg-amber-400/15 text-amber-200 border-amber-400/30'
                          : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      #{idx + 1} {c.title} · {c.score}%
                    </button>
                  ))}
                </div>
              )}

              {/* 4 Signature Reveals Launch Bar */}
              <div className="pt-4 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => go('/vesper/radio')}
                  className="p-3.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-left space-y-1 transition"
                >
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
                    <Radio className="w-4 h-4" />
                    FM Radio Reveal
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Tune FM &amp; reveal word via radio errors @ 30s
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => go('/vesper/inception')}
                  className="p-3.5 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 text-left space-y-1 transition"
                >
                  <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold">
                    <Headphones className="w-4 h-4" />
                    Inception Reveal
                  </div>
                  <p className="text-[11px] text-slate-400">
                    40× slow hypnotic audio speeds up to song
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => go('/vesper/focus')}
                  className="p-3.5 rounded-2xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-left space-y-1 transition"
                >
                  <div className="flex items-center gap-2 text-white text-xs font-semibold">
                    <Eye className="w-4 h-4" />
                    Focus Reveal
                  </div>
                  <p className="text-[11px] text-slate-400">
                    B&amp;W static stripes — squint to see word
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => go('/vesper/cognito')}
                  className="p-3.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-left space-y-1 transition"
                >
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
                    <Sparkles className="w-4 h-4" />
                    Cognito Reveal
                  </div>
                  <p className="text-[11px] text-slate-400">
                    13 face-up cards form their thought-of card
                  </p>
                </button>
              </div>
            </section>

            {/* Fallback #2: Manual Lock */}
            <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setManualTarget(manualText);
                }}
                placeholder="Fallback lock: type any movie, song, name, or card (e.g. 7H)..."
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setManualTarget(manualText)}
                className="px-4 py-2.5 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 shrink-0"
              >
                Lock
              </button>
            </section>

            {/* Live Feed History */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Live Feed ({liveFeed.length})
              </h3>
              {liveFeed.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                  No peeks yet. Open <span className="font-mono text-slate-300">/stats</span> or{' '}
                  <span className="font-mono text-slate-300">/vdeck</span> on a phone and browse.
                </div>
              ) : (
                <div className="space-y-2">
                  {liveFeed.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setActivePeek(entry)}
                      className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {entry.topItem}
                        </p>
                        <p className="text-xs text-slate-400 truncate">
                          {entry.label} · {entry.distanceHint}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'lists' && (
          <div className="space-y-5">
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Create Custom List</h2>
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="List title (e.g. Baby Names, Wedding Cities, Cricketers)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400"
              />
              <textarea
                value={newListItems}
                onChange={(e) => setNewListItems(e.target.value)}
                rows={4}
                placeholder="Enter items separated by commas or new lines..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={addCustomList}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100"
              >
                <Plus className="w-4 h-4" />
                Save List to /stats
              </button>
            </section>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {customLists.map((list) => (
                <div
                  key={list.id}
                  className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{list.name}</h3>
                      <p className="text-[11px] text-slate-400">
                        {list.items.length} entries
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteList(list.id)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                      aria-label={`Delete ${list.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2">
                    {list.items.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'links' && (
          <div className="space-y-3">
            {links.map((l) => (
              <div
                key={l.key}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white">{l.title}</h3>
                  <p className="text-xs text-slate-400">{l.desc}</p>
                  <p className="text-xs font-mono text-amber-300 truncate mt-1">{l.url}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copy(l.key, l.url)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-slate-950 text-xs font-semibold"
                  >
                    {copiedKey === l.key ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => go(l.path)}
                    className="px-3 py-2 rounded-xl bg-slate-800 text-xs font-medium text-white border border-slate-700"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'settings' && (
          <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Peek Mode</span>
                <select
                  value={config.peekMode}
                  onChange={(e) =>
                    updateConfig({ peekMode: e.target.value as 'live_feed' | 'direct_peek' })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white"
                >
                  <option value="live_feed">Live Feed (All nearby)</option>
                  <option value="direct_peek">Direct Peek (Personal URL)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Personal URL Slug</span>
                <input
                  type="text"
                  value={config.personalSlug}
                  onChange={(e) => updateConfig({ personalSlug: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm font-mono text-white"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Default Stats Category</span>
                <select
                  value={config.defaultCategory}
                  onChange={(e) =>
                    updateConfig({ defaultCategory: e.target.value as VesperCategoryId })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white"
                >
                  <option value="music">Music</option>
                  <option value="movies">Movies</option>
                  <option value="tv">TV Shows</option>
                  <option value="books">Books</option>
                  <option value="custom">Custom Lists</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Fallback Option</span>
                <select
                  value={config.fallbackMode}
                  onChange={(e) =>
                    updateConfig({
                      fallbackMode: e.target.value as 'none' | 'page_split' | 'subtle_filter',
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white"
                >
                  <option value="page_split">Page Split (Top / More Results)</option>
                  <option value="subtle_filter">Subtle Category Filter</option>
                  <option value="none">Pure Zero-Process Only</option>
                </select>
              </label>
            </div>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">
                Fake Google Default Search Query
              </span>
              <input
                type="text"
                value={config.fakeGoogleDefaultQuery}
                onChange={(e) => updateConfig({ fakeGoogleDefaultQuery: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white"
              />
            </label>

            <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-white">Offline Mode (Single Phone)</p>
                <p className="text-xs text-slate-400">
                  Stores peeks directly on this phone when internet is weak
                </p>
              </div>
              <input
                type="checkbox"
                checked={config.offlineMode}
                onChange={(e) => updateConfig({ offlineMode: e.target.checked })}
                className="w-5 h-5 accent-amber-400"
              />
            </label>

            <TrickManualPanel trickId="vesper" variant="dark" />
          </section>
        )}
      </main>
    </div>
  );
}
