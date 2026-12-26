import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  PhoneCall,
  QrCode,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Smartphone,
} from 'lucide-react';
import {
  DEFAULT_STRANGER_CONFIG,
  DEFAULT_STRANGER_REVEAL,
  type StrangerConfig,
  type StrangerPublicState,
  type StrangerRevealKind,
} from '../server/strangerHub.ts';
import { StrangerSettings } from './StrangerSettings.tsx';
import { MagicStrangerSpectator } from './MagicStrangerSpectator.tsx';
import { saveOfflineSnapshot } from '../lib/strangerAudioStore.ts';

interface MagicStrangerMagicianProps {
  onBackToLauncher?: () => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function MagicStrangerMagician({ onBackToLauncher }: MagicStrangerMagicianProps) {
  const [hubState, setHubState] = useState<StrangerPublicState>({
    config: { ...DEFAULT_STRANGER_CONFIG },
    activeReveal: { ...DEFAULT_STRANGER_REVEAL },
    doodle: null,
    call: null,
    spectatorCount: 0,
    cueCount: 0,
    routineLocked: true,
  });
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? window.location.origin
      : window.location.origin;
  });
  const [copiedId, setCopiedId] = useState<'dialer' | 'doodle' | 'cue' | null>(null);
  const [showQrFor, setShowQrFor] = useState<'dialer' | 'doodle' | 'cue' | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [pullStatus, setPullStatus] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  const dialerUrl = useMemo(() => `${publicOrigin}/call`, [publicOrigin]);
  const doodleUrl = useMemo(() => `${publicOrigin}/doodle`, [publicOrigin]);
  const cueUrl = useMemo(() => `${publicOrigin}/sc`, [publicOrigin]);

  useEffect(() => {
    document.title = 'Stranger Dialer';
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { publicUrl?: string | null } | null) => {
        if (d?.publicUrl) setPublicOrigin(d.publicUrl.replace(/\/+$/, ''));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'stranger:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: StrangerPublicState;
          };
          if (msg.type === 'stranger:state' && msg.state) {
            setHubState(msg.state);
            saveOfflineSnapshot({
              config: msg.state.config,
              activeReveal: msg.state.activeReveal,
            });
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1500);
      };
      ws.onerror = () => ws?.close();
    };

    connect();
    fetch('/api/stranger/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: StrangerPublicState | null) => {
        if (!cancelled && s) {
          setHubState(s);
          saveOfflineSnapshot({ config: s.config, activeReveal: s.activeReveal });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  useEffect(() => {
    if (!showQrFor) {
      setQrDataUrl('');
      return;
    }
    const targetUrl =
      showQrFor === 'dialer' ? dialerUrl : showQrFor === 'doodle' ? doodleUrl : cueUrl;
    QRCode.toDataURL(targetUrl, { width: 240, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [cueUrl, dialerUrl, doodleUrl, showQrFor]);

  const updateConfig = useCallback((patch: Partial<StrangerConfig>) => {
    setHubState((prev) => {
      const next = { ...prev, config: { ...prev.config, ...patch } };
      saveOfflineSnapshot({ config: next.config, activeReveal: next.activeReveal });
      return next;
    });
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'stranger:config', patch }));
    }
    fetch('/api/stranger/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  }, []);

  const setReveal = useCallback(
    (
      kind: StrangerRevealKind,
      label: string,
      source: 'manual' | 'deck' | 'calc' | 'notes' | 'doodle' = 'manual'
    ) => {
      const clean = label.trim();
      if (!clean) return;
      setHubState((prev) => {
        const nextReveal = { kind, label: clean, source, updatedAt: Date.now() };
        saveOfflineSnapshot({ config: prev.config, activeReveal: nextReveal });
        return { ...prev, activeReveal: nextReveal };
      });
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(
          JSON.stringify({ type: 'stranger:set_reveal', kind, label: clean, source })
        );
      }
      fetch('/api/stranger/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, label: clean, source }),
      }).catch(() => {});
    },
    []
  );

  // Nexus-style cross-trick pull from Deck / Calc / Voice Notepad!
  const handlePullFromTrick = useCallback(
    async (trick: 'deck' | 'calc' | 'notes') => {
      setPullStatus('Pulling...');
      try {
        if (trick === 'deck') {
          const res = await fetch('/api/deck/state', { cache: 'no-store' });
          const data = (await res.json()) as {
            config?: { forceRank?: string; forceSuit?: string };
            lastResult?: { card?: { rank?: string; suit?: string } };
          };
          const rank = data.lastResult?.card?.rank || data.config?.forceRank || 'A';
          const suitRaw = data.lastResult?.card?.suit || data.config?.forceSuit || 'spades';
          const suitName = suitRaw.charAt(0).toUpperCase() + suitRaw.slice(1);
          const rankName =
            rank === 'A'
              ? 'Ace'
              : rank === 'J'
              ? 'Jack'
              : rank === 'Q'
              ? 'Queen'
              : rank === 'K'
              ? 'King'
              : rank;
          const label = `${rankName} of ${suitName}`;
          setReveal('card', label, 'deck');
          setPullStatus(`Pulled from Deck: ${label}`);
        } else if (trick === 'calc') {
          const res = await fetch('/api/calc/state', { cache: 'no-store' });
          const data = (await res.json()) as {
            config?: { forceValue?: string; customValue?: string };
            lastReveal?: { value?: string };
          };
          const val =
            data.lastReveal?.value || data.config?.forceValue || data.config?.customValue || '';
          if (val) {
            setReveal('number', val, 'calc');
            setPullStatus(`Pulled from Calc: ${val}`);
          } else {
            setPullStatus('No active number in Calc yet');
          }
        } else {
          const res = await fetch('/api/notes/state', { cache: 'no-store' });
          const data = (await res.json()) as {
            session?: { magicianPeakNote?: string; lines?: string[] } | null;
          };
          const val =
            data.session?.magicianPeakNote?.trim() ||
            data.session?.lines?.join(', ')?.trim() ||
            '';
          if (val) {
            setReveal('word', val, 'notes');
            setPullStatus(`Pulled from Notes: ${val}`);
          } else {
            setPullStatus('No saved text in Voice Notepad yet');
          }
        }
      } catch {
        setPullStatus('Could not pull right now');
      }
      setTimeout(() => setPullStatus(''), 3000);
    },
    [setReveal]
  );

  const copyLink = async (id: 'dialer' | 'doodle' | 'cue', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleClearDoodle = useCallback(() => {
    setHubState((prev) => ({ ...prev, doodle: null }));
    try {
      window.localStorage.removeItem('stranger_last_doodle_v1');
    } catch {
      // ignore
    }
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'stranger:clear_doodle' }));
    }
    fetch('/api/stranger/doodle/clear', { method: 'POST' }).catch(() => {});
  }, []);

  const handleReset = () => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'stranger:reset' }));
    }
    fetch('/api/stranger/reset', { method: 'POST' }).catch(() => {});
  };

  const handleAdvance = () => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'stranger:advance' }));
    }
    fetch('/api/stranger/advance', { method: 'POST' }).catch(() => {});
  };

  return (
    <div className="min-h-[100dvh] bg-[#F6F7F9] text-slate-900">
      <div className="max-w-3xl mx-auto px-4 py-5 sm:py-8 space-y-5">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBackToLauncher && (
              <button
                type="button"
                onClick={onBackToLauncher}
                aria-label="Back to routines"
                className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-50"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                Stranger Dialer
              </h1>
              <p className="text-xs text-slate-500">
                Borrowed Phone (/call) · Live Stranger Cue (/sc) · Offline Ready
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </header>

        {/* Live Status & Call Monitor */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Active Target</span>
              <span className="text-[10px] uppercase tracking-wider text-slate-400">
                {hubState.activeReveal.kind} · {hubState.activeReveal.source}
              </span>
            </div>
            <p className="text-2xl font-bold text-slate-900 truncate">
              {hubState.activeReveal.label}
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
              <span className="inline-flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    hubState.spectatorCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                {hubState.spectatorCount} /call
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    hubState.cueCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                {hubState.cueCount} /sc cue
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 text-white p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
                <span>Call Monitor</span>
              </span>
              <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                {hubState.call?.status || 'Standby'}
              </span>
            </div>
            <p className="font-mono-tabular text-lg font-semibold truncate">
              {hubState.call?.dialedNumber || 'Waiting for dial...'}
            </p>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-300 truncate">
                Stranger #{hubState.config.activeStrangerIndex + 1}:{' '}
                {hubState.config.strangers[hubState.config.activeStrangerIndex]?.name || '—'}
              </span>
              <button
                type="button"
                onClick={handleAdvance}
                className="min-h-[30px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <SkipForward className="w-3 h-3" />
                <span>Next</span>
              </button>
            </div>
          </div>
        </div>

        {/* Shareable Links (NFC / Borrowed Phone + Live Stranger Cue) */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
          {[
            {
              id: 'dialer' as const,
              title: 'Borrowed Phone / NFC Dialer (/call)',
              url: dialerUrl,
              href: '/call',
            },
            {
              id: 'doodle' as const,
              title: 'Spectator Sketch / Doodle Pad (/doodle)',
              url: doodleUrl,
              href: '/doodle',
            },
            {
              id: 'cue' as const,
              title: 'Live Stranger Cue Screen (/sc)',
              url: cueUrl,
              href: '/sc',
            },
          ].map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-slate-600">{item.title}</p>
                <p className="font-mono-tabular text-xs font-semibold text-slate-900 truncate">
                  {item.url}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open</span>
                </a>
                <button
                  type="button"
                  onClick={() => void copyLink(item.id, item.url)}
                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  {copiedId === item.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrFor((cur) => (cur === item.id ? null : item.id))}
                  aria-label="Show QR code"
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center ${
                    showQrFor === item.id
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          {showQrFor && qrDataUrl && (
            <div className="pt-2 border-t border-slate-100 flex flex-col items-center gap-1.5">
              <img
                src={qrDataUrl}
                alt="QR code"
                className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
              />
              <p className="text-[11px] text-slate-500">
                Scan on{' '}
                {showQrFor === 'dialer'
                  ? 'borrowed phone'
                  : showQrFor === 'doodle'
                  ? 'your phone (hand to spectator to draw)'
                  : "your stranger's phone"}{' '}
                (or write link to NFC tag)
              </p>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1 flex-wrap">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{showPreview ? 'Hide Dialer Preview' : 'Test Dialer Preview'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePullFromTrick('deck')}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Pull Card</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePullFromTrick('calc')}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Pull Number</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePullFromTrick('notes')}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Pull Note</span>
            </button>
            {hubState.config.whatsappGroupUrl && (
              <a
                href={hubState.config.whatsappGroupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp Strangers</span>
              </a>
            )}
          </div>
        </div>

        {showPreview && (
          <div className="max-w-sm mx-auto">
            <MagicStrangerSpectator simulated />
          </div>
        )}

        {/* Full One-Screen Stranger Settings & Recording Studio */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5">
          <StrangerSettings
            config={hubState.config}
            activeReveal={hubState.activeReveal}
            doodle={hubState.doodle}
            onClearDoodle={handleClearDoodle}
            onUpdateConfig={updateConfig}
            onSetReveal={setReveal}
            onPullFromTrick={handlePullFromTrick}
            pullStatus={pullStatus}
          />
        </div>
      </div>
    </div>
  );
}
